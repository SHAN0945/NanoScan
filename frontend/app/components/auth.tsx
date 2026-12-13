"use client";

import { getProviders, signIn } from "next-auth/react";
import { useEffect, useState } from "react";
import Logo from "./Logo";

/** Only same-site relative paths are accepted as a post-login destination. */
export function safeCallback(raw: string | null | undefined, fallback = "/sample"): string {
  if (!raw) return fallback;
  try {
    // NextAuth sometimes passes an absolute URL on our own origin.
    const url = new URL(raw, window.location.origin);
    if (url.origin !== window.location.origin) return fallback;
    const path = url.pathname + url.search + url.hash;
    return path.startsWith("/login") || path.startsWith("/signup") ? fallback : path;
  } catch {
    return fallback;
  }
}

/** Messages for the `?error=` codes NextAuth appends when it sends the user back to /login. */
export function authErrorMessage(code: string | null): string | null {
  if (!code) return null;
  switch (code) {
    case "CredentialsSignin":
      return "Incorrect email or password.";
    case "OAuthAccountNotLinked":
      return "This email is already registered with a password. Sign in with your email and password instead.";
    case "AccessDenied":
      return "Access was denied. Please try another account.";
    case "ServiceUnavailable":
      return "We couldn't reach the sign-in service. Please try again in a moment.";
    case "SessionRequired":
      return "Please sign in to continue.";
    case "OAuthSignin":
    case "OAuthCallback":
    case "OAuthCreateAccount":
    case "Callback":
      return "Google sign-in didn't complete. Please try again, or use your email and password.";
    default:
      return "Sign-in failed. Please try again.";
  }
}

export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-shell">
      <header>
        <Logo />
      </header>
      <main className="auth-main">
        <div className="card auth-card">{children}</div>
      </main>
    </div>
  );
}

export function PasswordInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  return (
    <div className="input-wrap">
      <input {...props} type={show ? "text" : "password"} className="input" />
      <button type="button" className="reveal" onClick={() => setShow((s) => !s)}
              aria-label={show ? "Hide password" : "Show password"}>
        {show ? "Hide" : "Show"}
      </button>
    </div>
  );
}

/** "Continue with Google", rendered only when the server has Google sign-in configured. */
export function GoogleButton({ callbackUrl }: { callbackUrl: string }) {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getProviders().then((p) => setEnabled(Boolean(p?.google))).catch(() => setEnabled(false));
  }, []);

  if (!enabled) return null;
  return (
    <>
      <div className="divider">or</div>
      <button type="button" className="btn btn-secondary btn-block btn-lg" disabled={busy}
              onClick={() => { setBusy(true); signIn("google", { callbackUrl }); }}>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden>
          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.56c2.08-1.92 3.28-4.74 3.28-8.09z" />
          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.56-2.76c-.99.66-2.25 1.06-3.72 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
          <path fill="#FBBC05" d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.18a11 11 0 0 0 0 9.9l3.66-2.84z" />
          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A10.6 10.6 0 0 0 12 1 11 11 0 0 0 2.18 7.05l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z" />
        </svg>
        {busy ? "Redirecting to Google…" : "Continue with Google"}
      </button>
    </>
  );
}
