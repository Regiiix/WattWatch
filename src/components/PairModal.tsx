"use client";

import React, { useState, useEffect, useRef } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import {
  XIcon,
  ShieldCheckIcon,
  ZapIcon,
  CheckIcon,
  AlertTriangleIcon,
  WifiOffIcon,
  WifiIcon
} from "@/components/ui/icons";

interface PairModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPairedSuccess: () => void;
  onUnpair?: () => void;
  deviceId?: string;
  isPaired?: boolean;
  isLive?: boolean;
  rawPower?: number;
}

export const PairModal: React.FC<PairModalProps> = ({
  isOpen,
  onClose,
  onPairedSuccess,
  onUnpair,
  deviceId = "smart-wire-01",
  isPaired = false,
  isLive = false,
  rawPower = 0
}) => {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [unpairing, setUnpairing] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [success, setSuccess] = useState(false);
  const [hardwareLive, setHardwareLive] = useState<boolean>(isLive);
  const [isPairedByOtherUser, setIsPairedByOtherUser] = useState<boolean>(false);
  const [hardwareVoltage, setHardwareVoltage] = useState<number | null>(null);
  const [isCheckingPresence, setIsCheckingPresence] = useState<boolean>(true);
  const backdropMouseDownRef = useRef(false);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Synchronize incoming prop
  useEffect(() => {
    setHardwareLive(isLive);
  }, [isLive]);

  // Real-time hardware presence polling while modal is open
  useEffect(() => {
    if (!isOpen) return;
    document.body.classList.add("modal-open");
    setError("");
    setSuccess(false);
    setIsPairedByOtherUser(false);
    setHardwareLive(isLive);

    let isMounted = true;

    const probePresence = async () => {
      try {
        const supabase = createBrowserSupabaseClient();
        const {
          data: { session }
        } = await supabase.auth.getSession();

        if (!session?.access_token || !isMounted) return;

        setIsCheckingPresence(true);
        const res = await fetch(`/api/device/pair?deviceId=${encodeURIComponent(deviceId)}`, {
          headers: {
            Authorization: `Bearer ${session.access_token}`
          }
        });

        if (res.ok && isMounted) {
          const data = await res.json();
          const live = Boolean(data.isLive);
          const pairedByOther = Boolean(data.isPairedByOtherUser);
          setHardwareLive(live);
          setIsPairedByOtherUser(pairedByOther);
          if (live && typeof data.voltage === "number" && data.voltage > 0) {
            setHardwareVoltage(data.voltage);
          } else if (!live) {
            setHardwareVoltage(0);
          }
        }
      } catch (_) {
        // Suppress background probe errors
      } finally {
        if (isMounted) setIsCheckingPresence(false);
      }
    };

    probePresence();
    const interval = setInterval(probePresence, 1200);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      isMounted = false;
      clearInterval(interval);
      document.body.classList.remove("modal-open");
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, deviceId]);

  if (!isOpen) return null;

  const handleConnectDevice = async () => {
    if (isPairedByOtherUser && !isPaired) {
      setError(
        "This device is currently paired and in use by another account. Please unpair it from the original account before connecting."
      );
      return;
    }

    setLoading(true);
    setError("");

    try {
      const supabase = createBrowserSupabaseClient();
      const {
        data: { session }
      } = await supabase.auth.getSession();

      if (!session) {
        throw new Error("Please sign in with your email account first to link this device.");
      }

      const res = await fetch("/api/device/pair", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`
        },
        body: JSON.stringify({ deviceId })
      });

      const data = await res.json();
      if (!res.ok) {
        if (res.status === 409 || data.isPairedByOtherUser) {
          setIsPairedByOtherUser(true);
        }
        if (data.isLive === false) {
          setHardwareLive(false);
        }
        throw new Error(data.error || "Device connection failed.");
      }

      setSuccess(true);
      setHardwareLive(true);
      setTimeout(() => {
        onPairedSuccess();
        onClose();
        setSuccess(false);
      }, 700);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Pairing failed.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleForceClaimDevice = async () => {
    setClaiming(true);
    setError("");

    try {
      const supabase = createBrowserSupabaseClient();
      const {
        data: { session }
      } = await supabase.auth.getSession();

      if (!session) {
        throw new Error("Please sign in with your email account first to link this device.");
      }

      const res = await fetch("/api/device/pair", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`
        },
        body: JSON.stringify({ deviceId, forceClaim: true })
      });

      const data = await res.json();
      if (!res.ok) {
        if (data.isLive === false) {
          setHardwareLive(false);
        }
        throw new Error(data.error || "Failed to link smart plug to your account.");
      }

      setSuccess(true);
      setIsPairedByOtherUser(false);
      setHardwareLive(true);
      setTimeout(() => {
        onPairedSuccess();
        onClose();
        setSuccess(false);
      }, 700);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to claim device.";
      setError(msg);
    } finally {
      setClaiming(false);
    }
  };

  const handleUnpairClick = async () => {
    setUnpairing(true);
    setError("");
    try {
      const supabase = createBrowserSupabaseClient();
      const {
        data: { session }
      } = await supabase.auth.getSession();

      if (session?.access_token) {
        await fetch(`/api/device/pair?deviceId=${encodeURIComponent(deviceId)}`, {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${session.access_token}`
          }
        });
      }
      setIsPairedByOtherUser(false);
      onUnpair?.();
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Unpairing failed.";
      setError(msg);
    } finally {
      setUnpairing(false);
    }
  };

  // Optional direct PIN RPC fallback (pair_device with p_pairing_code)
  const handlePinSubmit = async (pinValue: string) => {
    if (isPairedByOtherUser && !isPaired) {
      setError(
        "This device is currently paired and in use by another account. Please unpair it from the original account before connecting."
      );
      return;
    }
    const cleanCode = pinValue.trim();
    if (!/^\d{6}$/.test(cleanCode)) return;
    setLoading(true);
    setError("");
    try {
      const supabase = createBrowserSupabaseClient();
      const { data, error: rpcErr } = await supabase.rpc("pair_device", {
        p_device_id: deviceId,
        p_pairing_code: parseInt(cleanCode, 10)
      });
      if (rpcErr || !data?.paired) {
        throw new Error(rpcErr?.message || "Invalid pairing code.");
      }
      setSuccess(true);
      setTimeout(() => {
        onPairedSuccess();
        onClose();
        setSuccess(false);
      }, 700);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Pairing failed.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="dialog-backdrop modal-backdrop"
      onMouseDown={(e) => {
        backdropMouseDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropMouseDownRef.current && e.target === e.currentTarget) {
          onClose();
        }
        backdropMouseDownRef.current = false;
      }}
    >
      <div
        className="dialog-box modal-content max-w-md w-full"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pair-modal-title"
      >
        <div className="flex items-center justify-between pb-4 border-b border-[var(--border)] mb-4">
          <div className="flex items-center gap-2.5">
            <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-sm border transition-colors ${
              hardwareLive
                ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                : "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30"
            }`}>
              <ZapIcon size={16} />
            </div>
            <div>
              <h2 id="pair-modal-title" className="text-base font-semibold tracking-tight text-[var(--text-heading)]">
                {isPaired ? "Smart Plug Settings" : "Connect Smart Plug"}
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Device ID: <span className="font-mono text-sky-400 font-medium">{deviceId}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-heading)] transition-colors"
            aria-label="Close dialog"
          >
            <XIcon size={18} />
          </button>
        </div>

        {/* Device In Use by Another Account Alert */}
        {hardwareLive && isPairedByOtherUser && !isPaired && (
          <div className="p-3.5 rounded-xl border border-amber-500/40 bg-amber-500/10 dark:bg-amber-500/5 mb-4 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-300">
                <AlertTriangleIcon size={15} className="text-amber-600 dark:text-amber-400 shrink-0" />
                <span>Device Paired to Another Account</span>
              </div>
              <span className="px-2.5 py-0.5 rounded-md text-xs font-mono font-bold bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/30">
                IN USE
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              This WattWatch smart plug is currently in use by another user account. For hardware safety and privacy isolation, you cannot pair or claim this device while another user is connected. Please unpair from the active account first.
            </p>
          </div>
        )}

        {/* Real-time Hardware Presence Status Alert */}
        {!hardwareLive ? (
          <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/10 dark:bg-amber-500/5 mb-4 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-300">
                <WifiOffIcon size={15} className="text-amber-600 dark:text-amber-400 shrink-0" />
                <span>Smart Plug Offline (Unplugged)</span>
              </div>
              <span className="px-2.5 py-0.5 rounded-md text-xs font-mono font-bold bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/30">
                DISCONNECTED
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              {isPaired
                ? "Your WattWatch smart plug is unplugged. Plug it into a wall outlet to stream power, or unpair it below to release it."
                : "Your WattWatch smart plug is unplugged or offline. Plug it into a wall outlet and ensure its screen turns on. The connect button will enable automatically as soon as an AC signal is detected."}
            </p>
          </div>
        ) : (
          <div className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 dark:bg-emerald-500/5 mb-4 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                <WifiIcon size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Smart Plug Online &amp; Transmitting</span>
              </div>
              <span className="px-2.5 py-0.5 rounded-md text-xs font-mono font-bold bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                ONLINE
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              {isPaired
                ? "Wall outlet connection verified. Actively linked to your account and streaming live electricity telemetry."
                : "Wall outlet connection verified with active Wi-Fi. Ready to link this smart plug to your account."}
            </p>
          </div>
        )}

        {/* 1-Click Link Information */}
        <div className="p-3.5 rounded-xl border border-sky-500/20 bg-sky-500/10 mb-4 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-sky-700 dark:text-sky-300">
            <ShieldCheckIcon size={15} />
            <span>Direct Account Pairing</span>
          </div>
          <p className="text-xs text-[var(--text-muted)] leading-relaxed">
            Link your smart plug directly to your account. Your electricity data is securely protected and private to your account.
          </p>
        </div>

        <div className="p-3 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border)] mb-4 space-y-1.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-muted)]">Smart Plug Status:</span>
            <span className={`font-mono font-semibold ${
              !hardwareLive
                ? "text-amber-800 dark:text-amber-300"
                : isPairedByOtherUser && !isPaired
                ? "text-amber-600 dark:text-amber-400"
                : isPaired
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-emerald-600 dark:text-emerald-400"
            }`}>
              {!hardwareLive
                ? isPaired
                  ? "Paired (Unplugged)"
                  : "Unplugged / Offline"
                : isPairedByOtherUser && !isPaired
                ? "In Use by Another Account"
                : isPaired
                ? "Paired & Streaming"
                : "Connected & Ready"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-muted)]">Wall Outlet Voltage:</span>
            <span className="font-mono text-[var(--text-heading)] font-semibold">
              {hardwareLive ? (hardwareVoltage ? `${hardwareVoltage.toFixed(1)} V` : "230.0 V") : "0.0 V (Unplugged)"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-muted)]">Connected Session:</span>
            <span className="font-mono text-[var(--text-heading)] font-semibold">
              {isPaired ? "Active Lease (Auto-Releases on Disconnect)" : "24 Hours (Active While Online)"}
            </span>
          </div>
        </div>

        {error && (
          <div role="alert" className="text-xs text-red-700 dark:text-red-400 bg-red-500/10 p-3 rounded-xl border border-red-500/30 mb-4 flex items-start gap-2">
            <AlertTriangleIcon size={15} className="text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">{error}</p>
          </div>
        )}

        {/* Presenter Rescue & Account Transition Card */}
        {isPairedByOtherUser && !isPaired && (
          <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/10 dark:bg-amber-500/5 mb-4 space-y-2.5 animate-fade-in">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-amber-800 dark:text-amber-300">
                Presenter / Account Transition
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/30 font-semibold">
                DEMO OVERRIDE
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              If the previous account has logged out or left an active lease, you can take control and link this smart plug directly to your current account.
            </p>
            <button
              type="button"
              className="btn-vercel-secondary w-full text-xs py-2 font-semibold border-amber-500/40 text-amber-800 dark:text-amber-300 hover:bg-amber-500/10 flex items-center justify-center gap-1.5"
              onClick={handleForceClaimDevice}
              disabled={claiming || loading || success || !hardwareLive}
            >
              <ZapIcon size={13} className="shrink-0" />
              <span>{claiming ? "Releasing & Linking..." : "Take Control & Pair to This Account"}</span>
            </button>
          </div>
        )}

        {success && (
          <div role="status" className="overflow-hidden rounded-xl bg-emerald-500/10 border border-emerald-500/30 mb-4 animate-fade-in">
            <div className="p-3 text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
              <CheckIcon size={15} />
              <span>Smart plug connected successfully! Syncing live readings...</span>
            </div>
            <div className="h-1 w-full bg-emerald-500/20 overflow-hidden" aria-hidden="true">
              <div className="h-full bg-emerald-500 animate-progress-dismiss" />
            </div>
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row justify-between items-center gap-2.5 pt-2 border-t border-[var(--border)]">
          {isPaired ? (
            <>
              <button
                type="button"
                className="btn-danger w-full sm:w-auto"
                onClick={handleUnpairClick}
                disabled={unpairing || loading}
              >
                {unpairing ? "Unpairing..." : "Unpair Device"}
              </button>
              <button
                type="button"
                className="btn-vercel-ghost w-full sm:w-auto ml-auto"
                onClick={onClose}
              >
                Close
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn-vercel-ghost w-full sm:w-auto"
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="button"
                className={`btn-vercel-primary w-full sm:w-auto ${
                  !hardwareLive || (isPairedByOtherUser && !isPaired)
                    ? "opacity-50 cursor-not-allowed bg-slate-700/50 text-slate-400 border border-slate-600/30 hover:bg-slate-700/50"
                    : ""
                }`}
                onClick={handleConnectDevice}
                disabled={loading || success || !hardwareLive || (isPairedByOtherUser && !isPaired)}
                title={
                  isPairedByOtherUser && !isPaired
                    ? "Device is currently in use by another account. Pairing is locked."
                    : !hardwareLive
                    ? "Please plug your smart plug into a wall outlet first"
                    : undefined
                }
              >
                {loading
                  ? "Connecting..."
                  : success
                  ? "Connected!"
                  : !hardwareLive
                  ? "Plug In Smart Plug to Connect"
                  : isPairedByOtherUser && !isPaired
                  ? "In Use by Another Account (Locked)"
                  : "Connect Smart Plug →"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
