"use client";

import Link from "next/link";
import { signIn, useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AuthShell, GoogleButton, PasswordInput, authErrorMessage, safeCallback } from "@/components/auth";

export default function LoginPage() {
  return (
    <Suspense fallback={<AuthShell><div className="skeleton" style={{ height: 320 }} /></AuthShell>}>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { status } = useSession();
  const [callbackUrl, setCallbackUrl] = useState("/sample");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setCallbackUrl(safeCallback(params.get("callbackUrl")));
    setError(authErrorMessage(params.get("error")));
    const pre = params.get("email");
    if (pre) setEmail(pre);
  }, [params]);

  // Already signed in: go straight to the app.
  useEffect(() => {
    if (status === "authenticated") router.replace(callbackUrl);
  }, [status, callbackUrl, router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await signIn("credentials", { email: email.trim(), password, redirect: false, callbackUrl });
      if (res?.ok && !res.error) {
        router.replace(callbackUrl);
        router.refresh();
        return;
      }
      setError(res?.error === "CredentialsSignin"
        ? "Incorrect email or password."
        : "We couldn't reach the sign-in service. Please try again in a moment.");
    } catch {
      setError("We couldn't reach the sign-in service. Check your connection and try again.");
    }
    setBusy(false);
  };

  return (
    <AuthShell>
      <h1>Sign in</h1>
      <p className="lead">Welcome back. Sign in to inspect your boards.</p>

      <form className="auth-form" onSubmit={submit}>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" className="input" type="email" autoComplete="email" required autoFocus
                 placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <PasswordInput id="password" autoComplete="current-password" required placeholder="Your password"
                         value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={busy}>
          {busy ? <><span className="spinner" /> Signing in…</> : "Sign in"}
        </button>
      </form>

      <GoogleButton callbackUrl={callbackUrl} />

      <p className="auth-foot">
        New to NanoScan?{" "}
        <Link href={`/signup${callbackUrl !== "/sample" ? `?callbackUrl=${encodeURIComponent(callbackUrl)}` : ""}`}>
          Create an account
        </Link>
      </p>
    </AuthShell>
  );
}
