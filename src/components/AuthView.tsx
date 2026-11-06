"use client";

import React, { useState } from "react";
import type { User } from "@supabase/supabase-js";
import { createBrowserSupabaseClient } from "@/lib/supabase";
import {
  ShieldCheckIcon,
  AlertCircleIcon,
  EyeIcon,
  EyeOffIcon,
  CheckIcon,
  ZapIcon
} from "@/components/ui/icons";

interface AuthViewProps {
  onAuthSuccess: (user: User) => void;
  isLive?: boolean;
}

export const AuthView: React.FC<AuthViewProps> = ({ onAuthSuccess, isLive = false }) => {
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setError("Please enter both your email and password.");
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
          email: cleanEmail,
          password
        });
        if (upErr) throw upErr;
        if (data?.user) {
          onAuthSuccess(data.user);
        } else {
          setError("Account created. Please check your email or proceed to sign in.");
        }
      } else {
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
      const msg = err instanceof Error ? err.message : "Authentication failed.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-view-container animate-fade-in">
      {/* Modern Authenticated Setup Badge */}
      <div style={{ textAlign: "center", marginBottom: 6 }}>
        <div className="auth-badge">
          <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#059669", display: "inline-block" }} />
          <span>{isRegister ? "WattWatch Account Setup · Step 1" : "WattWatch Smart IoT Energy Monitor"}</span>
        </div>
      </div>

      {/* Modern Luminora Frosted Auth Card with Ambient Halo */}
      <div className="relative w-full">
        <div className="auth-card-halo" aria-hidden="true" />
        <div className="auth-card">
        {/* Brand & Header */}
        <div style={{ textAlign: "center" }}>
          <div className="auth-brand-icon">
            <ZapIcon size={24} />
          </div>
          <h1 className="auth-title">
            {isRegister ? "Create Your Account" : "Sign In to WattWatch"}
          </h1>
          <p className="auth-subtitle">
            {isRegister
              ? "Register your free cloud account to pair your ESP32 smart plug and calibrate appliance profiles."
              : "Sign in to monitor live power draw, recognize active appliances, and protect your electric bill."}
          </p>
        </div>

        {/* Tactile Mode Switcher with High-Contrast Active Pill */}
        <div className="auth-mode-switch">
          <button
            type="button"
            onClick={() => {
              setIsRegister(false);
              setError("");
              setConfirmPassword("");
            }}
            className={`auth-mode-btn ${!isRegister ? "active" : ""}`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setIsRegister(true);
              setError("");
              setConfirmPassword("");
            }}
            className={`auth-mode-btn ${isRegister ? "active" : ""}`}
          >
            Create Account
          </button>
        </div>

        {/* High-Contrast Semantic Error Alert */}
        {error && (
          <div role="alert" className="auth-alert-error animate-fade-in">
            <AlertCircleIcon size={18} style={{ marginTop: 2, flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        {/* Auth Form */}
        <form onSubmit={handleSubmit}>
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
              autoFocus
            />
          </div>

          <div className="form-group">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <label htmlFor="auth-password-input" className="form-label" style={{ marginBottom: 0 }}>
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
                id="auth-password-input"
                type={showPassword ? "text" : "password"}
                required
                autoComplete={isRegister ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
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
                {showPassword ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
              </button>
            </div>
          </div>

          {/* Recheck / Confirm Password field (shown during account creation) */}
          {isRegister && (
            <div className="form-group animate-fade-in">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <label htmlFor="auth-confirm-password-input" className="form-label" style={{ marginBottom: 0 }}>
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
                  id="auth-confirm-password-input"
                  type={showConfirmPassword ? "text" : "password"}
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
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
                  {showConfirmPassword ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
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
                <span style={{ width: 16, height: 16, borderRadius: "50%", border: "2.5px solid rgba(255,255,255,0.35)", borderTopColor: "#fff", display: "inline-block" }} className="animate-spin" />
                <span>{isRegister ? "Creating account..." : "Signing in..."}</span>
              </span>
            ) : isRegister ? (
              "Create Account →"
            ) : (
              "Sign In to Dashboard →"
            )}
          </button>
        </form>

        {/* Clean Footer Status & Switch Action */}
        <div className="auth-footer">
          <span className="auth-footer-status">
            <span style={{ width: 9, height: 9, borderRadius: "50%", background: isLive ? "#059669" : "#0284c7", display: "inline-block" }} />
            <span>{isLive ? "Smart plug live (1Hz)" : "Smart plug ready"}</span>
          </span>
          <button
            type="button"
            onClick={() => {
              setIsRegister(!isRegister);
              setError("");
              setConfirmPassword("");
            }}
            className="auth-footer-switch"
          >
            {isRegister ? "Have an account? Sign in" : "Need an account? Register free"}
          </button>
        </div>
      </div>
      </div>
    </div>
  );
};
