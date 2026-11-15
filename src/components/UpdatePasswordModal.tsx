"use client";

import React, { useState, useMemo, useEffect, useRef } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import { mapAuthError, evaluatePasswordStrength } from "@/lib/authHelpers";
import {
  XIcon,
  EyeIcon,
  EyeOffIcon,
  AlertCircleIcon,
  CheckIcon,
  ShieldCheckIcon
} from "@/components/ui/icons";

interface UpdatePasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const UpdatePasswordModal: React.FC<UpdatePasswordModalProps> = ({
  isOpen,
  onClose,
  onSuccess
}) => {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [isCapsLockOn, setIsCapsLockOn] = useState(false);
  const backdropMouseDownRef = useRef(false);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    document.body.classList.add("modal-open");
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.classList.remove("modal-open");
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const pwStrength = useMemo(() => evaluatePasswordStrength(password), [password]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      setError("Please enter a new password.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match. Please recheck your new password.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const supabase = createBrowserSupabaseClient();
      const { error: updateErr } = await supabase.auth.updateUser({
        password
      });

      if (updateErr) throw updateErr;

      onSuccess();
      onClose();
    } catch (err: unknown) {
      setError(mapAuthError(err));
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
        aria-labelledby="update-password-title"
      >
        <div className="flex items-center justify-between pb-4 border-b border-[var(--border)] mb-5">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold text-sm shadow-sm">
              <ShieldCheckIcon size={18} />
            </div>
            <div>
              <h2 id="update-password-title" className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
                Choose a New Password
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                Create a secure password for your WattWatch account
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="touch-target inline-flex items-center justify-center p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors"
            aria-label="Close dialog"
          >
            <XIcon size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="form-group" style={{ marginBottom: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <label htmlFor="update-password-input" className="form-label" style={{ marginBottom: 0 }}>
                New Password
              </label>
              <span style={{ fontSize: 12, fontFamily: "var(--font-mono)", color: "var(--text-muted)" }}>
                Min. 6 characters
              </span>
            </div>
            <div className="password-input-wrap">
              <input
                id="update-password-input"
                type={showPassword ? "text" : "password"}
                required
                minLength={6}
                autoComplete="new-password"
                className="form-input"
                placeholder="Enter new password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => setIsCapsLockOn(e.getModifierState("CapsLock"))}
                onKeyUp={(e) => setIsCapsLockOn(e.getModifierState("CapsLock"))}
                autoFocus
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="password-toggle-btn"
                aria-label={showPassword ? "Hide password" : "Show password"}
                title={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
              </button>
            </div>

            {isCapsLockOn && (
              <div className="flex items-center gap-1.5 text-xs font-mono text-amber-600 dark:text-amber-400 mt-1.5 font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                <span>Caps Lock is ON</span>
              </div>
            )}

            {password.length > 0 && (
              <div className="mt-2 space-y-1.5 animate-fade-in">
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-1.5 rounded-full bg-[var(--border)] overflow-hidden flex gap-1">
                    <div className={`h-full flex-1 rounded-full transition-all ${
                      pwStrength.score >= 1 ? (pwStrength.score === 1 ? "bg-amber-500" : "bg-emerald-500") : "bg-transparent"
                    }`} />
                    <div className={`h-full flex-1 rounded-full transition-all ${
                      pwStrength.score >= 2 ? "bg-emerald-500" : "bg-transparent"
                    }`} />
                    <div className={`h-full flex-1 rounded-full transition-all ${
                      pwStrength.score >= 3 ? "bg-emerald-500" : "bg-transparent"
                    }`} />
                  </div>
                  <span className={`text-xs font-mono font-bold uppercase tracking-wider ${
                    pwStrength.score === 1
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-emerald-600 dark:text-emerald-400"
                  }`}>
                    {pwStrength.label}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <label htmlFor="update-confirm-password-input" className="form-label" style={{ marginBottom: 0 }}>
                Confirm New Password
              </label>
              {confirmPassword && password && (
                <span
                  style={{
                    fontSize: 12,
                    fontFamily: "var(--font-mono)",
                    fontWeight: 600,
                    color: password === confirmPassword ? "#059669" : "#dc2626"
                  }}
                >
                  {password === confirmPassword ? "Passwords match" : "Does not match"}
                </span>
              )}
            </div>
            <div className="password-input-wrap">
              <input
                id="update-confirm-password-input"
                type={showConfirmPassword ? "text" : "password"}
                required
                minLength={6}
                autoComplete="new-password"
                className="form-input"
                placeholder="Re-enter new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                onKeyDown={(e) => setIsCapsLockOn(e.getModifierState("CapsLock"))}
                onKeyUp={(e) => setIsCapsLockOn(e.getModifierState("CapsLock"))}
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                className="password-toggle-btn"
                aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                title={showConfirmPassword ? "Hide password" : "Show password"}
              >
                {showConfirmPassword ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
              </button>
            </div>
          </div>

          {error && (
            <div role="alert" className="auth-alert-error animate-fade-in" style={{ marginBottom: 0 }}>
              <AlertCircleIcon size={18} style={{ marginTop: 2, flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-3 pt-3 border-t border-[var(--border)]">
            <button
              type="button"
              className="btn-vercel-ghost w-full sm:w-auto"
              onClick={onClose}
              disabled={loading}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-vercel-primary w-full sm:w-auto h-11 px-6 font-bold"
              disabled={loading}
            >
              {loading ? "Updating..." : "Update Password →"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
