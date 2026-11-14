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
  plugLabel?: string;
  onPlugLabelChange?: (nextLabel: string) => void;
  isPaired?: boolean;
  isLive?: boolean;
  rawPower?: number;
  presenceState?: string;
  lastPacketAt?: number | null;
  baselineWatts?: number;
}

export const PairModal: React.FC<PairModalProps> = ({
  isOpen,
  onClose,
  onPairedSuccess,
  onUnpair,
  deviceId = "smart-wire-01",
  plugLabel = "Main Smart Plug",
  onPlugLabelChange,
  isPaired = false,
  isLive = false,
  rawPower = 0,
  presenceState = "UNKNOWN",
  lastPacketAt = null,
  baselineWatts = 0
}) => {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [unpairing, setUnpairing] = useState(false);
  const [success, setSuccess] = useState(false);
  const [hardwareLive, setHardwareLive] = useState<boolean>(isLive);
  const [isPairedByOtherUser, setIsPairedByOtherUser] = useState<boolean>(false);
  const [hardwareVoltage, setHardwareVoltage] = useState<number | null>(null);
  const [isCheckingPresence, setIsCheckingPresence] = useState<boolean>(true);
  const [pinCode, setPinCode] = useState<string>("");
  const [showPinEntry, setShowPinEntry] = useState<boolean>(false);
  const [labelDraft, setLabelDraft] = useState<string>(plugLabel);
  const [showDiagnostics, setShowDiagnostics] = useState<boolean>(false);
  const backdropMouseDownRef = useRef(false);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    setLabelDraft(plugLabel);
  }, [plugLabel, isOpen]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Promote hardwareLive immediately when live stream picks up; let authoritative probe determine offline transitions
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
    const interval = setInterval(probePresence, 3000);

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
      }, 180);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Pairing failed.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleUnpairClick = async () => {
    setUnpairing(true);
    setError("");
    // Optimistic unpairing: immediately update UI, notify parent, and close modal
    setIsPairedByOtherUser(false);
    onUnpair?.();
    onClose();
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
            className="touch-target p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-heading)] transition-colors flex items-center justify-center"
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

          {/* Collapsible System & Sync Health Diagnostics */}
          <div className="pt-2 border-t border-[var(--border)]">
            <button
              type="button"
              onClick={() => setShowDiagnostics((prev) => !prev)}
              className="w-full flex items-center justify-between text-[11px] font-mono font-bold text-sky-600 dark:text-sky-400 hover:underline"
              aria-expanded={showDiagnostics}
            >
              <span>Sync &amp; Sensor Health Diagnostics</span>
              <span>{showDiagnostics ? "Hide" : "Inspect"}</span>
            </button>

            {showDiagnostics && (
              <div className="mt-2 pt-2 border-t border-[var(--border)] grid grid-cols-2 gap-1.5 text-[11px] font-mono">
                <div className="text-[var(--text-muted)]">Presence State:</div>
                <div className="text-right font-semibold text-[var(--text-heading)]">{presenceState}</div>
                <div className="text-[var(--text-muted)]">Last Packet:</div>
                <div className="text-right font-semibold text-[var(--text-heading)]">
                  {lastPacketAt && lastPacketAt > 0
                    ? `${Math.max(0, Math.round((Date.now() - lastPacketAt) / 1000))}s ago`
                    : "None yet"}
                </div>
                <div className="text-[var(--text-muted)]">Raw Load / Baseline:</div>
                <div className="text-right font-semibold text-[var(--text-heading)]">
                  {rawPower.toFixed(1)} W / -{baselineWatts.toFixed(1)} W
                </div>
                <div className="text-[var(--text-muted)]">Transport:</div>
                <div className="text-right font-semibold text-emerald-600 dark:text-emerald-400">
                  Supabase Realtime + Poll
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Custom Room / Outlet Label */}
        {onPlugLabelChange && (
          <div className="p-3 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border)] mb-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="plug-room-label" className="text-xs font-mono font-bold text-[var(--text-heading)]">
                Smart Plug Location Name
              </label>
              <span className="text-[11px] font-mono text-[var(--text-muted)]">{deviceId}</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                id="plug-room-label"
                type="text"
                maxLength={32}
                value={labelDraft}
                onChange={(e) => setLabelDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    const clean = labelDraft.trim() || "Main Smart Plug";
                    onPlugLabelChange(clean);
                  }
                }}
                placeholder="e.g., Living Room Outlet"
                className="form-input text-xs py-1.5 px-2.5 flex-1 font-mono"
              />
              <button
                type="button"
                onClick={() => onPlugLabelChange(labelDraft.trim() || "Main Smart Plug")}
                className="btn-vercel-ghost text-xs font-mono font-bold px-3 py-1.5 min-h-[34px] border border-[var(--border)] rounded-lg"
              >
                Save Name
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {["Main Smart Plug", "Living Room", "Bedroom", "Kitchen", "Workstation"].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setLabelDraft(preset);
                    onPlugLabelChange(preset);
                  }}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-mono border transition-colors ${
                    labelDraft === preset
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40 font-bold"
                      : "bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)] hover:text-[var(--text-heading)]"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Optional 6-Digit PIN Verification Drawer (Fallback for Shared Lab Bench) */}
        {!isPaired && !isPairedByOtherUser && (
          <div className="mb-4">
            <button
              type="button"
              onClick={() => setShowPinEntry((v) => !v)}
              className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline py-2 min-h-[44px] inline-flex items-center"
            >
              {showPinEntry ? "Hide 6-digit code entry" : "Have a 6-digit pairing code? Enter manually"}
            </button>
            {showPinEntry && (
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="6-digit code"
                  aria-label="6-digit pairing code"
                  className="flex-1 min-h-[44px] px-3 py-2 text-base font-mono tracking-widest rounded-lg bg-[var(--surface-sunken)] border border-[var(--border)] text-[var(--text-heading)]"
                />
                <button
                  type="button"
                  onClick={() => handlePinSubmit(pinCode)}
                  disabled={loading || pinCode.length !== 6}
                  className="btn-vercel-secondary min-h-[44px] px-4 text-xs font-semibold"
                >
                  Verify PIN
                </button>
              </div>
            )}
          </div>
        )}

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

        <div className="flex flex-col-reverse sm:flex-row justify-between items-center gap-2.5 pt-2 border-t border-[var(--border)]">
          {isPaired ? (
            <>
              <button
                type="button"
                className="btn-danger w-full sm:w-auto min-h-[44px]"
                onClick={handleUnpairClick}
                disabled={unpairing || loading}
              >
                {unpairing ? "Unpairing..." : "Unpair Device"}
              </button>
              <button
                type="button"
                className="btn-vercel-ghost w-full sm:w-auto min-h-[44px] ml-auto"
                onClick={onClose}
              >
                Close
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn-vercel-ghost w-full sm:w-auto min-h-[44px]"
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="button"
                className={`btn-vercel-primary w-full sm:w-auto min-h-[44px] ${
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
