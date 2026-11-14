"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import type { User } from "@supabase/supabase-js";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import {
  sanitizeEmail,
  mapAuthError,
  evaluatePasswordStrength,
  performEmailSignUp
} from "@/lib/authHelpers";
import { useToast } from "@/components/ui/Toast";
import type { AlertPreferences } from "@/lib/alertRules";
import { DEFAULT_ALERT_PREFS } from "@/lib/alertRules";
import {
  XIcon,
  UserIcon,
  EyeIcon,
  EyeOffIcon,
  AlertCircleIcon,
  CheckIcon,
  ChevronLeftIcon
} from "@/components/ui/icons";

interface AccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  onAuthChange: (user: User | null) => void;
  alertPrefs?: AlertPreferences;
  onAlertPrefsChange?: (next: AlertPreferences) => void;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  isOpen,
  onClose,
  user,
  onAuthChange,
  alertPrefs = DEFAULT_ALERT_PREFS,
  onAlertPrefsChange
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
    if (password.length < 6) {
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
    // 1. Optimistic UI: Dismiss modal and reset authentication immediately (0ms user wait)
    onClose();
    onAuthChange(null);

    // 2. Perform background unpair and Supabase session termination concurrently
    try {
      const supabase = createBrowserSupabaseClient();
      const {
        data: { session }
      } = await supabase.auth.getSession();

      const unpairPromise = session?.access_token
        ? fetch("/api/device/pair?deviceId=smart-wire-01", {
            method: "DELETE",
            headers: {
              Authorization: `Bearer ${session.access_token}`
            }
          }).catch(() => {})
        : Promise.resolve();

      const signOutPromise = supabase.auth.signOut().catch(() => {});

      await Promise.allSettled([unpairPromise, signOutPromise]);
    } catch (_) {}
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
        className="dialog-box modal-content"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-modal-title"
      >
        <div className="flex items-center justify-between pb-4 border-b border-[var(--border)] mb-5">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold text-sm shadow-sm">
              <UserIcon size={18} />
            </div>
            <div>
              <h2 id="account-modal-title" className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
                {user ? "Your WattWatch Profile" : isForgot ? "Reset Your Password" : isRegister ? "Create Free Account" : "Sign In to Your Dashboard"}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                {user ? "Sync appliance profiles across your devices" : isForgot ? "Receive a secure recovery link via email" : "Sync appliance profiles across your devices"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/60 transition-colors"
            aria-label="Close dialog"
          >
            <XIcon size={18} />
          </button>
        </div>

        {user ? (
          <div className="space-y-4">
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

            {/* Proactive Household Energy & Safety Alerts */}
            {onAlertPrefsChange && (
              <div className="p-3.5 rounded-2xl bg-[var(--surface-sunken)] border border-[var(--border)] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono font-bold uppercase tracking-wider text-[var(--text-heading)]">
                    Proactive Energy Alerts
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      if (typeof window === "undefined" || !("Notification" in window)) return;
                      if (Notification.permission === "default") {
                        const perm = await Notification.requestPermission();
                        onAlertPrefsChange({
                          ...alertPrefs,
                          browserNotifyEnabled: perm === "granted"
                        });
                      } else if (Notification.permission === "granted") {
                        onAlertPrefsChange({
                          ...alertPrefs,
                          browserNotifyEnabled: !alertPrefs.browserNotifyEnabled
                        });
                      }
                    }}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-bold border transition-colors ${
                      alertPrefs.browserNotifyEnabled
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40"
                        : "bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)] hover:text-[var(--text-heading)]"
                    }`}
                  >
                    {alertPrefs.browserNotifyEnabled ? "Browser Alerts: ON" : "Enable Browser Alerts"}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs font-mono">
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--text-muted)]">High-Load Limit (30s)</span>
                    <select
                      value={alertPrefs.highLoadWatts}
                      onChange={(e) =>
                        onAlertPrefsChange({ ...alertPrefs, highLoadWatts: Number(e.target.value) })
                      }
                      className="form-input text-xs py-1.5 px-2.5"
                    >
                      <option value={0}>Off</option>
                      <option value={1000}>1,000 W</option>
                      <option value={1500}>1,500 W (Default)</option>
                      <option value={2000}>2,000 W</option>
                    </select>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[var(--text-muted)]">Left-On Reminder</span>
                    <select
                      value={alertPrefs.leftOnReminderHours}
                      onChange={(e) =>
                        onAlertPrefsChange({
                          ...alertPrefs,
                          leftOnReminderHours: Number(e.target.value)
                        })
                      }
                      className="form-input text-xs py-1.5 px-2.5"
                    >
                      <option value={0}>Off</option>
                      <option value={2}>After 2 hours</option>
                      <option value={4}>After 4 hours</option>
                      <option value={6}>After 6 hours (Default)</option>
                      <option value={10}>After 10 hours</option>
                    </select>
                  </label>
                </div>

                <label className="flex items-center gap-2 text-xs font-mono text-[var(--text-heading)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={alertPrefs.budgetWarningEnabled}
                    onChange={(e) =>
                      onAlertPrefsChange({ ...alertPrefs, budgetWarningEnabled: e.target.checked })
                    }
                    className="rounded border-[var(--border)] text-emerald-500 focus:ring-emerald-500"
                  />
                  <span>Warn at 80% &amp; 100% of Monthly Budget</span>
                </label>
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2.5 pt-3 border-t border-[var(--border)]">
              <button
                type="button"
                className="btn-vercel-ghost w-full sm:w-auto"
                onClick={onClose}
              >
                Close
              </button>
              <button
                type="button"
                className="btn-danger w-full sm:w-auto"
                onClick={handleSignOut}
                disabled={loading}
              >
                {loading ? "Signing out..." : "Sign Out"}
              </button>
            </div>
          </div>
        ) : isForgot ? (
          /* Forgot Password Flow */
          <form onSubmit={handleResetPassword} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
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
                autoFocus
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

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-3 border-t border-[var(--border)]">
              <button
                type="button"
                className="auth-footer-switch text-center sm:text-left flex items-center gap-1"
                onClick={() => switchAuthMode("signin")}
              >
                <ChevronLeftIcon size={14} />
                <span>Back to Sign In</span>
              </button>

              {!resetSent && (
                <button
                  type="submit"
                  className="btn-vercel-primary w-full sm:w-auto h-11 px-6 font-bold"
                  disabled={loading}
                >
                  {loading ? "Sending link..." : "Send Reset Link"}
                </button>
              )}
            </div>
          </form>
        ) : (
          /* Sign In & Register Form */
          <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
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
                autoFocus
              />
            </div>

            <div className="form-group relative" style={{ marginBottom: 0 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <label htmlFor="modal-password-input" className="form-label" style={{ marginBottom: 0 }}>
                  Password
                </label>
                {isRegister && (
                  <span style={{ fontSize: 12.5, fontFamily: "var(--font-mono)", color: "var(--text-muted)" }}>
                    Min. 6 characters
                  </span>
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

              {!isRegister && (
                <div className="absolute top-0 right-0">
                  <button
                    type="button"
                    onClick={() => switchAuthMode("forgot")}
                    className="text-xs text-sky-600 dark:text-sky-400 hover:underline font-medium bg-transparent border-none p-0 cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
              )}

              {/* Caps Lock Detection */}
              {isCapsLockOn && (
                <div className="flex items-center gap-1.5 text-[11px] font-mono text-amber-600 dark:text-amber-400 mt-1.5 font-semibold">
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
                    <span className={`text-[10px] font-mono font-bold uppercase tracking-wider ${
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

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-3 border-t border-[var(--border)]">
              <button
                type="button"
                className="auth-footer-switch text-center sm:text-left"
                onClick={() => switchAuthMode(isRegister ? "signin" : "register")}
              >
                {isRegister ? "Already registered? Sign In" : "Need an account? Register free"}
              </button>

              <button
                type="submit"
                className="btn-vercel-primary w-full sm:w-auto h-11 px-6 font-bold"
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
