"use client";

import React, { useState, useMemo, useRef } from "react";
import type { User } from "@supabase/supabase-js";
import { getBrowserSupabaseClientAsync, loadSupabaseModule } from "@/lib/supabaseLoader";
import {
  sanitizeEmail,
  mapAuthError,
  evaluatePasswordStrength,
  performEmailSignUp,
  clearTransientNavigationParams
} from "@/lib/authHelpers";
import { useToast } from "@/components/ui/Toast";
import {
  ShieldCheckIcon,
  AlertCircleIcon,
  EyeIcon,
  EyeOffIcon,
  CheckIcon,
  WattWatchLogo,
  ChevronLeftIcon,
  ZapIcon,
  ActivityIcon,
  TrendingDownIcon
} from "@/components/ui/icons";

interface AuthViewProps {
  onAuthSuccess: (user: User) => void;
  isLive?: boolean;
}

export const AuthView: React.FC<AuthViewProps> = ({ onAuthSuccess, isLive = false }) => {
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
  const passwordInputRef = useRef<HTMLInputElement>(null);

  const pwStrength = useMemo(() => evaluatePasswordStrength(password), [password]);

  const switchAuthMode = (nextMode: "signin" | "register" | "forgot") => {
    setAuthMode(nextMode);
    setError("");
    setSuccessMessage("");
    setConfirmPassword("");
    setResetSent(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = sanitizeEmail(email);
    setSuccessMessage("");
    if (!cleanEmail || !password) {
      setError("Please enter both your email and password.");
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
      const supabase = await getBrowserSupabaseClientAsync();
      if (isRegister) {
        const result = await performEmailSignUp(supabase, cleanEmail, password);
        if (!result.ok) {
          setError(result.message);
          toastError(result.message, "Account Creation Failed");
          return;
        }
        // Stay out of the dashboard until the user explicitly signs in.
        setAuthMode("signin");
        setEmail(result.email);
        setPassword("");
        setConfirmPassword("");
        setSuccessMessage(result.message);
        toastSuccess(result.message, "Account Created");
        requestAnimationFrame(() => passwordInputRef.current?.focus());
      } else {
        clearTransientNavigationParams();
        const { data, error: inErr } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password
        });
        if (inErr) throw inErr;
        if (data?.user) {
          onAuthSuccess(data.user);
        }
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
      const supabase = await getBrowserSupabaseClientAsync();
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

  return (
    <div className="auth-atelier-grid animate-fade-in">
      {/* Desktop Showcase Column (>= 900px): Value Proposition + Sample Household Preview */}
      <aside className="auth-atelier-aside" aria-label="WattWatch Household Energy Overview">
        <div className="space-y-4">
          <h2 className="auth-atelier-headline">
            See where every Peso of electricity goes.
          </h2>
          <p className="auth-atelier-lead">
            Track your real-time smart plug load, match power spikes to everyday home appliances, and pace your monthly Meralco or cooperative bill before it surprises you.
          </p>

          <ul className="auth-atelier-highlights">
            <li className="auth-atelier-highlight-item">
              <span className="auth-atelier-highlight-icon" aria-hidden="true">
                <ActivityIcon size={16} />
              </span>
              <div>
                <strong>Live Smart Plug Readings</strong>
                <span>Continuous Watts, Volts, and Amps straight from your calibrated PZEM sensor.</span>
              </div>
            </li>
            <li className="auth-atelier-highlight-item">
              <span className="auth-atelier-highlight-icon" aria-hidden="true">
                <ZapIcon size={16} />
              </span>
              <div>
                <strong>Appliance-by-Appliance Cost</strong>
                <span>Pinpoint aircon, refrigerator, and fan spend in Pesos using your actual electric rate.</span>
              </div>
            </li>
            <li className="auth-atelier-highlight-item">
              <span className="auth-atelier-highlight-icon" aria-hidden="true">
                <TrendingDownIcon size={16} />
              </span>
              <div>
                <strong>Monthly Budget Pacing</strong>
                <span>Simulate small schedule shifts and see exact Peso savings before bill day.</span>
              </div>
            </li>
          </ul>
        </div>

        {/* Explicitly Labeled Sample Household Preview */}
        <div className="auth-preview-card" aria-label="Sample Household Preview">
          <div className="auth-preview-header">
            <span className="auth-preview-badge">
              <span className="auth-preview-dot" aria-hidden="true" />
              <span>Sample Household Preview</span>
            </span>
            <span className="auth-preview-rate font-mono">₱14.83/kWh</span>
          </div>

          <div className="auth-preview-metrics">
            <div>
              <span className="auth-preview-label">Projected Monthly Bill</span>
              <div className="auth-preview-bill font-mono">₱3,420</div>
            </div>
            <div className="text-right">
              <span className="auth-preview-label">Est. Energy</span>
              <div className="auth-preview-kwh font-mono">230.6 kWh</div>
            </div>
          </div>

          <div className="ww-budget-ribbon">
            <div className="ww-budget-ribbon-head">
              <span className="ww-budget-ribbon-status">On track · 78% of ₱4,400 budget</span>
              <span className="ww-budget-headroom-badge is-safe">₱980 left</span>
            </div>
            <div className="ww-budget-ribbon-track" aria-hidden="true">
              <div className="ww-budget-ribbon-fill is-safe" style={{ width: "78%" }} />
              <div className="ww-budget-ribbon-threshold" style={{ left: "80%" }} />
            </div>
          </div>

          <div className="auth-preview-saving">
            <TrendingDownIcon size={14} className="shrink-0" />
            <span>Potential savings: ₱480/mo with off-peak aircon scheduling</span>
          </div>
        </div>
      </aside>

      <div className="auth-view-container">
        {/* Status Pill */}
        <div className="auth-badge-row">
          <div className="auth-badge">
            <span style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--accent-live)", display: "inline-block" }} />
            <span>{isForgot ? "Account Recovery" : isRegister ? "WattWatch Account Setup · Step 1" : "WattWatch Smart IoT Energy Monitor"}</span>
          </div>
        </div>

        {/* Halo-Free Crisp Surface Auth Card */}
        <div className="relative w-full">
          <div className="auth-card">
          {/* Brand & Header */}
          <div style={{ textAlign: "center" }}>
            <div className="auth-brand-icon">
              <WattWatchLogo size={22} />
            </div>
            <h1 className="auth-title">
              {isForgot ? "Reset Your Password" : isRegister ? "Create Your Account" : "Sign In to WattWatch"}
            </h1>
            <p className="auth-subtitle">
              {isForgot
                ? "Enter your registered email address and we'll send you a secure link to reset your password."
                : isRegister
                ? "Register your free cloud account to pair your ESP32 smart plug and calibrate appliance profiles."
                : "Sign in to monitor live power draw, recognize active appliances, and protect your electric bill."}
            </p>
          </div>

          {/* Mode Switcher (Sign In vs Create Account) */}
          {!isForgot && (
            <div className="auth-mode-switch">
              <button
                type="button"
                onClick={() => switchAuthMode("signin")}
                className={`auth-mode-btn ${!isRegister ? "active" : ""}`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchAuthMode("register")}
                className={`auth-mode-btn ${isRegister ? "active" : ""}`}
              >
                Create Account
              </button>
            </div>
          )}

          {/* High-Contrast Account Creation Confirmation */}
          {successMessage && !error && (
            <div role="status" className="auth-alert-success animate-fade-in">
              <CheckIcon size={16} style={{ marginTop: 2, flexShrink: 0 }} />
              <span>{successMessage}</span>
            </div>
          )}

          {/* High-Contrast Semantic Error Alert */}
          {error && (
            <div role="alert" className="auth-alert-error animate-fade-in">
              <AlertCircleIcon size={16} style={{ marginTop: 2, flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          {/* Forgot Password Flow */}
          {isForgot ? (
            <form onSubmit={handleResetPassword} onInput={() => void loadSupabaseModule()} onPointerDown={() => void loadSupabaseModule()}>
              <div className="form-group">
                <label htmlFor="auth-email-input" className="form-label">
                  Email Address
                </label>
                <input
                  id="auth-email-input"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="e.g. name@example.com"
                  className="form-input"
                  disabled={resetSent || loading}
                />
              </div>

              {resetSent ? (
                <div className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 dark:bg-emerald-500/5 mb-4 space-y-2 animate-fade-in">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                    <CheckIcon size={16} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Reset link sent!</span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                    We sent a recovery email to <strong className="text-[var(--text-heading)] font-mono">{sanitizeEmail(email)}</strong>. Please check your inbox and spam folder for the link.
                  </p>
                </div>
              ) : (
                <button
                  type="submit"
                  disabled={loading}
                  className="auth-submit-btn mb-2"
                >
                  {loading ? (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                      <span style={{ width: 14, height: 14, borderRadius: "50%", border: "2px solid rgba(255,255,255,0.35)", borderTopColor: "#fff", display: "inline-block" }} className="animate-spin" />
                      <span>Sending reset link...</span>
                    </span>
                  ) : (
                    "Send Reset Link →"
                  )}
                </button>
              )}

              <div className="auth-footer" style={{ marginTop: resetSent ? 0 : 8 }}>
                <button
                  type="button"
                  onClick={() => switchAuthMode("signin")}
                  className="auth-footer-switch"
                >
                  Back to Sign In
                </button>
              </div>
            </form>
          ) : (
            /* Sign In & Register Form */
            <form onSubmit={handleSubmit} onInput={() => void loadSupabaseModule()} onPointerDown={() => void loadSupabaseModule()}>
              <div className="form-group">
                <label htmlFor="auth-email-input" className="form-label">
                  Email Address
                </label>
                <input
                  id="auth-email-input"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="e.g. name@example.com"
                  className="form-input"
                />
              </div>

              <div className="form-group">
                <div className="auth-password-label-row">
                  <label htmlFor="auth-password-input" className="form-label" style={{ marginBottom: 0 }}>
                    Password
                  </label>
                  {isRegister ? (
                    <span style={{ fontSize: 12, fontFamily: "var(--font-mono)", color: "var(--text-muted)" }}>
                      Min. 8 characters
                    </span>
                  ) : null}
                </div>
                <div className="password-input-wrap">
                  <input
                    ref={passwordInputRef}
                    id="auth-password-input"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete={isRegister ? "new-password" : "current-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyDown={(e) => setIsCapsLockOn(e.getModifierState("CapsLock"))}
                    onKeyUp={(e) => setIsCapsLockOn(e.getModifierState("CapsLock"))}
                    placeholder="Enter your password"
                    className="form-input"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="password-toggle-btn"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    title={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
                  </button>
                </div>

                {/* Caps Lock warning & Forgot password link ordered after Password input for logical Tab order */}
                {(!isRegister || isCapsLockOn) && (
                  <div className="auth-password-assist-row">
                    {isCapsLockOn ? (
                      <div className="flex items-center gap-1.5 text-xs font-mono text-amber-600 dark:text-amber-400 font-semibold">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                        <span>Caps Lock is ON</span>
                      </div>
                    ) : (
                      <span />
                    )}
                    {!isRegister && (
                      <button
                        type="button"
                        onClick={() => switchAuthMode("forgot")}
                        className="auth-forgot-link text-xs text-emerald-700 dark:text-emerald-400 hover:underline font-medium bg-transparent border-none cursor-pointer inline-flex items-center"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                )}

                {/* Real-time Password Strength & Rule Checklist (Registration Only) */}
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
                <div className="form-group animate-fade-in">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4, minHeight: 18 }}>
                    <label htmlFor="auth-confirm-password-input" className="form-label" style={{ marginBottom: 0 }}>
                      Confirm Password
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
                      id="auth-confirm-password-input"
                      type={showConfirmPassword ? "text" : "password"}
                      required
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      onKeyDown={(e) => setIsCapsLockOn(e.getModifierState("CapsLock"))}
                      onKeyUp={(e) => setIsCapsLockOn(e.getModifierState("CapsLock"))}
                      placeholder="Re-enter your password"
                      className="form-input"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      className="password-toggle-btn"
                      aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                      title={showConfirmPassword ? "Hide password" : "Show password"}
                    >
                      {showConfirmPassword ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
                    </button>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="auth-submit-btn"
              >
                {loading ? (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                    <span style={{ width: 14, height: 14, borderRadius: "50%", border: "2px solid rgba(255,255,255,0.35)", borderTopColor: "#fff", display: "inline-block" }} className="animate-spin" />
                    <span>{isRegister ? "Creating account..." : "Signing in..."}</span>
                  </span>
                ) : isRegister ? (
                  "Create Account →"
                ) : (
                  "Sign In to Dashboard →"
                )}
              </button>
            </form>
          )}

          {/* Clean Footer Switch Action */}
          {!isForgot && (
            <div className="auth-footer">
              <button
                type="button"
                onClick={() => switchAuthMode(isRegister ? "signin" : "register")}
                className="auth-footer-switch"
              >
                {isRegister ? "Have an account? Sign in" : "Need an account? Register free"}
              </button>
            </div>
          )}
        </div>
      </div>
      </div>
    </div>
  );
};
