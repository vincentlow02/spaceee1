'use client';
import * as Primitive from '@radix-ui/react-alert-dialog';
export const AlertDialog = Primitive.Root;
export const AlertDialogTitle = Primitive.Title;
export const AlertDialogDescription = Primitive.Description;
export const AlertDialogCancel = Primitive.Cancel;
export function AlertDialogContent({children}) {
  return <Primitive.Portal><Primitive.Overlay className="fixed inset-0 z-[80] bg-black/40"/><Primitive.Content className="fixed left-1/2 top-1/2 z-[90] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-white p-6 text-[#202420] shadow-lg">{children}</Primitive.Content></Primitive.Portal>;
}
