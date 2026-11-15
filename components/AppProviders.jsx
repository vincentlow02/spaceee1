import { LocaleProvider } from '@/lib/i18n/LocaleProvider';

export default function AppProviders({children,locale}) {
  return <LocaleProvider initialLocale={locale}>{children}</LocaleProvider>;
}
