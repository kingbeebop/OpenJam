"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

export default function QrCode({ url, size = 180 }: { url: string; size?: number }) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(url, { width: size, margin: 1, color: { dark: "#000000", light: "#ffffff" } })
      .then((result) => {
        if (!cancelled) setDataUrl(result);
      })
      .catch(() => {
        if (!cancelled) setDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [url, size]);

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className="flex items-center justify-center rounded-lg bg-muted text-xs text-muted-foreground"
      >
        Generating...
      </div>
    );
  }

  // eslint-disable-next-line @next/next/no-img-element -- data: URL, not something next/image's remote optimizer should touch
  return <img src={dataUrl} alt="QR code to join this jam" width={size} height={size} className="rounded-lg bg-white p-2" />;
}
