'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { locales, messages } from './messages';

const LocalePreferenceContext = createContext(null);

export function LocaleProvider({children,initialLocale}) {
  const [locale,setLocaleState] = useState(initialLocale);

  useEffect(() => {
    document.documentElement.lang = locale;
  },[locale]);

  const setLocale = useCallback((nextLocale) => {
    if (!locales.includes(nextLocale) || nextLocale === locale) return;
    document.cookie = `spaceeee-locale=${encodeURIComponent(nextLocale)}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.lang = nextLocale;
    setLocaleState(nextLocale);
  },[locale]);

  const preference = useMemo(() => ({locale,setLocale}),[locale,setLocale]);
  return <LocalePreferenceContext.Provider value={preference}>
    <NextIntlClientProvider locale={locale} messages={messages[locale]} timeZone="Asia/Tokyo">{children}</NextIntlClientProvider>
  </LocalePreferenceContext.Provider>;
}

export function useLocalePreference() {
  const preference = useContext(LocalePreferenceContext);
  if (!preference) throw new Error('useLocalePreference must be used inside LocaleProvider.');
  return preference;
}
