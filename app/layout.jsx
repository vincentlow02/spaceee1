import { Geist, Geist_Mono, Inter, Noto_Sans_JP, Sora } from "next/font/google";
import { cookies } from 'next/headers';
import Script from 'next/script';
import AppProviders from '@/components/AppProviders';
import { locales } from '@/lib/i18n/messages';
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const sora = Sora({
  weight: "400",
  variable: "--font-sora",
  subsets: ["latin"],
});

const notoSansJp = Noto_Sans_JP({
  weight: ["400", "500", "600"],
  variable: "--font-noto-sans-jp",
  preload: false,
});

const inter = Inter({
  weight: ["400", "500", "600"],
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata = {
  title: "Spaceeee — Spatial Exploration",
  description: "Discover materials and explore unexpected spatial possibilities with AI.",
};

export default async function RootLayout({ children }) {
  const cookieStore = await cookies();
  const requestedLocale = cookieStore.get('spaceeee-locale')?.value;
  const locale = locales.includes(requestedLocale) ? requestedLocale : 'en';

  return (
    <html
      lang={locale}
      className={`${geistSans.variable} ${geistMono.variable} ${sora.variable} ${notoSansJp.variable} ${inter.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        {process.env.NODE_ENV === 'development' && (
          <Script
            src="https://unpkg.com/react-grab@0.2.0/dist/index.global.js"
            crossOrigin="anonymous"
            strategy="beforeInteractive"
          />
        )}
      </head>
      <body className="min-h-full flex flex-col">
        <AppProviders locale={locale}>{children}</AppProviders>
      </body>
    </html>
  );
}
