'use client';
import { Ellipsis, Pencil, Share2, Lock, Trash2, ArrowUpRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { DropdownMenu,DropdownMenuTrigger,DropdownMenuContent,DropdownMenuItem } from '@/components/ui/dropdown-menu';
export default function SpaceActions({space,onOpen,onRename,onDelete,onShare}) {
  const t = useTranslations('history');
  return <DropdownMenu><DropdownMenuTrigger asChild><button type="button" className="flex size-11 shrink-0 items-center justify-center rounded-lg text-[#626a63] hover:bg-[#f0f0ef]" aria-label={t('options',{title:space.title})}><Ellipsis size={18} strokeWidth={1.75}/></button></DropdownMenuTrigger><DropdownMenuContent align="end">
    <DropdownMenuItem onSelect={()=>onOpen(space.id)}><ArrowUpRight/>{t('open')}</DropdownMenuItem>
    <DropdownMenuItem onSelect={()=>onRename(space)}><Pencil/>{t('rename')}</DropdownMenuItem>
    <DropdownMenuItem disabled={!space.cloud} onSelect={()=>onShare(space)}>{space.published?<Lock/>:<Share2/>}{space.published?t('unpublish'):t('share')}</DropdownMenuItem>
    <DropdownMenuItem onSelect={()=>onDelete(space)}><Trash2/>{t('delete')}</DropdownMenuItem>
  </DropdownMenuContent></DropdownMenu>;
}
