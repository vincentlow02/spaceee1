'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { browserSupabase } from '@/lib/supabase/browser';

export default function AuthCallbackPage() {
  const t = useTranslations('callback');
  const [message,setMessage] = useState(t('finishing'));
  const hasStarted = useRef(false);

  useEffect(() => {
    if (hasStarted.current) return;
    hasStarted.current = true;
    async function finishSignIn() {
      const params = new URLSearchParams(window.location.search);
      const callbackError = params.get('error_description') || params.get('error');
      let errorMessage = callbackError;

      if (!errorMessage) {
        const code = params.get('code');
        if (!code) errorMessage = t('missingCode');
        else {
          const {error} = await browserSupabase().auth.exchangeCodeForSession(code);
          if (error) errorMessage = error.message;
        }
      }

      setMessage(errorMessage ? t('failed') : t('success'));
      if (window.opener) {
        window.opener.postMessage({type:'spaceee:auth-complete',error:errorMessage || null},window.location.origin);
        window.close();
      } else if (!errorMessage) {
        window.location.replace('/space-selection');
      }
    }
    void finishSignIn().catch(error => {
      setMessage(t('failed'));
      if (window.opener) {
        window.opener.postMessage({type:'spaceee:auth-complete',error:error instanceof Error ? error.message : t('retry')},window.location.origin);
        window.close();
      }
    });
  },[t]);

  return <main className="grid min-h-dvh place-items-center bg-[#f7f6f2] px-6 text-[#202420]">
    <p className="text-sm text-[#68645f]" role="status">{message}</p>
  </main>;
}
