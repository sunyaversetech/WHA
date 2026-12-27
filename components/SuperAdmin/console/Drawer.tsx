"use client";

// Right-hand detail panel used across the console (the design's drawer).
// Built on the Radix dialog, so focus is trapped while open, Escape closes it
// and focus returns to the button that opened it.

import React from "react";
import { Dialog } from "radix-ui";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { focusRing } from "./ui";

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  badge,
  avatar,
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: React.ReactNode;
  badge?: React.ReactNode;
  avatar?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[rgba(5,30,58,0.35)] data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <Dialog.Content
          className={cn(
            "fixed inset-y-0 right-0 z-50 flex w-full max-w-[580px] flex-col bg-white font-sans text-wha-navy shadow-[-12px_0_40px_rgba(5,30,58,0.15)]",
            "data-[state=open]:animate-in data-[state=open]:slide-in-from-right-10 data-[state=open]:fade-in-0 motion-reduce:animate-none",
          )}>
          <div className="flex shrink-0 items-start gap-3.5 border-b border-[#EDF0F6] px-6 pb-4 pt-[22px]">
            {avatar}
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <Dialog.Title className="m-0 font-display text-xl font-bold text-wha-navy">{title}</Dialog.Title>
                {badge}
              </div>
              {subtitle ? (
                <Dialog.Description asChild>
                  <div className="flex flex-col gap-0.5 text-[13px] text-wha-muted">{subtitle}</div>
                </Dialog.Description>
              ) : (
                <Dialog.Description className="sr-only">Details for {title}</Dialog.Description>
              )}
            </div>
            <Dialog.Close
              aria-label="Close"
              className={cn(
                "flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F2F5FA] text-wha-navy hover:bg-wha-ice",
                focusRing,
              )}>
              <X aria-hidden="true" size={18} strokeWidth={2.2} />
            </Dialog.Close>
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-[18px]">{children}</div>
          {footer ? (
            <div className="flex shrink-0 flex-wrap justify-end gap-2.5 border-t border-[#EDF0F6] px-6 pb-5 pt-3.5">
              {footer}
            </div>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
