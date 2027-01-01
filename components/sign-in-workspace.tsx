"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PageHeading } from "@/components/ui/page-heading";
import { authClient } from "@/lib/auth-client";
import { TurnstileWidget } from "@/components/turnstile-widget";
import countryCurrency from "@/config/country-currency.json";

type AuthMode = "sign-in" | "sign-up";

function safeReturnPath(requested: string): string {
  if (!requested?.startsWith("/") || requested.startsWith("//")) return "/profile";
  const destination = new URL(requested, "https://admitos.invalid");
  return destination.origin === "https://admitos.invalid"
    ? `${destination.pathname}${destination.search}${destination.hash}`
    : "/profile";
}

type AuthError = {
  code?: string;
  message?: string;
  statusText?: string;
};

function responseMessage(error: AuthError | null | undefined): string {
  return error?.message || error?.statusText || "Authentication is unavailable. Check your connection and try again.";
}

function verificationErrorMessage(error: AuthError | null | undefined): string {
  if (error?.code === "OTP_EXPIRED" || error?.message?.toLowerCase().includes("expired")) {
    return "That code has expired. Request a new code to continue.";
  }
  if (error?.code === "INVALID_OTP" || error?.message?.toLowerCase().includes("invalid")) {
    return "That code is not valid. Check the email and try again.";
  }
  if (error?.code === "TOO_MANY_ATTEMPTS") {
    return "Too many attempts. Request a new code before trying again.";
  }
  return responseMessage(error);
}

