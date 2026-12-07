"use client";

import { useEffect, useState } from "react";
import { getVapidPublicKey, subscribePush, unsubscribePush, ApiError } from "@/lib/api";
import { useToast } from "@/components/ToastProvider";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const output = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) output[i] = rawData.charCodeAt(i);
  return output;
}

type Status = "checking" | "unsupported" | "idle" | "subscribed";

// Opt-in Web Push, keyed to this musician's own id — no account needed.
// Degrades to rendering nothing if the browser doesn't support push, or
// the server has no VAPID keys configured.
export default function NotifyMeButton({ slug, musicianId }: { slug: string; musicianId: string }) {
  const toast = useToast();
  const [status, setStatus] = useState<Status>("checking");
  const [working, setWorking] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function check() {
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        if (!cancelled) setStatus("unsupported");
        return;
      }
      try {
        await getVapidPublicKey();
      } catch {
        if (!cancelled) setStatus("unsupported");
        return;
      }
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = await reg?.pushManager.getSubscription();
        if (!cancelled) setStatus(sub ? "subscribed" : "idle");
      } catch {
        if (!cancelled) setStatus("idle");
      }
    }

    check();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleEnable() {
    setWorking(true);
    try {
      const { publicKey } = await getVapidPublicKey();
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        // TS's lib.dom types want a plain-ArrayBuffer-backed view here;
        // Uint8Array is now generic over ArrayBufferLike by default, so
        // this is a type-level mismatch only — the runtime value is fine.
        applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
      });
      await subscribePush(slug, musicianId, sub.toJSON());
      setStatus("subscribed");
      toast.success("Notifications on — we'll ping you when you're up!");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Couldn't enable notifications");
    } finally {
      setWorking(false);
    }
  }

  async function handleDisable() {
    setWorking(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      await sub?.unsubscribe();
      await unsubscribePush(slug, musicianId);
      setStatus("idle");
      toast.success("Notifications off");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Couldn't turn off notifications");
    } finally {
      setWorking(false);
    }
  }

  if (status === "unsupported" || status === "checking") return null;

  if (status === "subscribed") {
    return (
      <button
        onClick={handleDisable}
        disabled={working}
        className="w-full rounded-lg border border-amber-500 bg-amber-500/10 px-4 py-2.5 text-sm font-semibold text-amber-300 hover:bg-amber-500/20 disabled:opacity-50"
      >
        🔔 Notifications on — tap to turn off
      </button>
    );
  }

  return (
    <button
      onClick={handleEnable}
      disabled={working}
      className="w-full rounded-lg border border-zinc-700 px-4 py-2.5 text-sm font-semibold text-zinc-300 hover:border-zinc-500 disabled:opacity-50"
    >
      {working ? "Enabling..." : "🔔 Notify me when I'm up"}
    </button>
  );
}
