"use client";

import Link from "next/link";
import { signIn, useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AuthShell, GoogleButton, PasswordInput, safeCallback } from "@/components/auth";

const MIN_PASSWORD = 8; // must match app/api/signup/route.ts

export default function SignupPage() {
  return (
    <Suspense fallback={<AuthShell><div className="skeleton" style={{ height: 420 }} /></AuthShell>}>
      <SignupForm />
    </Suspense>
  );
}

function SignupForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { status } = useSession();
  const [callbackUrl, setCallbackUrl] = useState("/sample");
  const [form, setForm] = useState({ fullName: "", email: "", password: "", confirm: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => setCallbackUrl(safeCallback(params.get("callbackUrl"))), [params]);
  useEffect(() => {
    if (status === "authenticated") router.replace(callbackUrl);
  }, [status, callbackUrl, router]);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (form.password.length < MIN_PASSWORD) return setError(`Password must be at least ${MIN_PASSWORD} characters.`);
    if (form.password !== form.confirm) return setError("Passwords don't match.");

    setBusy(true);
    try {
      const res = await fetch("/api/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: form.fullName.trim(), email: form.email.trim(), password: form.password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Couldn't create your account. Please try again.");
        setBusy(false);
        return;
      }
      // Account created: sign in right away instead of making the user type it all again.
      const login = await signIn("credentials", { email: form.email.trim(), password: form.password, redirect: false });
      if (login?.ok && !login.error) {
        router.replace(callbackUrl);
        router.refresh();
        return;
      }
      router.replace(`/login?email=${encodeURIComponent(form.email.trim())}`);
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
      setBusy(false);
    }
  };

  const short = form.password.length > 0 && form.password.length < MIN_PASSWORD;
  const mismatch = form.confirm.length > 0 && form.confirm !== form.password;

  return (
    <AuthShell>
      <h1>Create your account</h1>
      <p className="lead">Free to use. Takes less than a minute.</p>

      <form className="auth-form" onSubmit={submit}>
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        <div className="field">
          <label htmlFor="name">Full name</label>
          <input id="name" className="input" autoComplete="name" required autoFocus
                 placeholder="Your name" value={form.fullName} onChange={set("fullName")} />
        </div>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" className="input" type="email" autoComplete="email" required
                 placeholder="you@example.com" value={form.email} onChange={set("email")} />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <PasswordInput id="password" autoComplete="new-password" required minLength={MIN_PASSWORD}
                         placeholder={`At least ${MIN_PASSWORD} characters`} value={form.password} onChange={set("password")} />
          {short && <span className="hint">{MIN_PASSWORD - form.password.length} more characters needed</span>}
        </div>
        <div className="field">
          <label htmlFor="confirm">Confirm password</label>
          <PasswordInput id="confirm" autoComplete="new-password" required placeholder="Repeat your password"
                         value={form.confirm} onChange={set("confirm")} />
          {mismatch && <span className="hint" style={{ color: "var(--danger)" }}>Passwords don&apos;t match</span>}
        </div>
        <button type="submit" className="btn btn-primary btn-block btn-lg" disabled={busy}>
          {busy ? <><span className="spinner" /> Creating account…</> : "Create account"}
        </button>
      </form>

      <GoogleButton callbackUrl={callbackUrl} />

      <p className="auth-foot">
        Already have an account? <Link href="/login">Sign in</Link>
      </p>
    </AuthShell>
  );
}
