import { DM_Serif_Text, Inter } from 'next/font/google';
import SpaceSelectionExperience from '@/components/SpaceSelectionExperience';

const headingFont = DM_Serif_Text({ weight: '400', subsets: ['latin'] });
const navigationFont = Inter({subsets:['latin'],variable:'--font-spacee-navigation'});

export default function Home() {
  return <SpaceSelectionExperience headingClassName={headingFont.className} navigationFontClassName={navigationFont.variable} />;
}
