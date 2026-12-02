"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import type { User } from "@supabase/supabase-js";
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
import { useDialogFocusTrap } from "@/hooks/useDialogFocusTrap";
import type { AlertPreferences } from "@/lib/alertRules";
import {
  XIcon,
  UserIcon,
  EyeIcon,
  EyeOffIcon,
  AlertCircleIcon,
  CheckIcon,
  ChevronLeftIcon,
  DownloadIcon,
  RotateCwIcon,
  ShieldCheckIcon,
  AlertTriangleIcon,
  TrashIcon,
  BellIcon
} from "@/components/ui/icons";

interface AccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  onAuthChange: (user: User | null) => void;
  showInstallApp?: boolean;
  onInstallApp?: () => void;
  householdName?: string;
  onSaveHouseholdName?: (name: string) => void;
  onReplayTour?: () => void;
  onOpenChangePassword?: () => void;
  onResetUserData?: () => Promise<void> | void;
  onAccountDeleted?: () => void;
  isDemoUser?: boolean;
  alertPrefs?: AlertPreferences;
  onAlertPrefsChange?: (next: AlertPreferences) => void;
  isPaired?: boolean;
  onBeforeSignOut?: () => void;
}

export const AccountModal: React.FC<AccountModalProps> = React.memo(({
  isOpen,
  onClose,
  user,
  onAuthChange,
  showInstallApp = false,
  onInstallApp,
  householdName = "",
  onSaveHouseholdName,
  onReplayTour,
  onOpenChangePassword,
  onResetUserData,
  onAccountDeleted,
  isDemoUser = false,
  alertPrefs,
  onAlertPrefsChange,
  isPaired = false,
  onBeforeSignOut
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
  const [householdDraft, setHouseholdDraft] = useState(householdName);
  const [confirmResetData, setConfirmResetData] = useState(false);
  const [resettingData, setResettingData] = useState(false);
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState("");
  const [signOutUnpairFailed, setSignOutUnpairFailed] = useState(false);
  const [alertSavedHint, setAlertSavedHint] = useState("");
  const backdropMouseDownRef = React.useRef(false);
  const onCloseRef = React.useRef(onClose);
  const dialogRef = useRef<HTMLDivElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  useDialogFocusTrap(isOpen, dialogRef);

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
    setHouseholdDraft(householdName);
  }, [householdName]);

  useEffect(() => {
    if (!isOpen) return;
    setHouseholdDraft(householdName);
    setConfirmResetData(false);
    setShowDeleteAccount(false);
    setDeleteConfirmText("");
    setDeletePassword("");
    setShowDeletePassword(false);
    setDeleteAccountError("");
    setSignOutUnpairFailed(false);
    setError("");
    document.body.classList.add("modal-open");
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.classList.remove("modal-open");
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, householdName]);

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

  const handleSignOut = async (forceLocalSignOut = false) => {
    const signingOutUserId = user?.id ?? null;
    setLoading(true);
    setError("");
    setSignOutUnpairFailed(false);
    onBeforeSignOut?.();

    // 1. Unpair the device BEFORE revoking the Supabase session or clearing auth persistence,
    // otherwise DELETE /api/device/pair receives an invalidated/missing bearer token.
    let unpairConfirmed = !isPaired || !signingOutUserId || signingOutUserId === "demo-user-1";

    try {
      if (signingOutUserId && signingOutUserId !== "demo-user-1") {
        const supabase = createBrowserSupabaseClient();
        let {
          data: { session }
        } = await supabase.auth.getSession();

        const isExpiringSoon =
          typeof session?.expires_at === "number" &&
          session.expires_at * 1000 < Date.now() + 60_000;

        if (!session?.access_token || isExpiringSoon) {
          const refreshed = await supabase.auth.refreshSession().catch(() => null);
          if (refreshed?.data?.session?.access_token) {
            session = refreshed.data.session;
          }
        }

        if (session?.access_token) {
          let res = await fetch("/api/device/pair?deviceId=smart-wire-01", {
            method: "DELETE",
            cache: "no-store",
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
                cache: "no-store",
                headers: {
                  Authorization: `Bearer ${nextToken}`
                }
              }).catch(() => null);
            }
          }

          if (res && res.ok) {
            unpairConfirmed = true;
          } else {
            try {
              const { error: rpcErr } = await supabase.rpc("unpair_device", {
                p_device_id: "smart-wire-01"
              });
              if (!rpcErr) unpairConfirmed = true;
            } catch (_) {}
          }
        }

        // Double-check DB lease state directly while the JWT is still valid so the device won't stay LIVE Synced
        if (!unpairConfirmed || isPaired) {
          try {
            const { data: ownerRow, error: ownerErr } = await supabase
              .from("device_owners")
              .select("paired, active_until")
              .eq("device_id", "smart-wire-01")
              .eq("user_id", signingOutUserId)
              .maybeSingle();

            if (!ownerErr) {
              const stillActive =
                ownerRow?.paired === true &&
                (!ownerRow.active_until || Date.parse(ownerRow.active_until) > Date.now());
              if (!stillActive) {
                unpairConfirmed = true;
              } else {
                const { error: retryRpcErr } = await supabase.rpc("unpair_device", {
                  p_device_id: "smart-wire-01"
                });
                if (!retryRpcErr) unpairConfirmed = true;
              }
            }
          } catch (_) {}
        }

        if (!unpairConfirmed && !forceLocalSignOut) {
          setSignOutUnpairFailed(true);
          setError(
            "Could not disconnect your smart plug from the cloud yet. Keep this session active and tap Retry Sign Out so the plug stops showing LIVE Synced."
          );
          setLoading(false);
          return;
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
      if (!unpairConfirmed && !forceLocalSignOut) {
        setSignOutUnpairFailed(true);
        setError(
          "Network error while disconnecting your smart plug. Tap Retry Sign Out to release the hardware lease cleanly."
        );
        setLoading(false);
        return;
      }
    }

    disablePairedAuthPersistence();
    setLoading(false);
    onClose();
    onAuthChange(null);
  };

  const handleSaveHouseholdSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveHouseholdName) return;
    const cleaned = householdDraft.trim().replace(/\s+/g, " ").slice(0, 48);
    setHouseholdDraft(cleaned);
    onSaveHouseholdName(cleaned);
  };

  const handleConfirmResetData = async () => {
    if (!onResetUserData || resettingData) return;
    setResettingData(true);
    try {
      await onResetUserData();
      setConfirmResetData(false);
    } finally {
      setResettingData(false);
    }
  };

  const handleDeleteAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || isDemoUser || deletingAccount) return;
    if (deleteConfirmText.trim() !== "DELETE") {
      setDeleteAccountError('Please type "DELETE" to confirm account deletion.');
      return;
    }
    if (!deletePassword) {
      setDeleteAccountError("Please enter your current password.");
      return;
    }

    setDeletingAccount(true);
    setDeleteAccountError("");
    try {
      const supabase = createBrowserSupabaseClient();
      let {
        data: { session }
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        const refreshed = await supabase.auth.refreshSession().catch(() => null);
        session = refreshed?.data?.session ?? null;
      }

      if (!session?.access_token) {
        setDeleteAccountError("Session expired. Please sign in again before deleting your account.");
        return;
      }

      const res = await fetch("/api/account", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`
        },
        body: JSON.stringify({
          confirmText: deleteConfirmText.trim(),
          currentPassword: deletePassword
        })
      });

      const payload = (await res.json().catch(() => ({}))) as { error?: string; ok?: boolean };
      if (!res.ok) {
        setDeleteAccountError(payload.error || "Unable to delete account right now.");
        return;
      }

      onClose();
      if (onAccountDeleted) {
        await onAccountDeleted();
      } else {
        disablePairedAuthPersistence();
        onAuthChange(null);
      }
    } catch {
      setDeleteAccountError("Network error while deleting account. Please try again.");
    } finally {
      setDeletingAccount(false);
    }
  };

  const trimmedDraft = householdDraft.trim().replace(/\s+/g, " ");
  const trimmedSaved = householdName.trim().replace(/\s+/g, " ");
  const isHouseholdUnchanged = trimmedDraft === trimmedSaved;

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
        aria-labelledby="account-modal-title"
      >
        <div className="ww-modal-header flex items-center justify-between px-4 py-3.5 sm:px-5 sm:py-4 border-b border-[var(--border)] bg-[var(--bg-subtle)]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold text-sm shadow-sm shrink-0">
              <UserIcon size={18} />
            </div>
            <div className="min-w-0">
              <h2 id="account-modal-title" className="text-base font-bold tracking-tight text-[var(--text-heading)]">
                {user ? "Your WattWatch Profile" : isForgot ? "Reset Your Password" : isRegister ? "Create Free Account" : "Sign In to Your Dashboard"}
              </h2>
              <p className="ww-modal-subtitle text-xs text-[var(--text-muted)] font-medium">
                {user ? "Access your saved appliances on any device" : isForgot ? "Receive a secure recovery link via email" : "Access your saved appliances on any device"}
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

        {user ? (
          <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
            <div className="ww-modal-body p-4 sm:p-5 space-y-4">
              <div className="p-4 rounded-2xl bg-[var(--surface-sunken)] border border-[var(--border)] shadow-inner space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono uppercase tracking-wider text-[var(--text-muted)] font-bold">
                    {trimmedSaved ? "Household Account" : "Signed in as"}
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25 shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    <span>{isDemoUser ? "Demo Mode" : "Cloud Active"}</span>
                  </span>
                </div>
                {trimmedSaved ? (
                  <>
                    <span className="text-base font-bold text-[var(--text-heading)] block truncate">
                      {trimmedSaved}
                    </span>
                    <span className="text-xs font-mono text-[var(--text-muted)] block truncate">
                      {user.email}
                    </span>
                  </>
                ) : (
                  <span className="text-base font-mono font-bold text-[var(--text-heading)] block truncate">
                    {user.email}
                  </span>
                )}
              </div>

              {onSaveHouseholdName && (
                <form onSubmit={handleSaveHouseholdSubmit} className="space-y-1.5">
                  <label
                    htmlFor="profile-household-name-input"
                    className="block text-xs font-semibold text-[var(--text-heading)]"
                  >
                    Household / Display Name
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="profile-household-name-input"
                      type="text"
                      maxLength={48}
                      value={householdDraft}
                      onChange={(e) => setHouseholdDraft(e.target.value)}
                      placeholder="e.g. Cano Residence"
                      className="form-input text-sm flex-1 min-w-0 min-h-[42px]"
                    />
                    <button
                      type="submit"
                      disabled={isHouseholdUnchanged}
                      className="btn-vercel-secondary ww-touch-btn px-3.5 min-h-[42px] text-xs font-bold shrink-0 disabled:opacity-45"
                    >
                      Save
                    </button>
                  </div>
                  <p className="text-[11.5px] text-[var(--text-muted)]">
                    Shown in your header and Printable Bill Report.
                  </p>
                </form>
              )}

              {(onOpenChangePassword || onReplayTour) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {onOpenChangePassword && (
                    <button
                      type="button"
                      onClick={() => {
                        if (isDemoUser) return;
                        onClose();
                        onOpenChangePassword();
                      }}
                      disabled={isDemoUser}
                      title={isDemoUser ? "Sign in with an email account to change password" : "Change your account password"}
                      className="btn-vercel-secondary ww-touch-btn min-h-[42px] px-3 py-2 text-xs font-semibold inline-flex items-center justify-center gap-1.5 rounded-xl disabled:opacity-50"
                    >
                      <ShieldCheckIcon size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="truncate">Change Password</span>
                    </button>
                  )}
                  {onReplayTour && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onReplayTour();
                      }}
                      className="btn-vercel-secondary ww-touch-btn min-h-[42px] px-3 py-2 text-xs font-semibold inline-flex items-center justify-center gap-1.5 rounded-xl"
                    >
                      <RotateCwIcon size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="truncate">Replay Setup Guide</span>
                    </button>
                  )}
                </div>
              )}

              {alertPrefs && onAlertPrefsChange && (
                <details
                  id="profile-alerts-panel"
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface-sunken)] p-3 text-xs"
                >
                  <summary className="cursor-pointer select-none font-bold text-[var(--text-heading)] flex items-center justify-between gap-2 min-h-[32px]">
                    <span className="inline-flex items-center gap-2">
                      <BellIcon size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>Alerts &amp; Notifications</span>
                    </span>
                    <span className="text-[11px] font-medium text-[var(--text-muted)]" role="status">
                      {alertSavedHint || `${alertPrefs.highLoadWatts > 0 ? `${alertPrefs.highLoadWatts}W` : "Off"}`}
                    </span>
                  </summary>
                  <div className="mt-3 pt-3 border-t border-[var(--border)] space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label
                          htmlFor="alert-high-load-select"
                          className="block text-[11px] font-semibold text-[var(--text-heading)] mb-1"
                        >
                          High-Load Warning
                        </label>
                        <select
                          id="alert-high-load-select"
                          value={String(alertPrefs.highLoadWatts)}
                          onChange={(e) => {
                            const nextWatts = Number(e.target.value) || 0;
                            onAlertPrefsChange({ ...alertPrefs, highLoadWatts: nextWatts });
                            setAlertSavedHint("Saved");
                          }}
                          className="form-input text-xs min-h-[40px] w-full"
                        >
                          <option value="0">Off</option>
                          <option value="1200">1,200 W</option>
                          <option value="1500">1,500 W (Default)</option>
                          <option value="1800">1,800 W</option>
                          <option value="2000">2,000 W</option>
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor="alert-left-on-select"
                          className="block text-[11px] font-semibold text-[var(--text-heading)] mb-1"
                        >
                          Left-On Reminder
                        </label>
                        <select
                          id="alert-left-on-select"
                          value={String(alertPrefs.leftOnReminderHours)}
                          onChange={(e) => {
                            const nextHours = Number(e.target.value) || 0;
                            onAlertPrefsChange({ ...alertPrefs, leftOnReminderHours: nextHours });
                            setAlertSavedHint("Saved");
                          }}
                          className="form-input text-xs min-h-[40px] w-full"
                        >
                          <option value="0">Off</option>
                          <option value="4">4 hours</option>
                          <option value="6">6 hours (Default)</option>
                          <option value="8">8 hours</option>
                          <option value="12">12 hours</option>
                        </select>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label
                        htmlFor="alert-budget-toggle"
                        className="flex items-center justify-between gap-3 py-1 cursor-pointer select-none min-h-[36px]"
                      >
                        <span>
                          <strong className="block text-[var(--text-heading)]">Monthly Budget Warnings</strong>
                          <span className="text-[11px] text-[var(--text-muted)]">
                            Alert when projected spend reaches 80% or 100% of your budget
                          </span>
                        </span>
                        <input
                          id="alert-budget-toggle"
                          type="checkbox"
                          checked={alertPrefs.budgetWarningEnabled}
                          onChange={(e) => {
                            onAlertPrefsChange({
                              ...alertPrefs,
                              budgetWarningEnabled: e.target.checked
                            });
                            setAlertSavedHint("Saved");
                          }}
                          className="w-4 h-4 accent-emerald-600 shrink-0"
                        />
                      </label>

                      <label
                        htmlFor="alert-browser-notify-toggle"
                        className="flex items-center justify-between gap-3 py-1 cursor-pointer select-none min-h-[36px]"
                      >
                        <span>
                          <strong className="block text-[var(--text-heading)]">Browser Notifications</strong>
                          <span className="text-[11px] text-[var(--text-muted)]">
                            Show desktop or phone alerts while the app tab stays open
                          </span>
                        </span>
                        <input
                          id="alert-browser-notify-toggle"
                          type="checkbox"
                          checked={alertPrefs.browserNotifyEnabled}
                          onChange={(e) => {
                            const nextChecked = e.target.checked;
                            if (
                              nextChecked &&
                              typeof Notification !== "undefined" &&
                              Notification.permission === "default"
                            ) {
                              void Notification.requestPermission().catch(() => {});
                            }
                            onAlertPrefsChange({
                              ...alertPrefs,
                              browserNotifyEnabled: nextChecked
                            });
                            setAlertSavedHint(
                              nextChecked &&
                                typeof Notification !== "undefined" &&
                                Notification.permission === "denied"
                                ? "Blocked in browser"
                                : "Saved"
                            );
                          }}
                          className="w-4 h-4 accent-emerald-600 shrink-0"
                        />
                      </label>
                    </div>
                  </div>
                </details>
              )}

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
                      className="w-10 h-10 rounded-xl shadow-sm border border-emerald-500/30 shrink-0 object-cover bg-[var(--surface)]"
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

              {(onResetUserData || !isDemoUser) && (
                <details className="rounded-xl border border-rose-500/25 bg-rose-500/[0.04] p-3 text-xs">
                  <summary className="cursor-pointer select-none font-bold text-rose-700 dark:text-rose-300 flex items-center gap-2 min-h-[32px]">
                    <AlertTriangleIcon size={14} className="shrink-0" />
                    <span>Reset Data &amp; Delete Account</span>
                  </summary>
                  <div className="mt-3 pt-3 border-t border-rose-500/20 space-y-3">
                    {onResetUserData && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="min-w-0">
                            <strong className="text-[var(--text-heading)] block">Reset Saved Data</strong>
                            <span className="text-[11px] text-[var(--text-muted)]">
                              Clears appliances, usage logs, and empty plug check while keeping your account.
                            </span>
                          </div>
                          {confirmResetData ? (
                            <div className="inline-flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => void handleConfirmResetData()}
                                disabled={resettingData}
                                className="btn-danger ww-touch-btn px-3 py-1.5 min-h-[36px] text-xs font-bold rounded-lg"
                              >
                                {resettingData ? "Resetting..." : "Confirm Reset"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmResetData(false)}
                                disabled={resettingData}
                                className="btn-vercel-ghost ww-touch-btn px-2.5 py-1.5 min-h-[36px] text-xs rounded-lg"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmResetData(true)}
                              className="ww-danger-btn ww-touch-btn inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg shrink-0"
                            >
                              <TrashIcon size={13} />
                              <span>Reset Saved Data</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="pt-2.5 border-t border-rose-500/20 space-y-2">
                      {!showDeleteAccount ? (
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="min-w-0">
                            <strong className="text-[var(--text-heading)] block">Delete Account</strong>
                            <span className="text-[11px] text-[var(--text-muted)]">
                              {isDemoUser
                                ? "Account deletion is disabled in Demo Mode."
                                : "Permanently deletes your login and all saved data."}
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={isDemoUser}
                            onClick={() => {
                              setShowDeleteAccount(true);
                              setDeleteAccountError("");
                            }}
                            className="btn-danger ww-touch-btn px-3 py-1.5 min-h-[36px] text-xs font-bold rounded-lg shrink-0 disabled:opacity-45"
                          >
                            Delete Account
                          </button>
                        </div>
                      ) : (
                        <form onSubmit={handleDeleteAccountSubmit} className="space-y-2.5">
                          <p className="text-[11.5px] text-rose-700 dark:text-rose-300 font-semibold leading-relaxed">
                            This permanently deletes your account and all cloud data. Type <strong>DELETE</strong> and enter your current password to confirm.
                          </p>
                          <div>
                            <label htmlFor="delete-account-confirm-input" className="block text-[11px] font-semibold text-[var(--text-heading)] mb-1">
                              Type DELETE
                            </label>
                            <input
                              id="delete-account-confirm-input"
                              type="text"
                              autoComplete="off"
                              placeholder="DELETE"
                              value={deleteConfirmText}
                              onChange={(e) => {
                                setDeleteConfirmText(e.target.value);
                                setDeleteAccountError("");
                              }}
                              className="form-input text-xs w-full min-h-[38px]"
                            />
                          </div>
                          <div>
                            <label htmlFor="delete-account-password-input" className="block text-[11px] font-semibold text-[var(--text-heading)] mb-1">
                              Current Password
                            </label>
                            <div className="password-input-wrap">
                              <input
                                id="delete-account-password-input"
                                type={showDeletePassword ? "text" : "password"}
                                autoComplete="current-password"
                                placeholder="Enter current password"
                                value={deletePassword}
                                onChange={(e) => {
                                  setDeletePassword(e.target.value);
                                  setDeleteAccountError("");
                                }}
                                className="form-input text-xs w-full min-h-[38px]"
                              />
                              <button
                                type="button"
                                onClick={() => setShowDeletePassword((prev) => !prev)}
                                className="password-toggle-btn"
                                aria-label={showDeletePassword ? "Hide password" : "Show password"}
                              >
                                {showDeletePassword ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
                              </button>
                            </div>
                          </div>
                          {deleteAccountError && (
                            <p role="alert" className="text-[11.5px] font-semibold text-rose-600 dark:text-rose-300">
                              {deleteAccountError}
                            </p>
                          )}
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setShowDeleteAccount(false);
                                setDeleteConfirmText("");
                                setDeletePassword("");
                                setDeleteAccountError("");
                              }}
                              disabled={deletingAccount}
                              className="btn-vercel-ghost ww-touch-btn px-3 py-1.5 min-h-[36px] text-xs rounded-lg"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              disabled={deletingAccount}
                              className="btn-danger ww-touch-btn px-3 py-1.5 min-h-[36px] text-xs font-bold rounded-lg"
                            >
                              {deletingAccount ? "Deleting..." : "Permanently Delete"}
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  </div>
                </details>
              )}

              {error && (
                <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300 space-y-2" role="alert">
                  <div className="flex items-start gap-2">
                    <AlertCircleIcon size={15} className="shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{error}</span>
                  </div>
                  {signOutUnpairFailed && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => void handleSignOut(true)}
                        disabled={loading}
                        className="text-xs font-semibold underline hover:no-underline"
                      >
                        Sign Out Locally Anyway
                      </button>
                    </div>
                  )}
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
                onClick={() => void handleSignOut(false)}
                disabled={loading}
              >
                {loading ? "Signing out..." : signOutUnpairFailed ? "Retry Sign Out" : "Sign Out"}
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
                    className="text-xs text-emerald-700 dark:text-emerald-400 hover:underline font-medium bg-transparent border-none px-2 py-2.5 min-h-[44px] cursor-pointer inline-flex items-center"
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
});
AccountModal.displayName = "AccountModal";
