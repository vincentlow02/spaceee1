import {notFound} from 'next/navigation';
import CamoMaterialScanner from '@/components/exhibition/CamoMaterialScanner';

export const metadata = {title: 'Spaceee — ArUco V1 camera test'};

export default function ArucoTestPage() {
  if (process.env.SPACEEE_ARUCO_V1 !== '1') notFound();
  return <CamoMaterialScanner staff aruco scanConnection="local test" />;
}
