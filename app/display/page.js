import RemoteDisplay from '@/components/exhibition/RemoteDisplay';
import {DM_Serif_Text, Inter} from 'next/font/google';

const headingFont=DM_Serif_Text({weight:'400',subsets:['latin']});
const navigationFont=Inter({subsets:['latin'],variable:'--font-spacee-navigation'});

export const metadata={title:'Spaceee — Exhibition Display'};
export default async function DisplayPage({searchParams}) {
  const {scanner,staff,recognition}=await searchParams;
  return <RemoteDisplay headingClassName={headingFont.className} navigationFontClassName={navigationFont.variable}
    camoScanner={scanner==='camo'} scannerStaff={scanner==='camo' && staff==='1'}
    scannerAruco={process.env.SPACEEE_ARUCO_V1==='1' && recognition==='aruco'}
    healthTracking={process.env.SPACEEE_EXHIBITION_HEALTH_TRACKING==='1'}/>;
}
