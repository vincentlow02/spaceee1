import { Maximize, Download, ArrowUp, Paperclip, Layers, Sparkles, X, Ellipsis } from 'lucide-react';
export default function RefinementIcon({type,className = 'size-5'}) {
  const Component = {expand:Maximize,download:Download,send:ArrowUp,attach:Paperclip,context:Layers,sparkle:Sparkles,close:X,more:Ellipsis}[type];
  return Component ? <Component className={className} strokeWidth={1.75} aria-hidden="true"/> : null;
}
