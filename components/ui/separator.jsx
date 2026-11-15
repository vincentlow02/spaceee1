// Adapted from shadcn/ui new-york-v4 separator (MIT).
// https://github.com/shadcn-ui/ui — see shadcn-LICENSE.md.
"use client";
import * as React from "react";
import { cn } from "@/lib/utils";
import * as SeparatorPrimitive from "@radix-ui/react-separator";
function Separator({ className, orientation = "horizontal", decorative = true, ...props }) {
    return (<SeparatorPrimitive.Root data-slot="separator" decorative={decorative} orientation={orientation} className={cn("shrink-0 bg-border data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-px", className)} {...props}/>);
}
export { Separator };
