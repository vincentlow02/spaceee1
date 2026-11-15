import { DM_Serif_Text, Inter } from 'next/font/google';
import SpaceSelectionExperience from '@/components/SpaceSelectionExperience';

const headingFont = DM_Serif_Text({ weight: '400', subsets: ['latin'] });
const navigationFont = Inter({subsets:['latin'],variable:'--font-spacee-navigation'});

export const metadata = { title: 'Space Selection — Spaceee' };

export default function SpaceSelection() {
  return <SpaceSelectionExperience headingClassName={headingFont.className} navigationFontClassName={navigationFont.variable} />;
}
