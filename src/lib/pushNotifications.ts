import { getBrowserSupabaseClientAsync } from "@/lib/supabaseLoader";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";

export type LockPushStatus =
  | "unsupported"
  | "denied"
  | "subscribed_push"
  | "local_only"
  | "error";

export interface EnableLockNotificationResult {
  status: LockPushStatus;
  permission: NotificationPermission | "unsupported";
  message: string;
}

export function isBrowserNotificationSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function isWebPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const view = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    view[i] = rawData.charCodeAt(i);
  }
  return buffer;
}

async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return null;
  }
  try {
    const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    await navigator.serviceWorker.ready.catch(() => null);
    return registration;
  } catch {
    return null;
  }
}

function getDeviceLabel(): string {
  if (typeof navigator === "undefined") return "Browser";
  const ua = navigator.userAgent || "";
  if (/android/i.test(ua)) return "Android Browser";
  if (/iphone|ipad|ipod/i.test(ua)) return "iOS Web App";
  if (/windows/i.test(ua)) return "Windows Browser";
  if (/macintosh/i.test(ua)) return "macOS Browser";
  return "Web Browser";
}

export async function getActivePushSubscriptionState(): Promise<{
  permission: NotificationPermission | "unsupported";
  hasPushSubscription: boolean;
}> {
  if (!isBrowserNotificationSupported()) {
    return { permission: "unsupported", hasPushSubscription: false };
  }
  const permission = Notification.permission;
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    return { permission, hasPushSubscription: false };
  }
  try {
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    return { permission, hasPushSubscription: Boolean(sub) };
  } catch {
    return { permission, hasPushSubscription: false };
  }
}

export async function enableManualLockNotifications(
  userId?: string | null
): Promise<EnableLockNotificationResult> {
  if (!isBrowserNotificationSupported()) {
    return {
      status: "unsupported",
      permission: "unsupported",
      message: "System notifications are unsupported in this browser. In-app banners and wake-up cards remain active."
    };
  }

  let permission: NotificationPermission = Notification.permission;
  if (permission === "default") {
    try {
      permission = await Notification.requestPermission();
    } catch {
      permission = Notification.permission;
    }
  }

  if (permission !== "granted") {
    return {
      status: "denied",
      permission,
      message: "Browser notification permission was blocked. In-app completion banners still appear automatically."
    };
  }

  const registration = await registerServiceWorker();

  if (!userId || !isWebPushSupported() || !registration || !supabaseUrl) {
    return {
      status: "local_only",
      permission,
      message: "Desktop/background alerts enabled. Reopening this website will also show your completion report."
    };
  }

  try {
    const resp = await fetch(`${supabaseUrl}/functions/v1/send-lock-notification`, {
      method: "GET"
    });
    if (!resp.ok) {
      return {
        status: "local_only",
        permission,
        message: "Browser & service worker alerts enabled. Closed-app push awaits cloud Edge Function activation."
      };
    }

    const payload = (await resp.json()) as { publicKey?: string };
    const publicKey = payload?.publicKey?.trim();
    if (!publicKey) {
      return {
        status: "local_only",
        permission,
        message: "Browser alerts enabled. Closed-app push awaits VAPID configuration."
      };
    }

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey)
      });
    }

    const json = subscription.toJSON();
    const p256dh = json.keys?.p256dh;
    const auth = json.keys?.auth;
    if (!subscription.endpoint || !p256dh || !auth) {
      return {
        status: "local_only",
        permission,
        message: "Browser alerts enabled."
      };
    }

    const supabase = await getBrowserSupabaseClientAsync();
    const { error } = await supabase.from("push_subscriptions").upsert(
      {
        user_id: userId,
        endpoint: subscription.endpoint,
        p256dh,
        auth,
        device_label: getDeviceLabel(),
        updated_at: new Date().toISOString()
      },
      { onConflict: "endpoint" }
    );

    if (error) {
      return {
        status: "local_only",
        permission,
        message: "Browser alerts enabled (push subscription sync paused)."
      };
    }

    return {
      status: "subscribed_push",
      permission,
      message: "Push notifications armed! You will be alerted when Manual Lock finishes even if this tab or app is closed."
    };
  } catch {
    return {
      status: "local_only",
      permission,
      message: "Browser alerts enabled."
    };
  }
}

export async function showCompletionSystemNotification(params: {
  title: string;
  body: string;
  sessionId: string;
}): Promise<void> {
  if (!isBrowserNotificationSupported() || Notification.permission !== "granted") {
    return;
  }

  try {
    if ("serviceWorker" in navigator) {
      const reg =
        (await navigator.serviceWorker.getRegistration("/")) ??
        (await registerServiceWorker());
      if (reg && typeof reg.showNotification === "function") {
        const options: NotificationOptions & {
          actions?: Array<{ action: string; title: string }>;
        } = {
          body: params.body,
          icon: "/icons/wattwatch-plug-192.png",
          badge: "/icons/wattwatch-badge-96.png",
          tag: `wattwatch-lock-${params.sessionId}`,
          requireInteraction: false,
          actions: [
            { action: "view", title: "View Details" },
            { action: "dismiss", title: "Dismiss" }
          ],
          data: { url: "/", sessionId: params.sessionId }
        };
        await reg.showNotification(params.title, options);
        return;
      }
    }

    if (typeof Notification === "function") {
      new Notification(params.title, {
        body: params.body,
        icon: "/icons/wattwatch-plug-192.png",
        tag: `wattwatch-lock-${params.sessionId}`
      });
    }
  } catch {}
}
