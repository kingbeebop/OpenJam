"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import QrCode from "./QrCode";

export default function QrModal({
  url,
  trigger,
  title,
  description,
  children,
}: {
  url: string;
  /** The full clickable trigger element (a <Button>, icon button, etc.) — rendered as-is via Radix's `asChild`, not wrapped in another button. */
  trigger: React.ReactNode;
  title: string;
  description?: string;
  /** Optional extra content rendered below the QR — e.g. a form so people
   * standing right at the screen can fill it in directly instead of scanning. */
  children?: React.ReactNode;
}) {
  return (
    <Dialog>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader className="items-center text-center">
          <DialogTitle className="text-2xl">{title}</DialogTitle>
          {description && <DialogDescription className="text-base">{description}</DialogDescription>}
        </DialogHeader>

        <div className="flex flex-col items-center gap-4">
          <QrCode url={url} size={260} />
          <p className="max-w-full truncate text-xs text-muted-foreground">{url}</p>
        </div>

        {children && (
          <div className="border-t border-border pt-4 text-left">
            <p className="mb-4 text-center text-sm text-muted-foreground">Or fill it in right here —</p>
            {children}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
