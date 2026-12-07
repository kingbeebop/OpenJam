"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

export default function OptionsMenu({ slug }: { slug: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Options"
        className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-700 text-zinc-300 hover:border-zinc-500"
      >
        ⋯
      </button>
      {open && (
        <div className="absolute right-0 top-11 z-40 w-48 rounded-lg border border-zinc-700 bg-zinc-900 py-1 shadow-xl">
          <Link
            href={`/jam/${slug}`}
            className="block px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-800"
            onClick={() => setOpen(false)}
          >
            Public signup page
          </Link>
          <Link
            href={`/jam/${slug}/visualizer`}
            className="block px-4 py-2 text-sm text-amber-400 hover:bg-zinc-800"
            onClick={() => setOpen(false)}
          >
            Visualizer
          </Link>
        </div>
      )}
    </div>
  );
}
