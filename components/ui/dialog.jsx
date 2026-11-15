'use client';
import * as Primitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
export const Dialog = Primitive.Root;
export const DialogTitle = Primitive.Title;
export const DialogDescription = Primitive.Description;
export const DialogClose = Primitive.Close;
export function DialogContent({children,className,overlayClassName,closeClassName,closeLabel='Close',...props}) {
  return <Primitive.Portal><Primitive.Overlay className={cn('fixed inset-0 z-[80] bg-black/40',overlayClassName)}/><Primitive.Content className={cn('fixed left-1/2 top-1/2 z-[90] max-h-[90dvh] w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 overflow-auto rounded-2xl bg-white p-6 text-[#202420] shadow-lg',className)} {...props}>{children}<Primitive.Close className={cn('absolute right-2 top-2 flex size-11 items-center justify-center rounded-lg focus-visible:outline-2',closeClassName)} aria-label={closeLabel}><X size={18}/></Primitive.Close></Primitive.Content></Primitive.Portal>;
}