export function SignInWorkspace({
  initialMode,
  returnTo,
}: {
  initialMode: AuthMode;
  returnTo: string;
}) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const callbackURL = safeReturnPath(returnTo);
  const router = useRouter();
  const [name, setName] = useState("");
  const [nationality, setNationality] = useState("");
  const countries = countryCurrency as { code: string; name: string; currency: string }[];
  const selectedCountry = countries.find((country) => country.name === nationality);
  const preferredCurrency = selectedCountry?.currency ?? "";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileAttempt, setTurnstileAttempt] = useState(0);
  const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
  const [forgotPassword, setForgotPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [googlePending, setGooglePending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [verificationEmail, setVerificationEmail] = useState<string | null>(null);
  const [verificationType, setVerificationType] = useState<"sign-in" | "email-verification">("email-verification");
  const [otp, setOtp] = useState("");
  const [verificationPending, setVerificationPending] = useState(false);
  const [resendPending, setResendPending] = useState(false);
  const [verificationMessage, setVerificationMessage] = useState<string | null>(null);
  const [verificationSuccess, setVerificationSuccess] = useState(false);
  const session = authClient.useSession();
  const googleSignInEnabled = process.env.NEXT_PUBLIC_GOOGLE_SIGN_IN_ENABLED === "true";

  async function signInWithGoogle() {
    setGooglePending(true);
    setMessage(null);
    try {
      const result = await authClient.signIn.social({
        provider: "google",
        callbackURL,
        errorCallbackURL: (() => {
          const url = new URL(callbackURL, "https://admitos.invalid");
          url.searchParams.set("authError", "google");
          return url.pathname + url.search + url.hash;
        })(),
      });
      if (result.error) {
        setMessage(responseMessage(result.error));
        setGooglePending(false);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Google sign-in is unavailable. Please try again.");
      setGooglePending(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!forgotPassword && turnstileSiteKey && !turnstileToken) {
      setMessage("Complete the security check before continuing.");
      return;
    }
    if (!forgotPassword && mode === "sign-up" && password !== confirmPassword) {
      setMessage("Passwords do not match. Please check both fields.");
      return;
    }
    setPending(true);
    setMessage(null);
    try {
      if (forgotPassword) {
        const result = await authClient.requestPasswordReset({ email: email.trim(), redirectTo: `${window.location.origin}/reset-password` });
        if (result.error) setMessage(responseMessage(result.error));
        else setMessage("If an account exists for that email, a password reset link has been sent.");
        return;
      }
      if (mode === "sign-in") {
        const authPayload = { email: email.trim(), password, callbackURL, turnstileToken } as Parameters<typeof authClient.signIn.email>[0];
        const result = await authClient.signIn.email(authPayload);
        if (result.error) {
          setMessage(responseMessage(result.error));
          return;
        }
        await session.refetch();
        router.replace(callbackURL);
        router.refresh();
        return;
      }
      if (!selectedCountry) { setMessage("Select your nationality from the country list."); return; }
      const authPayload = { name: name.trim(), email, password, callbackURL, turnstileToken, nationality: selectedCountry.name, preferredCurrency } as Parameters<typeof authClient.signUp.email>[0];
      const result = await authClient.signUp.email(authPayload);
      if (result.error) {
        setMessage(responseMessage(result.error));
        return;
      }
      setVerificationType("email-verification");
      setVerificationEmail(email.trim());
      setVerificationMessage("We sent a 6-digit code to your email address.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Authentication is unavailable. Check your connection and try again.");
    } finally {
      setPending(false);
      if (!forgotPassword && turnstileSiteKey) {
        setTurnstileToken("");
        setTurnstileAttempt((value) => value + 1);
      }
    }
  }

  async function verifyOTP(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!verificationEmail) return;
    setVerificationPending(true);
    setVerificationMessage(null);
    setVerificationSuccess(false);
    try {
      const result = verificationType === "sign-in"
        ? await authClient.signIn.emailOtp({ email: verificationEmail, otp: otp.trim(), callbackURL })
        : await authClient.emailOtp.verifyEmail({ email: verificationEmail, otp: otp.trim() });
      if (result.error) {
        setVerificationMessage(verificationErrorMessage(result.error));
        return;
      }
      setVerificationSuccess(true);
      setVerificationMessage("Email verified. Opening your profile…");
      await session.refetch();
      router.replace(callbackURL);
      router.refresh();
    } catch (error) {
      setVerificationMessage(
        verificationErrorMessage(error instanceof Error ? { message: error.message } : null),
      );
    } finally {
      setVerificationPending(false);
    }
  }

  async function resendOTP() {
    if (!verificationEmail) return;
    setResendPending(true);
    setVerificationMessage(null);
    setVerificationSuccess(false);
    try {
      const result = await authClient.emailOtp.sendVerificationOtp({
        email: verificationEmail,
        type: verificationType,
      });
      setVerificationMessage(result.error
        ? verificationErrorMessage(result.error)
        : "A new verification code is on its way.");
    } catch (error) {
      setVerificationMessage(
        verificationErrorMessage(error instanceof Error ? { message: error.message } : null),
      );
    } finally {
      setResendPending(false);
    }
  }

  async function signOut() {
    await authClient.signOut();
    await session.refetch();
  }

  return (
    <div className="workspace-page sign-in-workspace">
      <PageHeading
        eyebrow="ACCOUNT ACCESS"
        title={mode === "sign-in" ? "Sign in" : "Create your account"}
        description="Use your AdmitOS account to access your private student profile."
      />
      <section className="section-card auth-panel">
        {verificationEmail ? (
          <div className="auth-signed-in">
            <h2>Verify your email</h2>
            <p>Enter the 6-digit {verificationType === "sign-in" ? "sign-in" : "verification"} code sent to {verificationEmail}. It expires in 5 minutes.</p>
            <form className="auth-form" onSubmit={verifyOTP}>
              <label>
                Verification code
                <input
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  maxLength={6}
                  minLength={6}
                  pattern="[0-9]{6}"
                  required
                  value={otp}
                  onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))}
                />
              </label>
              {verificationMessage && (
                <p className={verificationSuccess ? "auth-success" : "auth-error"} role="status">
                  {verificationMessage}
                </p>
              )}
              <button className="auth-primary-action" type="submit" disabled={verificationPending || verificationSuccess}>
                {verificationPending ? "Verifying…" : "Verify email"}
              </button>
            </form>
            <button className="auth-secondary-action" type="button" onClick={resendOTP} disabled={resendPending || verificationSuccess}>
              {resendPending ? "Sending…" : "Resend code"}
            </button>
          </div>
        ) : session.data?.user ? (
          <div className="auth-signed-in" role="status">
            <h2>You are signed in</h2>
            <p>{session.data.user.email}</p>
            <Link className="auth-primary-action" href={callbackURL}>Continue</Link>
            <button className="auth-secondary-action" type="button" onClick={signOut}>Sign out</button>
          </div>
        ) : (
          <>
            <div className="auth-mode-switch" role="tablist" aria-label="Account action">
              <button type="button" role="tab" aria-selected={mode === "sign-in"} onClick={() => { setMode("sign-in"); setMessage(null); }}>Sign in</button>
              <button type="button" role="tab" aria-selected={mode === "sign-up"} onClick={() => { setMode("sign-up"); setMessage(null); }}>Create account</button>
            </div>
            {googleSignInEnabled && (
              <>
                <button
                  className="auth-secondary-action auth-google-action"
                  type="button"
                  onClick={signInWithGoogle}
                  disabled={googlePending || pending}
                >
                  <svg className="auth-google-logo" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
                    <path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.1h6.6c3.9-3.6 6.1-8.8 6.1-15Z"/>
                    <path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5.1c-1.8 1.2-4 1.9-6.9 1.9-5.3 0-9.8-3.6-11.4-8.4H5.8v5.3A20 20 0 0 0 24 44Z"/>
                    <path fill="#FBBC05" d="M12.6 27.5a12 12 0 0 1 0-7v-5.3H5.8a20 20 0 0 0 0 17.6l6.8-5.3Z"/>
                    <path fill="#EA4335" d="M24 12.1c3 0 5.7 1 7.8 3.1l5.8-5.8C34.1 6.1 29.5 4 24 4A20 20 0 0 0 5.8 15.2l6.8 5.3C14.2 15.7 18.7 12.1 24 12.1Z"/>
                  </svg>
                  <span>{googlePending ? "Connecting to Google…" : "Continue with Google"}</span>
                </button>
                <div className="auth-divider" role="separator"><span>OR</span></div>
              </>
            )}
            <form className="auth-form" onSubmit={submit}>
              {mode === "sign-up" && (
                <>
                  <label>
                    Name
                    <input autoComplete="name" maxLength={120} required value={name} onChange={(event) => setName(event.target.value)} />
                  </label>
                  <label>
                    Nationality
                    <input autoComplete="country-name" list="admitos-nationality-options" required value={nationality} onChange={(event) => setNationality(event.target.value)} placeholder="Search and select your country" />
                    <datalist id="admitos-nationality-options">
                      {countries.map((country) => <option key={country.code} value={country.name}>{country.currency}</option>)}
                    </datalist>
                    {selectedCountry && <small className="auth-field-hint">Your default display currency will be {preferredCurrency}.</small>}
                  </label>
                </>
              )}
              <label>
                Email
                <input autoComplete="email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
              </label>
              {!forgotPassword && (
                <>
                  <label>
                    Password
                    <span className="auth-password-control">
                      <input autoComplete={mode === "sign-in" ? "current-password" : "new-password"} minLength={8} required type={showPassword ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} />
                      <button className="auth-password-toggle" type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword}>{showPassword ? "Hide" : "Show"}</button>
                    </span>
                  </label>
                  {mode === "sign-up" && (
                    <label>
                      Confirm password
                      <span className="auth-password-control">
                        <input autoComplete="new-password" minLength={8} required type={showConfirmPassword ? "text" : "password"} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} />
                        <button className="auth-password-toggle" type="button" onClick={() => setShowConfirmPassword((visible) => !visible)} aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"} aria-pressed={showConfirmPassword}>{showConfirmPassword ? "Hide" : "Show"}</button>
                      </span>
                    </label>
                  )}
                </>
              )}
              {mode === "sign-in" && <button className="auth-secondary-action" type="button" onClick={() => { setForgotPassword((value) => !value); setMessage(null); }}>{forgotPassword ? "Back to sign in" : "Forgot password?"}</button>}
              {forgotPassword && <p>Enter your account email and we will send a secure reset link if the account exists.</p>}
              {!forgotPassword && turnstileSiteKey && (
                <TurnstileWidget key={turnstileAttempt} siteKey={turnstileSiteKey} onVerify={setTurnstileToken} />
              )}
              {message && <p className="auth-error" role="alert">{message}</p>}
              <button className="auth-primary-action" type="submit" disabled={pending || googlePending}>
                {pending ? "Please wait…" : forgotPassword ? "Send reset link" : mode === "sign-in" ? "Sign in with password" : "Create account"}
              </button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
