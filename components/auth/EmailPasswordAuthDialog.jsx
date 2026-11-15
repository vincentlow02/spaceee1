'use client';

import { useId, useRef, useState } from 'react';
import { ArrowLeft, EyeOff } from 'lucide-react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { browserSupabase } from '@/lib/supabase/browser';
import { authenticateWithPassword } from './emailPasswordAuth';
import styles from './EmailPasswordAuthDialog.module.css';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function GoogleMark() {
  return <svg aria-hidden="true" viewBox="0 0 48 48" className="size-[18px]">
    <path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.8 6.1-15Z"/>
    <path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.8l-6.6-5.1c-1.8 1.2-4.1 1.9-6.9 1.9-5.3 0-9.8-3.6-11.4-8.4H5.8v5.2A20 20 0 0 0 24 44Z"/>
    <path fill="#FBBC05" d="M12.6 27.6a12 12 0 0 1 0-7.2v-5.2H5.8a20 20 0 0 0 0 17.6l6.8-5.2Z"/>
    <path fill="#EA4335" d="M24 12c3 0 5.7 1 7.8 3.1l5.9-5.9C34.1 5.9 29.5 4 24 4A20 20 0 0 0 5.8 15.2l6.8 5.2C14.2 15.6 18.7 12 24 12Z"/>
  </svg>;
}

