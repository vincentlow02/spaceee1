'use client';

import * as Popover from '@radix-ui/react-popover';
import Link from 'next/link';

export default function SidebarAccount({compact = false, onOpenSettings}) {
  return <div className="flex w-full items-center gap-1">
    <Popover.Root>
      <Popover.Trigger asChild>
        <button type="button" aria-label="Guest account information" title={compact ? 'Guest · Guest workspace' : undefined} className={`flex min-w-0 items-center rounded-xl py-2 text-left transition-colors hover:bg-[#f7f7f7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-spacee-muted ${compact ? 'w-full justify-center' : 'flex-1 gap-2 px-1'}`}>
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#fa9283] text-sm font-medium text-white" aria-hidden="true">G</span>
          {!compact && <><span className="min-w-0 flex-1"><span className="block text-sm font-medium text-spacee-ink">Guest</span><span className="block whitespace-nowrap text-[11px] leading-5 text-spacee-muted">Guest workspace</span></span></>}
        </button>
      </Popover.Trigger>
      <Popover.Portal><Popover.Content side="top" align="start" sideOffset={12} collisionPadding={16} className="z-[60] w-56 rounded-xl border border-spacee-line bg-white p-4 font-sans text-xs text-spacee-ink shadow-lg outline-none">
        <p className="mb-2 font-medium">Guest · Guest workspace</p><span className="text-spacee-muted">Your guest identity is restored on this browser. Clearing site data may remove access to your private cloud spaces.</span>
        <nav className="mt-4 flex flex-col gap-3" aria-label="Development tools"><Link href="/recognition-test">Recognition test</Link><Link href="/spacee-prototype">Position prototype</Link><Link href="/generation-preview">Result design preview</Link></nav>
        <Popover.Close className="mt-4 cursor-pointer text-spacee-muted">Close</Popover.Close>
      </Popover.Content></Popover.Portal>
    </Popover.Root>
  </div>;
}
