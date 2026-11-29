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
  ChevronRightIcon,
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

  const errorAlertId = error ? "auth-form-error" : undefined;

  return (
    <div className="auth-atelier-grid animate-fade-in">
      {/* Desktop Showcase Column (>= 900px): Value Proposition + Sample Household Preview */}
      <aside className="auth-atelier-aside" aria-label="WattWatch Household Energy Overview">
        <div className="space-y-4">
          <h2 className="auth-atelier-headline">
            See where <span className="auth-atelier-accent">every Peso</span> of electricity goes.
          </h2>
          <p className="auth-atelier-lead">
            Track your real-time smart plug load, match power spikes to everyday home appliances, and pace your monthly Meralco or cooperative bill before it surprises you.
          </p>

          <ul className="auth-atelier-highlights">
            <li className="auth-atelier-highlight-item">
              <span className="auth-atelier-highlight-icon" aria-hidden="true">
                <ActivityIcon size={17} />
              </span>
              <div>
                <strong>Live Smart Plug Readings</strong>
                <span>Continuous Watts, Volts, and Amps straight from your calibrated PZEM sensor.</span>
              </div>
            </li>
            <li className="auth-atelier-highlight-item">
              <span className="auth-atelier-highlight-icon" aria-hidden="true">
                <ZapIcon size={17} />
              </span>
              <div>
                <strong>Appliance-by-Appliance Cost</strong>
                <span>Pinpoint aircon, refrigerator, and fan spend in Pesos using your actual electric rate.</span>
              </div>
            </li>
            <li className="auth-atelier-highlight-item">
              <span className="auth-atelier-highlight-icon" aria-hidden="true">
                <TrendingDownIcon size={17} />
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
            <span className="auth-preview-rate font-sans tabular-nums">₱14.83/kWh</span>
          </div>

          <div className="auth-preview-metrics">
            <div>
              <span className="auth-preview-label">Projected Monthly Bill</span>
              <div className="auth-preview-bill font-sans tabular-nums">₱3,420</div>
            </div>
            <div className="text-right">
              <span className="auth-preview-label">Est. Energy</span>
              <div className="auth-preview-kwh font-sans tabular-nums">230.6 kWh</div>
            </div>
          </div>

          <div className="ww-budget-ribbon">
            <div className="ww-budget-ribbon-head">
              <span className="ww-budget-ribbon-status">On track · 78% of ₱4,400 budget</span>
              <span className="ww-budget-headroom-badge is-safe font-sans tabular-nums">₱980 left</span>
            </div>
            <div className="ww-budget-ribbon-track" aria-hidden="true">
              <div className="ww-budget-ribbon-fill is-safe" style={{ width: "78%" }} />
              <div className="ww-budget-ribbon-threshold" style={{ left: "80%" }} />
            </div>
          </div>

          <div className="auth-preview-shares font-sans tabular-nums" aria-label="Sample appliance share">
            <div className="auth-preview-share-item">
              <span className="auth-preview-share-name">Aircon</span>
              <strong className="auth-preview-share-val">52%</strong>
            </div>
            <div className="auth-preview-share-item">
              <span className="auth-preview-share-name">Ref</span>
              <strong className="auth-preview-share-val">24%</strong>
            </div>
            <div className="auth-preview-share-item">
              <span className="auth-preview-share-name">Fans</span>
              <strong className="auth-preview-share-val">16%</strong>
            </div>
          </div>

          <div className="auth-preview-saving">
            <TrendingDownIcon size={14} className="shrink-0" aria-hidden="true" />
            <span>Potential savings: ₱480/mo with off-peak aircon scheduling</span>
          </div>
        </div>
      </aside>

      <div className="auth-view-container">
        <div className="auth-card">
          {/* Composed Left-Aligned Header */}
          <div className="auth-card-head">
            <div className="auth-brand-icon" aria-hidden="true">
              <WattWatchLogo size={20} />
            </div>
            <div>
              <h1 id="auth-card-title" className="auth-title">
                {isForgot ? "Reset your password" : isRegister ? "Create your account" : "Sign in to WattWatch"}
              </h1>
              <p className="auth-subtitle">
                {isForgot
                  ? "Enter your registered email to receive a password reset link."
                  : isRegister
                  ? "Register to pair your smart plug and calibrate household appliances."
                  : "Monitor live power draw, track appliances, and pace your electric bill."}
              </p>
            </div>
          </div>

          {/* Mode Switcher (Sign In vs Create Account) */}
          {!isForgot && (
            <div className="auth-mode-switch" role="group" aria-label="Account action">
              <button
                type="button"
                aria-pressed={!isRegister}
                onClick={() => switchAuthMode("signin")}
                className={`auth-mode-btn ${!isRegister ? "active" : ""}`}
              >
                Sign In
              </button>
              <button
                type="button"
                aria-pressed={isRegister}
                onClick={() => switchAuthMode("register")}
                className={`auth-mode-btn ${isRegister ? "active" : ""}`}
              >
                Create Account
              </button>
            </div>
          )}

          {/* High-Contrast Account Creation Confirmation */}
          {successMessage && !error && (
            <div role="status" aria-live="polite" className="auth-alert-success animate-fade-in">
              <CheckIcon size={16} style={{ marginTop: 2, flexShrink: 0 }} aria-hidden="true" />
              <span>{successMessage}</span>
            </div>
          )}

          {/* High-Contrast Semantic Error Alert */}
          {error && (
            <div id="auth-form-error" role="alert" aria-live="polite" className="auth-alert-error animate-fade-in">
              <AlertCircleIcon size={16} style={{ marginTop: 2, flexShrink: 0 }} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Forgot Password Flow */}
          {isForgot ? (
            <form
              onSubmit={handleResetPassword}
              aria-labelledby="auth-card-title"
              onInput={() => void loadSupabaseModule()}
              onPointerDown={() => void loadSupabaseModule()}
            >
              <div className="form-group">
                <label htmlFor="auth-email-input" className="form-label">
                  Email address
                </label>
                <input
                  id="auth-email-input"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  spellCheck={false}
                  autoCapitalize="none"
                  autoCorrect="off"
                  enterKeyHint="send"
                  aria-invalid={Boolean(error)}
                  aria-describedby={errorAlertId}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="form-input"
                  disabled={resetSent || loading}
                />
              </div>

              {resetSent ? (
                <div className="auth-reset-sent animate-fade-in">
                  <div className="auth-reset-sent-title">
                    <CheckIcon size={16} className="shrink-0" aria-hidden="true" />
                    <span>Reset link sent</span>
                  </div>
                  <p className="auth-reset-sent-copy">
                    We sent a recovery email to{" "}
                    <strong className="font-mono text-[var(--text-heading)]">{sanitizeEmail(email)}</strong>.
                    Please check your inbox and spam folder for the link.
                  </p>
                </div>
              ) : (
                <button
                  type="submit"
                  disabled={loading}
                  className="auth-submit-btn"
                >
                  {loading ? (
                    <span className="auth-submit-loading">
                      <span className="auth-submit-spinner animate-spin" aria-hidden="true" />
                      <span>Sending reset link...</span>
                    </span>
                  ) : (
                    <>
                      <span>Send Reset Link</span>
                      <ChevronRightIcon size={16} className="auth-submit-arrow" aria-hidden="true" />
                    </>
                  )}
                </button>
              )}

              <div className="auth-footer" style={{ marginTop: resetSent ? 10 : 18 }}>
                <button
                  type="button"
                  onClick={() => switchAuthMode("signin")}
                  className="auth-footer-switch auth-footer-back"
                >
                  <ChevronLeftIcon size={14} aria-hidden="true" />
                  <span>Back to Sign In</span>
                </button>
              </div>
            </form>
          ) : (
            /* Sign In & Register Form */
            <form
              onSubmit={handleSubmit}
              aria-labelledby="auth-card-title"
              onInput={() => void loadSupabaseModule()}
              onPointerDown={() => void loadSupabaseModule()}
            >
              <div className="form-group">
                <label htmlFor="auth-email-input" className="form-label">
                  Email address
                </label>
                <input
                  id="auth-email-input"
                  name="email"
                  type="email"
                  required
                  autoComplete="username"
                  spellCheck={false}
                  autoCapitalize="none"
                  autoCorrect="off"
                  enterKeyHint="next"
                  aria-invalid={Boolean(error)}
                  aria-describedby={errorAlertId}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="form-input"
                />
              </div>

              <div className="form-group">
                <div className="auth-password-label-row">
                  <label htmlFor="auth-password-input" className="form-label" style={{ marginBottom: 0 }}>
                    Password
                  </label>
                  {isRegister ? (
                    <span className="auth-field-hint">Min. 8 characters</span>
                  ) : null}
                </div>
                <div className="password-input-wrap">
                  <input
                    ref={passwordInputRef}
                    id="auth-password-input"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete={isRegister ? "new-password" : "current-password"}
                    enterKeyHint={isRegister ? "next" : "done"}
                    aria-invalid={Boolean(error)}
                    aria-describedby={errorAlertId}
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
                    aria-pressed={showPassword}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    title={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOffIcon size={16} aria-hidden="true" /> : <EyeIcon size={16} aria-hidden="true" />}
                  </button>
                </div>

                {/* Caps Lock warning & Forgot password link ordered after Password input for logical Tab order */}
                {(!isRegister || isCapsLockOn) && (
                  <div className="auth-password-assist-row">
                    {isCapsLockOn ? (
                      <div className="auth-capslock-warn" role="status">
                        <span className="auth-capslock-dot animate-pulse" aria-hidden="true" />
                        <span>Caps Lock is on</span>
                      </div>
                    ) : (
                      <span />
                    )}
                    {!isRegister && (
                      <button
                        type="button"
                        onClick={() => switchAuthMode("forgot")}
                        className="auth-forgot-link"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                )}

                {/* Real-time Password Strength & Rule Checklist (Registration Only) */}
                {isRegister && password.length > 0 && (
                  <div className="mt-2 animate-fade-in">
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
                      <span className={`text-xs font-sans font-bold uppercase tracking-wider ${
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
                  <div className="auth-password-label-row">
                    <label htmlFor="auth-confirm-password-input" className="form-label" style={{ marginBottom: 0 }}>
                      Confirm password
                    </label>
                    {confirmPassword && password && (
                      <span
                        className={`auth-match-indicator ${
                          password === confirmPassword ? "is-match" : "is-mismatch"
                        }`}
                      >
                        {password === confirmPassword ? "Passwords match" : "Does not match"}
                      </span>
                    )}
                  </div>
                  <div className="password-input-wrap">
                    <input
                      id="auth-confirm-password-input"
                      name="confirm-password"
                      type={showConfirmPassword ? "text" : "password"}
                      required
                      autoComplete="new-password"
                      enterKeyHint="done"
                      aria-invalid={Boolean(error)}
                      aria-describedby={errorAlertId}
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
                      aria-pressed={showConfirmPassword}
                      aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                      title={showConfirmPassword ? "Hide password" : "Show password"}
                    >
                      {showConfirmPassword ? <EyeOffIcon size={16} aria-hidden="true" /> : <EyeIcon size={16} aria-hidden="true" />}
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
                  <span className="auth-submit-loading">
                    <span className="auth-submit-spinner animate-spin" aria-hidden="true" />
                    <span>{isRegister ? "Creating account..." : "Signing in..."}</span>
                  </span>
                ) : (
                  <>
                    <span>{isRegister ? "Create Account" : "Sign In to Dashboard"}</span>
                    <ChevronRightIcon size={16} className="auth-submit-arrow" aria-hidden="true" />
                  </>
                )}
              </button>
            </form>
          )}

          {/* Clean Footer Switch Action & Trust Note */}
          {!isForgot && (
            <div className="auth-footer">
              <div className="auth-footer-row">
                <span className="auth-footer-prompt">
                  {isRegister ? "Already have an account?" : "New to WattWatch?"}
                </span>
                <button
                  type="button"
                  onClick={() => switchAuthMode(isRegister ? "signin" : "register")}
                  className="auth-footer-switch"
                >
                  {isRegister ? "Sign in" : "Create an account"}
                </button>
              </div>
              <p className="auth-trust-note">
                <ShieldCheckIcon size={13} className="shrink-0" aria-hidden="true" />
                <span>Encrypted sign-in via Supabase Auth</span>
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
