'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Languages, Lock, LogOut, UserPlus, UserRound } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useLocalePreference } from '@/lib/i18n/LocaleProvider';

const languageOptions = [
  {value:'en',label:'English'},
  {value:'ja',label:'日本語'},
  {value:'zh-CN',label:'简体中文'},
];

export default function SettingsPage({open,user,onOpenAuth,onLogout,onOpenChange,focusSection,onConnectionManagement}) {
  const t = useTranslations('settings');
  const tAccount = useTranslations('accountMenu');
  const actions = useTranslations('spaceActions');
  const auth = useTranslations('auth');
  const {locale,setLocale} = useLocalePreference();
  const languageSelectRef = useRef(null);
  const isGuest = !user || user.is_anonymous !== false;
  const [logoutBusy,setLogoutBusy] = useState(false);
  const [logoutError,setLogoutError] = useState('');

  useEffect(() => {
    if (open && focusSection === 'language') languageSelectRef.current?.focus();
  },[open,focusSection]);

  async function handleLogout() {
    setLogoutBusy(true);
    setLogoutError('');
    try {
      await onLogout();
    } catch {
      setLogoutError(actions('logoutError'));
    } finally {
      setLogoutBusy(false);
    }
  }

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent
      overlayClassName="bg-black/30"
      className="max-h-[calc(100dvh-32px)] w-[calc(100vw-32px)] max-w-[480px] rounded-[20px] border border-[#eaeaea] bg-white p-0 text-[#2f2f2f] shadow-[0_12px_40px_rgba(0,0,0,0.12)]"
      closeLabel={t('close')}
      closeClassName="right-3 top-3 size-9 rounded-lg text-[#737373] hover:bg-[#f5f5f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#737373]"
      style={{fontFamily: locale === 'ja' ? 'var(--font-noto-sans-jp), sans-serif' : locale === 'en' ? 'var(--font-inter), sans-serif' : 'var(--font-geist-sans), sans-serif'}}
    >
      <header className="border-b border-[#eaeaea] px-5 pb-4 pt-5 sm:px-6 sm:pt-6">
        <DialogTitle className="text-xl font-semibold leading-7 tracking-normal">{t('title')}</DialogTitle>
        <DialogDescription className="sr-only">{t('description')}</DialogDescription>
      </header>

      <section aria-label={t('language')} className="px-5 sm:px-6">
        <div className="flex min-h-[60px] items-center gap-3">
          <Languages size={18} strokeWidth={1.7} className="shrink-0 text-[#737373]" aria-hidden="true"/>
          <label htmlFor="settings-language" className="min-w-0 flex-1 text-sm font-medium">{t('language')}</label>
          <div className="relative shrink-0">
            <select
              ref={languageSelectRef}
              aria-label={t('language')}
              id="settings-language"
              className="h-10 cursor-pointer appearance-none rounded-md bg-transparent py-2 pl-2 pr-7 text-right text-sm text-[#2f2f2f] outline-none focus-visible:ring-2 focus-visible:ring-[#737373]"
              onChange={event => setLocale(event.target.value)}
              value={locale}
            >
              {languageOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
            <ChevronDown size={16} strokeWidth={1.7} className="pointer-events-none absolute right-1 top-1/2 -translate-y-1/2 text-[#737373]" aria-hidden="true"/>
          </div>
        </div>
      </section>

      {onConnectionManagement && <section className="px-5 sm:px-6">
        <button type="button" className="flex min-h-[56px] w-full items-center gap-3 text-left text-sm text-[#2f2f2f] hover:bg-[#f7f7f7]" onClick={()=>{onOpenChange(false);onConnectionManagement();}}>
          <Lock size={18} strokeWidth={1.7} aria-hidden="true"/><span className="flex-1">接続管理</span><ChevronRight size={17} aria-hidden="true"/>
        </button>
      </section>}
      <div className="mx-5 border-t border-[#eaeaea] sm:mx-6" aria-hidden="true"/>

      <section aria-label={t('account')} className="px-5 pb-3 pt-1 sm:px-6">
        <div className="flex min-h-[56px] items-center gap-3">
          <UserRound size={18} strokeWidth={1.7} className="shrink-0 text-[#737373]" aria-hidden="true"/>
          <span className="min-w-0 flex-1 text-sm font-medium">{t('account')}</span>
          <span className="max-w-[52%] truncate text-right text-sm text-[#737373]">
            {isGuest ? t('guest') : user.email || t('signedIn')}
          </span>
        </div>

        {isGuest ? <button
          type="button"
          className="flex min-h-[52px] w-full items-center gap-3 rounded-md text-left text-sm text-[#2f2f2f] transition-colors hover:bg-[#f7f7f7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#737373]"
          onClick={onOpenAuth}
        >
          <UserPlus size={18} strokeWidth={1.7} className="shrink-0 text-[#737373]" aria-hidden="true"/>
          <span className="min-w-0 flex-1">{tAccount('createAccount')}</span>
          <ChevronRight size={17} strokeWidth={1.7} className="shrink-0 text-[#8a8a8a]" aria-hidden="true"/>
        </button> : <button
          type="button"
          className="flex min-h-[52px] w-full items-center gap-3 rounded-md text-left text-sm text-[#2f2f2f] transition-colors hover:bg-[#f7f7f7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#737373] disabled:cursor-wait disabled:opacity-60"
          disabled={logoutBusy}
          onClick={() => void handleLogout()}
        >
          <LogOut size={18} strokeWidth={1.7} className="shrink-0 text-[#737373]" aria-hidden="true"/>
          <span className="min-w-0 flex-1">{logoutBusy ? auth('wait') : actions('logout')}</span>
          <ChevronRight size={17} strokeWidth={1.7} className="shrink-0 text-[#8a8a8a]" aria-hidden="true"/>
        </button>}
        {logoutError && <p className="pb-2 pt-1 text-sm text-[#9a342e]" role="alert">{logoutError}</p>}
      </section>
    </DialogContent>
  </Dialog>;
}
