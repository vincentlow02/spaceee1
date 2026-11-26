import CamoMaterialScanner from '@/components/exhibition/CamoMaterialScanner';

export const metadata = {title: 'Spaceee — ArUco V1 camera test'};

export default function ArucoTestPage() {
  return <CamoMaterialScanner staff scanConnection="local test" />;
}