export default function EmailPasswordAuthDialog({open,onOpenChange,user,initialMode='sign-in',onAuthenticated}) {
  const initialFlow = initialMode === 'create' ? 'email-signup' : 'email-login';
  const [flow,setFlow] = useState(initialFlow);
  const [email,setEmail] = useState('');
  const [password,setPassword] = useState('');
  const [showPassword,setShowPassword] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [busy,setBusy] = useState(false);
  const submitting = useRef(false);
  const t = useTranslations('auth');
  const fieldId = useId();
  const titleRef = useRef(null);
  const isGuest = !user || user.is_anonymous !== false;

  function resetFlow() {
    setFlow(initialFlow);
    setEmail('');
    setPassword('');
    setShowPassword(false);
    setError('');
    setNotice('');
  }

  function handleOpenChange(nextOpen) {
    if (!nextOpen) resetFlow();
    onOpenChange(nextOpen);
  }

  function changeFlow(nextFlow) {
    setFlow(nextFlow);
    setPassword('');
    setShowPassword(false);
    setError('');
    setNotice('');
  }

  function validateEmail() {
    const normalizedEmail = email.trim();
    if (!emailPattern.test(normalizedEmail)) {
      setError(t('invalidEmail'));
      return null;
    }
    setEmail(normalizedEmail);
    setError('');
    return normalizedEmail;
  }

  async function handlePasswordSubmit(event) {
    event.preventDefault();
    if (submitting.current) return;
    const normalizedEmail=validateEmail();
    if (!normalizedEmail) return;
    if (!password || (flow === 'email-signup' && password.length < 8)) {
      setError(password ? t('invalidPassword') : t('passwordRequired'));
      return;
    }
    submitting.current=true;
    setBusy(true);
    try {
      const auth=browserSupabase().auth;
      const {data,error:authError}=await authenticateWithPassword(auth,{
        email:normalizedEmail,password,signup:isSignup,redirectTo:`${window.location.origin}/auth/callback`,
      });
      if (authError) {
        setError(authError.code==='invalid_credentials' ? t('invalidCredentials') : t('authFailed'));
        return;
      }
      setPassword('');
      if (!data.session) {
        setNotice(t('confirmEmail'));
        return;
      }
      handleOpenChange(false);
      await onAuthenticated?.();
    } catch {
      setError(t('authFailed'));
    } finally {
      submitting.current=false;
      setBusy(false);
    }
  }

  function handleResetSubmit(event) {
    event.preventDefault();
    if (!validateEmail()) return;
    setNotice(t('resetPreview'));
  }

  const isEmailFlow = flow === 'email-login' || flow === 'email-signup';
  const isSignup = flow === 'email-signup';

  let title = t('loginWelcome');
  let description = t('loginWelcomeDescription');
  if (!isGuest) {
    title = t('accountTitle');
    description = t('signedInDescription',{email:user?.email || ''});
  } else if (isSignup) {
    title = t('emailSignupTitle');
    description = t('signupDescription');
  } else if (flow === 'forgot-password') {
    title = t('forgotTitle');
    description = t('forgotDescription');
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent overlayClassName={styles.overlay} className={styles.modal} closeClassName={styles.close}
        onOpenAutoFocus={event => {
          event.preventDefault();
          titleRef.current?.focus({preventScroll:true});
        }}
      >
        <div className={styles.layout}>
          <div className={styles.formPanel}>
            <div className={styles.body}>
              <div className={styles.brand}><Image src="/auth/iconspacee.svg" alt="Spaceee" width={52} height={46}/></div>
              <DialogTitle ref={titleRef} tabIndex={-1} className={styles.title}>{title}</DialogTitle>
              <DialogDescription className={styles.description}>{description}</DialogDescription>

              {isGuest && (isEmailFlow || flow === 'forgot-password') && <form className={styles.form} noValidate onSubmit={isEmailFlow ? handlePasswordSubmit : handleResetSubmit}>
                <label className="sr-only" htmlFor={`${fieldId}-email`}>{t('email')}</label>
                <Input id={`${fieldId}-email`} className={styles.input} autoComplete="email" name="email" type="email"
                  aria-invalid={Boolean(error && !emailPattern.test(email.trim()))}
                  placeholder={t('email')} value={email}
                  onChange={event => {setEmail(event.target.value); setError(''); setNotice('');}}
                />
                {isEmailFlow && <div className={styles.passwordField}>
                  <label className="sr-only" htmlFor={`${fieldId}-password`}>{t('loginPassword')}</label>
                  <Input id={`${fieldId}-password`} className={styles.input} name="password"
                    autoComplete={isSignup ? 'new-password' : 'current-password'} minLength={isSignup ? 8 : undefined}
                    aria-invalid={Boolean(error && password.length < (isSignup ? 8 : 1))}
                    placeholder={t('loginPassword')} type={showPassword ? 'text' : 'password'} value={password}
                    onChange={event => {setPassword(event.target.value); setError('');}}
                  />
                  <button type="button" className={styles.reveal} aria-label={t(showPassword ? 'hidePassword' : 'showPassword')} onClick={() => setShowPassword(visible => !visible)}>
                    {showPassword ? <EyeOff size={15} aria-hidden="true"/> : <Image src="/auth/password-eye.svg" width={15} height={15} alt=""/>}
                  </button>
                </div>}
                {error && <p className={styles.error} role="alert">{error}</p>}
                {flow === 'email-login' && <button type="button" className={styles.forgot} onClick={() => changeFlow('forgot-password')}>{t('loginForgot')}</button>}
                <Button type="submit" className={styles.primary} disabled={busy}>
                  {isEmailFlow ? t(isSignup ? 'loginSignup' : 'loginAction') : t('resetAction')}
                </Button>
              </form>}

              {isGuest && isEmailFlow && <>
                <p className={styles.switchMode}>
                  {t(isSignup ? 'already' : 'loginNoAccount')}{' '}
                  <button type="button" onClick={() => changeFlow(isSignup ? 'email-login' : 'email-signup')}>{t(isSignup ? 'loginAction' : 'loginSignup')}</button>
                </p>
                <div className={styles.divider} aria-hidden="true">
                  <Separator className={styles.line}/><span>{t('orDivider').toUpperCase()}</span><Separator className={styles.line}/>
                </div>
                <Button type="button" variant="outline" className={styles.google} onClick={() => setNotice(t('googleNotReady'))}>
                  <GoogleMark/>Google
                </Button>
              </>}

              {notice && <p className={styles.notice} role="status">{notice}</p>}
              {isGuest && !isEmailFlow && <button type="button" className={styles.back} onClick={() => changeFlow('email-login')}>
                <ArrowLeft size={15} aria-hidden="true"/>{t('back')}
              </button>}
              {isGuest && <button type="button" className={styles.guest} onClick={() => handleOpenChange(false)}>{t('continueGuest')}</button>}
              {isGuest && isEmailFlow && <p className={styles.legal}>{t('termsPrivacy')}</p>}
            </div>
          </div>
          <div className={styles.showcase} aria-hidden="true">
            <div className={styles.photo}>
              <Image src="/auth/login-interior-exhibition.jpg" alt="" fill sizes="(max-width: 700px) 95vw, (max-width: 1496px) 50vw, 720px"/>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
