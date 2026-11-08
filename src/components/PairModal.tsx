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
  deviceId?: string;
  isLive?: boolean;
  rawPower?: number;
}

export const PairModal: React.FC<PairModalProps> = ({
  isOpen,
  onClose,
  onPairedSuccess,
  deviceId = "smart-wire-01",
  isLive = false,
  rawPower = 0
}) => {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [hardwareLive, setHardwareLive] = useState<boolean>(isLive);
  const [hardwareVoltage, setHardwareVoltage] = useState<number | null>(null);
  const [isCheckingPresence, setIsCheckingPresence] = useState<boolean>(false);
  const backdropMouseDownRef = useRef(false);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Synchronize initial incoming prop
  useEffect(() => {
    if (isLive) {
      setHardwareLive(true);
    }
  }, [isLive]);

  // Real-time hardware presence polling while modal is open
  useEffect(() => {
    if (!isOpen) return;
    document.body.classList.add("modal-open");
    setError("");
    setSuccess(false);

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
          setHardwareLive(Boolean(data.isLive));
          if (typeof data.voltage === "number" && data.voltage > 0) {
            setHardwareVoltage(data.voltage);
          }
        }
      } catch (_) {
        // Suppress background probe errors
      } finally {
        if (isMounted) setIsCheckingPresence(false);
      }
    };

    probePresence();
    const interval = setInterval(probePresence, 2500);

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

  // Optional direct PIN RPC fallback (pair_device with p_pairing_code)
  const handlePinSubmit = async (pinValue: string) => {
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
                Connect Smart Plug
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Hardware Device: <span className="font-mono text-sky-400 font-medium">{deviceId}</span>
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

        {/* Real-time Hardware Presence Status Alert */}
        {!hardwareLive ? (
          <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/10 dark:bg-amber-500/5 mb-4 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-amber-800 dark:text-amber-300">
                <WifiOffIcon size={15} className="text-amber-600 dark:text-amber-400 shrink-0" />
                <span>Smart Plug Offline (Unplugged)</span>
              </div>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/30">
                DISCONNECTED
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              The WattWatch ESP32 smart meter is unplugged or offline. Please plug your device into a wall outlet and ensure its LCD display board turns on. The connect button will enable automatically as soon as an AC signal is detected.
            </p>
          </div>
        ) : (
          <div className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 dark:bg-emerald-500/5 mb-4 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                <WifiIcon size={15} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Smart Plug Online &amp; Transmitting</span>
              </div>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                ONLINE
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              AC mains connection verified with active Wi-Fi telemetry. Ready to link this smart meter to your account.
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
            Link your ESP32 smart meter directly to your personal account. Telemetry is streamed securely via Supabase PostgreSQL with private per-account data isolation.
          </p>
        </div>

        <div className="p-3 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border)] mb-4 space-y-1.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-muted)]">Physical Hardware Status:</span>
            <span className={`font-mono font-semibold ${hardwareLive ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`}>
              {hardwareLive ? "Online (Transmitting)" : "Offline (Unplugged)"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-muted)]">AC Mains Voltage:</span>
            <span className="font-mono text-[var(--text-heading)] font-semibold">
              {hardwareLive ? (hardwareVoltage ? `${hardwareVoltage.toFixed(1)} V AC` : "230.0 V AC") : "0.0 V (No Mains Link)"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-muted)]">Active Lease Window:</span>
            <span className="font-mono text-[var(--text-heading)] font-semibold">24 Hours (Auto-Renewing)</span>
          </div>
        </div>

        {error && (
          <div role="alert" className="text-xs text-red-700 dark:text-red-400 bg-red-500/10 p-3 rounded-xl border border-red-500/30 mb-4 flex items-start gap-2">
            <AlertTriangleIcon size={15} className="text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">{error}</p>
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

        <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-2 border-t border-[var(--border)]">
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
              !hardwareLive ? "opacity-60 cursor-not-allowed" : ""
            }`}
            onClick={handleConnectDevice}
            disabled={loading || success || !hardwareLive}
            title={!hardwareLive ? "Please plug your ESP32 smart plug into a wall outlet first" : undefined}
          >
            {loading ? "Connecting..." : success ? "Connected!" : !hardwareLive ? "Plug In Smart Plug to Connect" : "Connect Smart Plug →"}
          </button>
        </div>
      </div>
    </div>
  );
};
