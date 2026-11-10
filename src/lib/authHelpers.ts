/**
 * Authentication utility functions for email sanitization,
 * human-friendly error translation, and password strength checks.
 */

export function sanitizeEmail(rawEmail: string): string {
  return rawEmail.trim().toLowerCase();
}

export function mapAuthError(err: unknown): string {
  if (!err) return "An unexpected error occurred. Please try again.";
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();

  if (lower.includes("invalid login credentials")) {
    return "Incorrect email or password. Please verify your credentials or click 'Forgot password?'.";
  }
  if (lower.includes("email not confirmed")) {
    return "Your email address has not been confirmed yet. Please check your inbox for the confirmation link.";
  }
  if (lower.includes("user already registered") || lower.includes("already exists")) {
    return "An account with this email already exists. Please switch to Sign In.";
  }
  if (lower.includes("password should be at least") || lower.includes("at least 6 characters")) {
    return "Password must be at least 6 characters long.";
  }
  if (lower.includes("rate limit") || lower.includes("too many requests") || lower.includes("over_email_send_rate_limit")) {
    return "Too many requests. Please wait a minute before trying again.";
  }
  if (lower.includes("user not found")) {
    return "No account found with this email address. Please register a free account.";
  }

  return msg;
}

export function evaluatePasswordStrength(password: string): {
  score: number; // 0 to 3 (Weak, Fair, Strong)
  label: "Weak" | "Fair" | "Strong";
  hasMinLength: boolean;
  hasNumberOrSymbol: boolean;
} {
  const hasMinLength = password.length >= 6;
  const hasNumberOrSymbol = /[0-9!@#$%^&*(),.?":{}|<>]/.test(password);
  const hasUpperAndLower = /[a-z]/.test(password) && /[A-Z]/.test(password);

  let score = 0;
  if (hasMinLength) score++;
  if (hasNumberOrSymbol) score++;
  if (hasUpperAndLower && password.length >= 8) score++;

  let label: "Weak" | "Fair" | "Strong" = "Weak";
  if (score === 2) label = "Fair";
  if (score >= 3) label = "Strong";

  return {
    score,
    label,
    hasMinLength,
    hasNumberOrSymbol
  };
}
