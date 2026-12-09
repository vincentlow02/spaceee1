import Souvenir from './Souvenir';

export const metadata={
  title:'Spaceee — あなたの空間',
  robots:{index:false,follow:false},
  referrer:'no-referrer',
};

export default async function SouvenirPage({searchParams}) {
  const {token}=await searchParams;
  const imageEndpoint=typeof token==='string' && token.length>0 && token.length<=2048
    ? `/api/exhibition/mobile-download?${new URLSearchParams({token,view:'inline'})}` : null;
  return <Souvenir key={imageEndpoint} imageEndpoint={imageEndpoint}
    trackActivity={process.env.SPACEEE_EXHIBITION_DASHBOARD_EVENTS==='1'}/>;
}
