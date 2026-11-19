"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import type { User } from "@supabase/supabase-js";
import type { OfflineLogEntry } from "@/types";
import { OfflineLogsCard } from "@/components/OfflineLogsCard";
import { createBrowserSupabaseClient, disablePairedAuthPersistence } from "@/lib/supabase";
import {
  sanitizeEmail,
  mapAuthError,
  evaluatePasswordStrength,
  performEmailSignUp
} from "@/lib/authHelpers";
import { useToast } from "@/components/ui/Toast";
import { isTouchOrNarrowViewport } from "@/components/MobileModalViewportSync";
import { broadcastGlobalSignOut } from "@/lib/crossDeviceSync";
import {
  XIcon,
  UserIcon,
  EyeIcon,
  EyeOffIcon,
  AlertCircleIcon,
  CheckIcon,
  ChevronLeftIcon,
  DownloadIcon
} from "@/components/ui/icons";

interface AccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  onAuthChange: (user: User | null) => void;
  showInstallApp?: boolean;
  onInstallApp?: () => void;
  offlineLogs?: OfflineLogEntry[];
  onClearOfflineLogs?: () => void;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  isOpen,
  onClose,
  user,
  onAuthChange,
  showInstallApp = false,
  onInstallApp,
  offlineLogs = [],
  onClearOfflineLogs
}) => {
  const { success: toastSuccess, error: toastError } = useToast();
  const [authMode, setAuthMode] = useState<"signin" | "register" | "forgot">("signin");
  const isRegister = authMode === "register";
  const isForgot = authMode === "forgot";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [isCapsLockOn, setIsCapsLockOn] = useState(false);
  const backdropMouseDownRef = React.useRef(false);
  const onCloseRef = React.useRef(onClose);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  const pwStrength = useMemo(() => evaluatePasswordStrength(password), [password]);

  const switchAuthMode = (nextMode: "signin" | "register" | "forgot") => {
    setAuthMode(nextMode);
    setError("");
    setSuccessMessage("");
    setConfirmPassword("");
    setResetSent(false);
  };

  React.useEffect(() => {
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

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = sanitizeEmail(email);
    setSuccessMessage("");
    if (!cleanEmail || !password) {
      setError("Please fill in both email and password.");
      return;
    }
    if (isRegister && password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (!isRegister && password.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }
    if (isRegister) {
      if (!confirmPassword) {
        setError("Please recheck and confirm your password.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Passwords do not match. Please recheck your password.");
        return;
      }
    }
    setLoading(true);
    setError("");

    try {
      const supabase = createBrowserSupabaseClient();
      if (isRegister) {
        const result = await performEmailSignUp(supabase, cleanEmail, password);
        if (!result.ok) {
          setError(result.message);
          toastError(result.message, "Account Creation Failed");
          return;
        }
        // Proceed to Sign In without auto-entering the dashboard.
        setAuthMode("signin");
        setEmail(result.email);
        setPassword("");
        setConfirmPassword("");
        setSuccessMessage(result.message);
        toastSuccess(result.message, "Account Created");
        requestAnimationFrame(() => passwordInputRef.current?.focus());
      } else {
        const { data, error: inErr } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password
        });
        if (inErr) throw inErr;
        onAuthChange(data.user);
        onClose();
      }
    } catch (err: unknown) {
      setError(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = sanitizeEmail(email);
    if (!cleanEmail) {
      setError("Please enter your email address to receive a reset link.");
      return;
    }
    setLoading(true);
    setError("");

    try {
      const supabase = createBrowserSupabaseClient();
      const redirectTo = typeof window !== "undefined" ? `${window.location.origin}` : undefined;
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo
      });
      if (resetErr) throw resetErr;
      setResetSent(true);
    } catch (err: unknown) {
      setError(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    const signingOutUserId = user?.id ?? null;
    setLoading(true);
    setError("");

    // 1. Unpair the device BEFORE revoking the Supabase session or clearing auth persistence,
    // otherwise DELETE /api/device/pair receives an invalidated/missing bearer token.
    try {
      if (signingOutUserId && signingOutUserId !== "demo-user-1") {
        const supabase = createBrowserSupabaseClient();
        let {
          data: { session }
        } = await supabase.auth.getSession();

        if (!session?.access_token) {
          const refreshed = await supabase.auth.refreshSession().catch(() => null);
          session = refreshed?.data?.session ?? null;
        }

        if (session?.access_token) {
          let res = await fetch("/api/device/pair?deviceId=smart-wire-01", {
            method: "DELETE",
            headers: {
              Authorization: `Bearer ${session.access_token}`
            }
          }).catch(() => null);

          if (res?.status === 401) {
            const refreshed = await supabase.auth.refreshSession().catch(() => null);
            const nextToken = refreshed?.data?.session?.access_token;
            if (nextToken) {
              res = await fetch("/api/device/pair?deviceId=smart-wire-01", {
                method: "DELETE",
                headers: {
                  Authorization: `Bearer ${nextToken}`
                }
              }).catch(() => null);
            }
          }

          if (!res || !res.ok) {
            try {
              await supabase.rpc("unpair_device", { p_device_id: "smart-wire-01" });
            } catch (_) {}
          }
        }

        try {
          localStorage.setItem(`wattwatch-is-paired-${signingOutUserId}`, "false");
          localStorage.removeItem(`wattwatch-manual-lock-${signingOutUserId}`);
          localStorage.removeItem(`wattwatch-manual-lock-meta-${signingOutUserId}`);
        } catch (_) {}

        await broadcastGlobalSignOut(supabase, signingOutUserId).catch(() => {});
        await supabase.auth.signOut().catch(() => {});
      }
    } catch (_) {
      // Proceed with local session cleanup even if network unpair failed
    } finally {
      disablePairedAuthPersistence();
      setLoading(false);
      onClose();
      onAuthChange(null);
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
        className="dialog-box modal-content ww-modal-shell max-w-md w-full"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-modal-title"
      >
        <div className="ww-modal-header flex items-center justify-between px-4 py-3.5 sm:px-5 sm:py-4 border-b border-[var(--border)] bg-[var(--bg-subtle)]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold text-sm shadow-sm shrink-0">
              <UserIcon size={18} />
            </div>
            <div className="min-w-0">
              <h2 id="account-modal-title" className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
                {user ? "Your WattWatch Profile" : isForgot ? "Reset Your Password" : isRegister ? "Create Free Account" : "Sign In to Your Dashboard"}
              </h2>
              <p className="ww-modal-subtitle text-xs text-[var(--text-muted)] font-medium">
                {user ? "Sync appliance profiles across your devices" : isForgot ? "Receive a secure recovery link via email" : "Sync appliance profiles across your devices"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="touch-target inline-flex items-center justify-center p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors shrink-0"
            aria-label="Close dialog"
          >
            <XIcon size={18} />
          </button>
        </div>

        {user ? (
          <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
            <div className="ww-modal-body p-4 sm:p-5 space-y-4">
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 shadow-inner">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-mono uppercase tracking-wider text-slate-600 dark:text-slate-400 font-bold">Signed in as</span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Cloud Active</span>
                </span>
              </div>
              <span className="text-base font-mono font-bold text-slate-900 dark:text-white block truncate">
                {user.email}
              </span>
            </div>

            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed font-medium">
              Your calibrated appliances, electricity tariff rates, and monthly budget protection are saved securely to your private cloud profile.
            </p>

            <OfflineLogsCard
              logs={offlineLogs}
              onClearLogs={onClearOfflineLogs}
              variant="profile"
            />

            {showInstallApp && onInstallApp && (
              <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src="/icons/wattwatch-plug-192.png"
                    alt="WattWatch App Icon"
                    width={40}
                    height={40}
                    loading="eager"
                    decoding="sync"
                    className="w-10 h-10 rounded-xl shadow-sm border border-emerald-500/30 shrink-0 object-cover bg-slate-900"
                  />
                  <div className="min-w-0">
                    <span className="text-xs sm:text-sm font-bold text-[var(--text-heading)] block truncate">
                      Install WattWatch App
                    </span>
                    <span className="text-xs text-[var(--text-muted)] block truncate">
                      Quick home screen icon &amp; alerts
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onInstallApp();
                  }}
                  className="btn-vercel-primary ww-touch-btn px-3 py-2 min-h-[44px] sm:min-h-[36px] text-xs font-bold rounded-xl inline-flex items-center gap-1.5 shrink-0"
                >
                  <DownloadIcon size={14} />
                  <span>Install</span>
                </button>
              </div>
            )}

            </div>

            <div className="ww-modal-footer px-4 py-3 sm:px-5 sm:py-3.5 border-t border-[var(--border)] bg-[var(--bg-subtle)] grid grid-cols-2 sm:flex sm:justify-end gap-2">
              <button
                type="button"
                className="btn-vercel-ghost ww-touch-btn w-full sm:w-auto min-h-[44px]"
                onClick={onClose}
              >
                Close
              </button>
              <button
                type="button"
                className="btn-danger ww-touch-btn w-full sm:w-auto min-h-[44px]"
                onClick={handleSignOut}
                disabled={loading}
              >
                {loading ? "Signing out..." : "Sign Out"}
              </button>
            </div>
          </div>
        ) : isForgot ? (
          /* Forgot Password Flow */
          <form onSubmit={handleResetPassword} className="flex flex-col flex-1 min-h-0 overflow-hidden">
            <div className="ww-modal-body p-4 sm:p-5 space-y-4">
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label htmlFor="modal-email-input" className="form-label">
                Email Address
              </label>
              <input
                id="modal-email-input"
                type="email"
                required
                autoComplete="email"
                className="form-input"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoFocus={!isTouchOrNarrowViewport()}
                disabled={resetSent || loading}
              />
            </div>

            {resetSent ? (
              <div className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 dark:bg-emerald-500/5 space-y-2 animate-fade-in">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  <CheckIcon size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Reset link sent!</span>
                </div>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                  We sent a recovery email to <strong className="text-[var(--text-heading)] font-mono">{sanitizeEmail(email)}</strong>. Please check your inbox and spam folder for the link.
                </p>
              </div>
            ) : null}

            {error && (
              <div role="alert" className="auth-alert-error animate-fade-in" style={{ marginBottom: 0 }}>
                <AlertCircleIcon size={18} style={{ marginTop: 2, flexShrink: 0 }} />
                <span>{error}</span>
              </div>
            )}
            </div>

            <div className="ww-modal-footer px-4 py-3 sm:px-5 sm:py-3.5 border-t border-[var(--border)] bg-[var(--bg-subtle)] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
              <button
                type="button"
                className="auth-footer-switch text-center sm:text-left flex items-center justify-center sm:justify-start gap-1"
                onClick={() => switchAuthMode("signin")}
              >
                <ChevronLeftIcon size={14} />
                <span>Back to Sign In</span>
              </button>

              {!resetSent && (
                <button
                  type="submit"
                  className="btn-vercel-primary w-full sm:w-auto min-h-[44px] px-6 font-bold"
                  disabled={loading}
                >
                  {loading ? "Sending link..." : "Send Reset Link"}
                </button>
              )}
            </div>
          </form>
        ) : (
          /* Sign In & Register Form */
          <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
            <div className="ww-modal-body p-4 sm:p-5 space-y-4">
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label htmlFor="modal-email-input" className="form-label">
                Email Address
              </label>
              <input
                id="modal-email-input"
                type="email"
                required
                autoComplete="email"
                className="form-input"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoFocus={!isTouchOrNarrowViewport()}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4, minHeight: 24 }}>
                <label htmlFor="modal-password-input" className="form-label" style={{ marginBottom: 0 }}>
                  Password
                </label>
                {isRegister ? (
                  <span style={{ fontSize: 12.5, fontFamily: "var(--font-mono)", color: "var(--text-muted)" }}>
                    Min. 6 characters
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => switchAuthMode("forgot")}
                    className="text-xs text-sky-600 dark:text-sky-400 hover:underline font-medium bg-transparent border-none px-2 py-2.5 min-h-[44px] cursor-pointer inline-flex items-center"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="password-input-wrap">
                <input
                  ref={passwordInputRef}
                  id="modal-password-input"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete={isRegister ? "new-password" : "current-password"}
                  minLength={6}
                  className="form-input"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={(e) => setIsCapsLockOn(e.getModifierState("CapsLock"))}
                  onKeyUp={(e) => setIsCapsLockOn(e.getModifierState("CapsLock"))}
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

              {/* Caps Lock Detection */}
              {isCapsLockOn && (
                <div className="flex items-center gap-1.5 text-xs font-mono text-amber-600 dark:text-amber-400 mt-1.5 font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                  <span>Caps Lock is ON</span>
                </div>
              )}

              {/* Real-time Password Strength Meter (Registration Only) */}
              {isRegister && password.length > 0 && (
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

            {/* Recheck / Confirm Password field (shown during account creation) */}
            {isRegister && (
              <div className="form-group animate-fade-in" style={{ marginBottom: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <label htmlFor="modal-confirm-password-input" className="form-label" style={{ marginBottom: 0 }}>
                    Confirm Password
                  </label>
                  {confirmPassword && password && (
                    <span
                      style={{
                        fontSize: 12.5,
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
                    id="modal-confirm-password-input"
                    type={showConfirmPassword ? "text" : "password"}
                    required
                    autoComplete="new-password"
                    minLength={6}
                    className="form-input"
                    placeholder="Re-enter your password"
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
            )}

            {successMessage && !error && (
              <div role="status" className="auth-alert-success animate-fade-in" style={{ marginBottom: 0 }}>
                <CheckIcon size={18} style={{ marginTop: 2, flexShrink: 0 }} />
                <span>{successMessage}</span>
              </div>
            )}

            {error && (
              <div role="alert" className="auth-alert-error animate-fade-in" style={{ marginBottom: 0 }}>
                <AlertCircleIcon size={18} style={{ marginTop: 2, flexShrink: 0 }} />
                <span>{error}</span>
              </div>
            )}
            </div>

            <div className="ww-modal-footer px-4 py-3 sm:px-5 sm:py-3.5 border-t border-[var(--border)] bg-[var(--bg-subtle)] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
              <button
                type="button"
                className="auth-footer-switch text-center sm:text-left"
                onClick={() => switchAuthMode(isRegister ? "signin" : "register")}
              >
                {isRegister ? "Already registered? Sign In" : "Need an account? Register free"}
              </button>

              <button
                type="submit"
                className="btn-vercel-primary w-full sm:w-auto min-h-[44px] px-6 font-bold"
                disabled={loading}
              >
                {loading ? "Please wait..." : isRegister ? "Create Account" : "Sign In"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
