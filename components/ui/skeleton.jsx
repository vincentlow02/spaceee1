// Adapted from shadcn/ui new-york-v4 skeleton (MIT).
// https://github.com/shadcn-ui/ui — see shadcn-LICENSE.md.
import { cn } from "@/lib/utils";
function Skeleton({ className, ...props }) {
    return (<div data-slot="skeleton" className={cn("animate-pulse rounded-md bg-accent", className)} {...props}/>);
}
export { Skeleton };
