import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-white hover:bg-primary-dark", outline: "border border-line bg-white hover:bg-canvas",
        ghost: "hover:bg-canvas", success: "bg-green-700 text-white hover:bg-green-800", danger: "border border-red-200 bg-white text-red-700 hover:bg-red-50",
      },
      size: { default: "h-9 px-3.5", sm: "h-8 px-2.5 text-sm", icon: "size-8" },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);
export function Button({ className, variant, size, asChild, ...p }: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const C = asChild ? Slot : "button";
  return <C className={cn(buttonVariants({ variant, size }), className)} {...(asChild ? {} : { type: p.type ?? "button" })} {...p} />;
}
