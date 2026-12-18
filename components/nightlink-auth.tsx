"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { acceptInvite, AuthError, handleAuthCallback, login, logout, requestPasswordRecovery, signup, updateUser } from "@netlify/identity";
import { JOIN_FEE } from "@/lib/nightlink";

export function AuthForm({ mode }: { mode: "signup" | "login" | "recover" }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState(false);
  const joining = mode === "signup";
  const recovering = mode === "recover";

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") || "").trim();
    const password = String(data.get("password") || "");
    setBusy(true);
    setStatus("");
    setError(false);
    try {
      if (recovering) {
        await requestPasswordRecovery(email);
        setStatus("If that address has an account, check its inbox for a reset link.");
      } else if (joining) {
        const user = await signup(email, password);
        if (user.confirmedAt) window.location.assign("/account");
        else setStatus("Check your inbox for a confirmation link. Confirm your email before sending any payment.");
      } else {
        await login(email, password);
        window.location.assign("/account");
      }
    } catch (failure) {
      setError(true);
      if (failure instanceof AuthError && failure.status === 429) setStatus("Too many attempts. Wait a few minutes and try again.");
      else if (recovering) {
        setError(false);
        setStatus("If that address has an account, check its inbox for a reset link.");
      } else if (!joining && failure instanceof AuthError && [400, 401, 403].includes(failure.status ?? 0)) setStatus("Could not log in. Check your email and password, and make sure you’ve confirmed your email.");
      else setStatus(joining ? "Could not create the account. If you’ve registered before, try logging in or resetting your password." : "Could not connect to sign-in. Try again shortly.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="auth-shell"><section className="panel auth-panel">
    <span className="eyebrow">{joining ? "Membership • 18+" : "Member access"}</span>
    <h1>{joining ? "Make the first move." : recovering ? "Reset your password." : "Welcome back."}</h1>
    <p className="muted">{joining ? `New memberships have a one-time ${JOIN_FEE} fee. Confirm your email first, then submit your MoMo transfer for review.` : recovering ? "Enter the email you use for NightLink." : "Sign in to your NightLink account."}</p>
    <form onSubmit={submit} className="stack">
      <label>Email address<input className="input" name="email" type="email" autoComplete="email" maxLength={254} required /></label>
      {!recovering && <label>Password<input className="input" name="password" type="password" autoComplete={joining ? "new-password" : "current-password"} minLength={joining ? 8 : undefined} maxLength={128} required /></label>}
      {joining && <label className="check"><input type="checkbox" required /> I confirm that I am 18 or older.</label>}
      <button className="btn btn-primary" disabled={busy}>{busy ? "One moment…" : joining ? "Create account" : recovering ? "Send reset link" : "Log in"}</button>
      {status && <p className={error ? "feedback error" : "feedback"} role={error ? "alert" : "status"}>{status}</p>}
    </form>
    <p className="small muted">{joining || recovering ? <Link href="/login">Back to log in</Link> : <><Link href="/signup">Create an account</Link><span> · </span><Link href="/recover">Forgot password?</Link></>}</p>
  </section></main>;
}

export function AuthCallback() {
  const started = useRef(false);
  const [flow, setFlow] = useState<"checking" | "recovery" | "invite" | "error" | "saved" | null>(null);
  const [invite, setInvite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (started.current || !/(?:^#|&)(?:confirmation_token|recovery_token|invite_token|email_change_token|access_token|error_description)=/.test(window.location.hash)) return;
    started.current = true;
    setFlow("checking");
    handleAuthCallback().then(result => {
      if (result?.type === "recovery") setFlow("recovery");
      else if (result?.type === "invite" && result.token) { setInvite(result.token); setFlow("invite"); }
      else if (result && "user" in result && result.user) window.location.replace("/account");
      else setFlow("error");
    }).catch(() => setFlow("error"));
  }, []);

  if (!flow) return null;
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password"));
    setBusy(true);
    setError("");
    try {
      if (flow === "invite") await acceptInvite(invite, password);
      else {
        const user = await updateUser({ password });
        if (!user.email) {
          setFlow("saved");
          return;
        }
        try {
          await login(user.email, password);
        } catch {
          setFlow("saved");
          return;
        }
      }
      window.location.replace("/account");
    } catch {
      setError("Could not save the password. Check the link or request a new one.");
    } finally { setBusy(false); }
  }
  return <section className="callback" aria-label="Account verification">
    {flow === "checking" ? <p role="status">Checking your account link…</p> : flow === "error" ? <p role="alert">This account link could not be verified. <Link href="/recover">Request a new reset link</Link> or <Link href="/login">go to log in</Link>.</p> : flow === "saved" ? <p role="status">Your password was saved, but automatic sign-in didn’t complete. <a href="/login">Log in with your new password</a>.</p> : <form onSubmit={save} className="stack">
      <strong>{flow === "invite" ? "Accept your NightLink invitation" : "Choose a new password"}</strong>
      <label>New password<input name="password" className="input" type="password" minLength={8} maxLength={128} autoComplete="new-password" required /></label>
      <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save password"}</button>
      {error && <p className="feedback error" role="alert">{error}</p>}
    </form>}
  </section>;
}

export function SignOut() {
  const [error, setError] = useState(false);
  return <><button className="btn" onClick={async () => {
    try { await logout(); window.location.assign("/"); }
    catch { setError(true); }
  }}>Log out</button>{error && <p role="alert">Unable to log out. Try again.</p>}</>;
}
