import RemoteControl from '@/components/exhibition/RemoteControl';

export const metadata={title:'Spaceee — Exhibition Controller'};
export default function ControlPage() {return <RemoteControl healthTracking={process.env.SPACEEE_EXHIBITION_HEALTH_TRACKING==='1'}/>;}
