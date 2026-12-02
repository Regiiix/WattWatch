"use client";

import React, { useState, useMemo, useEffect, useRef } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import { mapAuthError, evaluatePasswordStrength } from "@/lib/authHelpers";
import { isTouchOrNarrowViewport } from "@/components/MobileModalViewportSync";
import { useDialogFocusTrap } from "@/hooks/useDialogFocusTrap";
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
  mode?: "recovery" | "change";
  userEmail?: string | null;
}

export const UpdatePasswordModal: React.FC<UpdatePasswordModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  mode = "recovery",
  userEmail = null
}) => {
  const isChangeMode = mode === "change";
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [isCapsLockOn, setIsCapsLockOn] = useState(false);
  const backdropMouseDownRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocusTrap(isOpen, dialogRef);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    setCurrentPassword("");
    setPassword("");
    setConfirmPassword("");
    setShowCurrentPassword(false);
    setShowPassword(false);
    setShowConfirmPassword(false);
    setError("");
    setLoading(false);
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
    if (isChangeMode && !currentPassword) {
      setError("Please enter your current password.");
      return;
    }
    if (!password) {
      setError("Please enter a new password.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (isChangeMode && password === currentPassword) {
      setError("New password must be different from your current password.");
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
      if (isChangeMode) {
        let emailToVerify = userEmail?.trim() || "";
        if (!emailToVerify) {
          const { data: userData } = await supabase.auth.getUser();
          emailToVerify = userData?.user?.email || "";
        }
        if (!emailToVerify) {
          setError("Please sign in again before changing your password.");
          setLoading(false);
          return;
        }
        const { error: verifyErr } = await supabase.auth.signInWithPassword({
          email: emailToVerify,
          password: currentPassword
        });
        if (verifyErr) {
          setError("Current password is incorrect.");
          setLoading(false);
          return;
        }
      }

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
        ref={dialogRef}
        tabIndex={-1}
        className="dialog-box modal-content ww-modal-shell max-w-md w-full"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="update-password-title"
      >
        <div className="ww-modal-header flex items-center justify-between px-4 py-3.5 sm:px-5 sm:py-4 border-b border-[var(--border)] bg-[var(--bg-subtle)]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold text-sm shadow-sm shrink-0">
              <ShieldCheckIcon size={18} />
            </div>
            <div className="min-w-0">
              <h2 id="update-password-title" className="text-base font-bold tracking-tight text-[var(--text-heading)]">
                {isChangeMode ? "Change Password" : "Choose a New Password"}
              </h2>
              <p className="ww-modal-subtitle text-xs text-[var(--text-muted)] font-medium">
                {isChangeMode
                  ? "Verify your current password, then choose a new one"
                  : "Create a secure password for your WattWatch account"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="touch-target inline-flex items-center justify-center p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-heading)] hover:bg-[var(--surface-hover)] transition-colors shrink-0"
            aria-label="Close dialog"
          >
            <XIcon size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="ww-modal-body p-4 sm:p-5 space-y-4">
          {isChangeMode && (
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label htmlFor="update-current-password-input" className="form-label" style={{ marginBottom: 8 }}>
                Current Password
              </label>
              <div className="password-input-wrap">
                <input
                  id="update-current-password-input"
                  type={showCurrentPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  className="form-input"
                  placeholder="Enter current password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  onKeyDown={(e) => setIsCapsLockOn(e.getModifierState("CapsLock"))}
                  onKeyUp={(e) => setIsCapsLockOn(e.getModifierState("CapsLock"))}
                  autoFocus={!isTouchOrNarrowViewport()}
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPassword((prev) => !prev)}
                  className="password-toggle-btn"
                  aria-label={showCurrentPassword ? "Hide current password" : "Show current password"}
                  title={showCurrentPassword ? "Hide current password" : "Show current password"}
                >
                  {showCurrentPassword ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
                </button>
              </div>
            </div>
          )}

          <div className="form-group" style={{ marginBottom: 0 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <label htmlFor="update-password-input" className="form-label" style={{ marginBottom: 0 }}>
                New Password
              </label>
              <span style={{ fontSize: 12, fontFamily: "var(--font-mono)", color: "var(--text-muted)" }}>
                Min. 8 characters
              </span>
            </div>
            <div className="password-input-wrap">
              <input
                id="update-password-input"
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                autoComplete="new-password"
                className="form-input"
                placeholder="Enter new password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => setIsCapsLockOn(e.getModifierState("CapsLock"))}
                onKeyUp={(e) => setIsCapsLockOn(e.getModifierState("CapsLock"))}
                autoFocus={!isChangeMode && !isTouchOrNarrowViewport()}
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
          </div>

          <div className="ww-modal-footer px-4 py-3 sm:px-5 sm:py-3.5 border-t border-[var(--border)] bg-[var(--bg-subtle)] grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2">
            <button
              type="button"
              className="btn-vercel-ghost w-full sm:w-auto min-w-0 overflow-hidden px-3 sm:px-4 min-h-[44px]"
              onClick={onClose}
              disabled={loading}
            >
              <span className="truncate">Cancel</span>
            </button>
            <button
              type="submit"
              className="btn-vercel-primary w-full sm:w-auto min-w-0 overflow-hidden min-h-[44px] px-3 sm:px-5 font-bold"
              disabled={loading}
            >
              <span className="truncate min-w-0">{loading ? "Updating..." : "Update Password"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
