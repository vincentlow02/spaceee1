import { Slot } from '@radix-ui/react-slot';
import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';
const variants = cva('inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#54725b] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-[18px] [&_svg]:shrink-0', {
  variants:{variant:{
    default:'bg-[#202420] text-white hover:bg-[#394739]',
    outline:'border border-[#e5e7e2] bg-white text-[#202420] hover:bg-[#f0f2ed]',
    ghost:'text-[#202420] hover:bg-[#f0f2ed]',
    destructive:'bg-[#913b33] text-white hover:bg-[#7a302a]',
  }},defaultVariants:{variant:'default'},
});
export function Button({className,variant,asChild=false,...props}) {
  const Component = asChild ? Slot : 'button';
  return <Component data-slot="button" className={cn(variants({variant}),className)} {...props}/>;
}
