"use client";
import { useFormStatus } from "react-dom";
import type { ComponentProps } from "react";

import { buttonBase, buttonVariants } from "./button-styles";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function Spinner({ className = "size-4" }: { className?: string }) {
  return <span className={cx("inline-block shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent", className)} aria-hidden />;
}

/**
 * Every submit button shows a spinner and locks the moment its form is sent, so a click never
 * looks ignored, even on forms that don't track their own pending state.
 */
export function Button({ variant = "primary", className, children, disabled, type, ...p }: ComponentProps<"button"> & { variant?: keyof typeof buttonVariants }) {
  const { pending } = useFormStatus();
  const busy = pending && type !== "button" && type !== "reset";
  return (
    <button {...p} type={type} disabled={disabled || busy} aria-busy={busy || undefined}
      className={cx(buttonBase, busy ? "cursor-wait" : "disabled:cursor-not-allowed", buttonVariants[variant], className)}>
      {busy && <Spinner />}
      {children}
    </button>
  );
}
