"use client";

import { useEffect, useState } from "react";
import QrCode from "./QrCode";

export default function QrModal({
  url,
  triggerLabel,
  title,
  description,
  triggerClassName,
  children,
}: {
  url: string;
  triggerLabel: React.ReactNode;
  title: string;
  description?: string;
  triggerClassName?: string;
  /** Optional extra content rendered below the QR — e.g. a form so people
   * standing right at the screen can fill it in directly instead of scanning. */
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          triggerClassName ??
          "rounded-lg border border-zinc-700 px-3 py-1.5 text-sm text-zinc-300 hover:border-zinc-500"
        }
      >
        {triggerLabel}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/95 p-8"
          onClick={() => setOpen(false)}
        >
          <div className="mx-auto flex min-h-full max-w-lg flex-col items-center justify-center gap-6 text-center">
            <div onClick={(e) => e.stopPropagation()} className="flex w-full flex-col items-center gap-6">
              <h2 className="text-3xl font-bold text-white">{title}</h2>
              {description && <p className="text-lg text-zinc-400">{description}</p>}
              <QrCode url={url} size={300} />
              <p className="break-all text-sm text-zinc-500">{url}</p>

              {children && (
                <div className="w-full border-t border-zinc-800 pt-6 text-left">
                  <p className="mb-4 text-center text-sm text-zinc-500">
                    Or fill it in right here —
                  </p>
                  {children}
                </div>
              )}

              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg bg-amber-500 px-6 py-2.5 font-semibold text-zinc-950 hover:bg-amber-400"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
