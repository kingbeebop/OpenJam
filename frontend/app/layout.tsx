import type { Metadata } from "next";
import "./globals.css";
import { ToastProvider } from "@/components/ToastProvider";
import { Geist } from "next/font/google";
import { cn } from "@/lib/utils";

const geist = Geist({subsets:['latin'],variable:'--font-sans'});

export const metadata: Metadata = {
  title: "Open Jam",
  description: "Sign up, get called up, and jam.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // This app is always dark — no light-mode toggle — so the `dark`
    // class is applied unconditionally rather than left to a user
    // preference, and the theme tokens in globals.css only really need
    // to make sense for the `.dark` block.
    <html lang="en" className={cn("dark h-full antialiased", "font-sans", geist.variable)}>
      <body className="flex min-h-full flex-col">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
