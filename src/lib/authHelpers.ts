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
  if (lower.includes("password should be at least") || lower.includes("at least 6 characters") || lower.includes("at least 8 characters")) {
    return "Password must be at least 8 characters long.";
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
  const hasMinLength = password.length >= 8;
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

let registrationInProgress = false;

/**
 * Marks whether an email sign-up call is actively running so auth listeners
 * do not redirect to the dashboard if Supabase issues an auto-session.
 */
export function setRegistrationInProgress(inProgress: boolean): void {
  registrationInProgress = inProgress;
}

export function isRegistrationInProgress(): boolean {
  return registrationInProgress;
}

export interface SignUpAuthClient {
  auth: {
    signUp: (credentials: { email: string; password: string }) => Promise<{
      data: {
        user?: { identities?: unknown[] | null } | null;
        session?: unknown | null;
      } | null;
      error: unknown;
    }>;
    signOut: (options?: { scope?: "global" | "local" | "others" }) => Promise<unknown>;
  };
}

export type EmailSignUpResult =
  | {
      ok: true;
      email: string;
      needsEmailConfirmation: boolean;
      message: string;
    }
  | {
      ok: false;
      message: string;
    };

/**
 * Registers a new user while preventing automatic dashboard sign-in.
 * If Supabase returns an active session during sign-up, it clears the local
 * session immediately and reports whether email confirmation is needed.
 */
export async function performEmailSignUp(
  supabase: SignUpAuthClient,
  email: string,
  password: string
): Promise<EmailSignUpResult> {
  setRegistrationInProgress(true);
  try {
    const { data, error: upErr } = await supabase.auth.signUp({
      email,
      password
    });

    if (upErr) {
      return { ok: false, message: mapAuthError(upErr) };
    }

    const createdUser = data?.user ?? null;
    if (!createdUser) {
      return {
        ok: false,
        message: "Account could not be created. Please verify your details and try again."
      };
    }

    // Supabase returns a user object with an empty identities array when the
    // email is already registered under anti-enumeration settings.
    if (Array.isArray(createdUser.identities) && createdUser.identities.length === 0) {
      return {
        ok: false,
        message: "An account with this email already exists. Please switch to Sign In."
      };
    }

    const hasSession = Boolean(data?.session);
    if (hasSession) {
      try {
        await supabase.auth.signOut({ scope: "local" });
      } catch {
        // Best-effort cleanup so the user stays on Sign In instead of jumping to dashboard.
      }
    }

    const needsEmailConfirmation = !hasSession;
    const message = needsEmailConfirmation
      ? `Account created for ${email}. Please check your email to confirm your address, then sign in below.`
      : `Account created successfully for ${email}. Please sign in below to open your dashboard.`;

    return {
      ok: true,
      email,
      needsEmailConfirmation,
      message
    };
  } catch (err: unknown) {
    return { ok: false, message: mapAuthError(err) };
  } finally {
    setRegistrationInProgress(false);
  }
}

/**
 * Removes one-time `?tab=` and `?modal=` deep-link params from the browser URL
 * so stale route hints cannot hijack subsequent logins onto another tab.
 */
export function clearTransientNavigationParams(): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    const hadTab = url.searchParams.has("tab");
    const hadModal = url.searchParams.has("modal");
    const hadTour = url.searchParams.has("tour");
    if (!hadTab && !hadModal && !hadTour) return;
    url.searchParams.delete("tab");
    url.searchParams.delete("modal");
    url.searchParams.delete("tour");
    const nextUrl = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(window.history.state, "", nextUrl);
  } catch {
    // Ignore history restrictions in restricted embedded webviews
  }
}
