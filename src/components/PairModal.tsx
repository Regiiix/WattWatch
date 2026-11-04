"use client";

import React, { useState, useEffect, useRef } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import { XIcon, ShieldCheckIcon, ZapIcon, CheckIcon } from "@/components/ui/icons";

interface PairModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPairedSuccess: () => void;
  deviceId?: string;
}

export const PairModal: React.FC<PairModalProps> = ({
  isOpen,
  onClose,
  onPairedSuccess,
  deviceId = "smart-wire-01"
}) => {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const backdropMouseDownRef = useRef(false);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    document.body.classList.add("modal-open");
    setError("");
    setSuccess(false);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.classList.remove("modal-open");
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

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
        throw new Error(data.error || "Device connection failed.");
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
            <div className="w-8 h-8 rounded-lg bg-sky-500/15 text-sky-400 border border-sky-500/30 flex items-center justify-center font-bold text-sm">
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

        <div className="p-3 rounded-xl bg-[var(--surface-sunken)] border border-[var(--border)] mb-4 space-y-1 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-muted)]">OLED Display Status:</span>
            <span className="font-mono text-emerald-600 dark:text-emerald-400 font-semibold">Continuous Live Readings</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[var(--text-muted)]">Active Lease Window:</span>
            <span className="font-mono text-[var(--text-heading)] font-semibold">24 Hours (Auto-Renewing)</span>
          </div>
        </div>

        {error && (
          <p role="alert" className="text-xs text-red-700 dark:text-red-400 bg-red-500/10 p-3 rounded-xl border border-red-500/30 mb-4">
            {error}
          </p>
        )}

        {success && (
          <p role="status" className="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 p-3 rounded-xl border border-emerald-500/30 mb-4 flex items-center gap-2">
            <CheckIcon size={15} />
            <span>Smart plug connected successfully! Syncing live readings...</span>
          </p>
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
            className="btn-vercel-primary w-full sm:w-auto"
            onClick={handleConnectDevice}
            disabled={loading || success}
          >
            {loading ? "Connecting..." : success ? "Connected!" : "Connect Smart Plug"}
          </button>
        </div>
      </div>
    </div>
  );
};
