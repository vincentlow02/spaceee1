'use client';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { cn } from '@/lib/utils';
export const DropdownMenu = Menu.Root;
export const DropdownMenuTrigger = Menu.Trigger;
export function DropdownMenuLabel({className,...props}) {
  return <Menu.Label className={cn('px-3 py-2 text-xs font-medium text-[#68645f]',className)} {...props}/>;
}
export function DropdownMenuSeparator({className,...props}) {
  return <Menu.Separator className={cn('my-1 h-px bg-[#e9e6e1]',className)} {...props}/>;
}
export function DropdownMenuContent({className,sideOffset=5,...props}) {
  return <Menu.Portal><Menu.Content sideOffset={sideOffset} className={cn('z-[70] min-w-40 rounded-xl border border-[#e5e7e2] bg-white p-1 text-[#202420] shadow-sm',className)} {...props}/></Menu.Portal>;
}
export function DropdownMenuItem({className,...props}) {
  return <Menu.Item className={cn('flex min-h-11 cursor-default items-center gap-2 rounded-lg px-3 text-sm outline-none focus:bg-[#f2f2f2] data-[disabled]:opacity-50 [&_svg]:size-4',className)} {...props}/>;
}
