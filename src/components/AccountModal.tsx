"use client";

import React, { useState, useEffect } from "react";
import type { User } from "@supabase/supabase-js";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import { XIcon, UserIcon, EyeIcon, EyeOffIcon, AlertCircleIcon } from "@/components/ui/icons";

interface AccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  onAuthChange: (user: User | null) => void;
}

export const AccountModal: React.FC<AccountModalProps> = ({
  isOpen,
  onClose,
  user,
  onAuthChange
}) => {
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const backdropMouseDownRef = React.useRef(false);
  const onCloseRef = React.useRef(onClose);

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
    if (!email || !password) {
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
        const { data, error: upErr } = await supabase.auth.signUp({
          email: email.trim(),
          password
        });
        if (upErr) throw upErr;
        onAuthChange(data.user);
        onClose();
      } else {
        const { data, error: inErr } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password
        });
        if (inErr) throw inErr;
        onAuthChange(data.user);
        onClose();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Authentication failed.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    setLoading(true);
    try {
      const supabase = createBrowserSupabaseClient();
      // Revoke the physical hardware pairing lease for this specific user so the ESP32 display locks
      try {
        if (user) {
          await supabase
            .from("device_owners")
            .delete()
            .eq("device_id", "smart-wire-01")
            .eq("user_id", user.id);
        }
      } catch (_) {
        // Fallback if network or lease deletion fails
      }
      await supabase.auth.signOut();
      onAuthChange(null);
      onClose();
    } catch (_) {
      // Ignored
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
                {user ? "Your WattWatch Profile" : isRegister ? "Create Free Account" : "Sign In to Your Dashboard"}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                Sync appliance profiles across your devices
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
        ) : (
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

            <div className="form-group" style={{ marginBottom: 0 }}>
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
                  id="modal-password-input"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete={isRegister ? "new-password" : "current-password"}
                  minLength={6}
                  className="form-input"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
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
                onClick={() => {
                  setIsRegister(!isRegister);
                  setError("");
                  setConfirmPassword("");
                }}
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
