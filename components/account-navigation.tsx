"use client";

import { LogIn, LogOut, UserRound, UserRoundPlus, Wallet } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { useEffect, useState } from "react";

type AuthUser = { id: string; email: string; name: string };
type AccountNavigationProps = {
  activePath: string;
  onNavigate?: () => void;
  variant: "sidebar" | "topbar";
  initialUser: AuthUser | null;
};

function returnPath(path: string): string {
  return path.startsWith("/") && !path.startsWith("//") ? path : "/profile";
}

export function AccountNavigation({ activePath, onNavigate, variant, initialUser }: AccountNavigationProps) {
  const session = authClient.useSession();
  const router = useRouter();
  const [signedOut, setSignedOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const [walletBalanceFor, setWalletBalanceFor] = useState<{ userId: string; balance: string } | null>(null);
  const user = !signedOut ? (session.data?.user ?? initialUser) : null;
  const userId = user?.id;
  const walletBalance = walletBalanceFor && walletBalanceFor.userId === userId ? walletBalanceFor.balance : null;
  const destination = encodeURIComponent(returnPath(activePath));
  const signInHref = `/sign-in?returnTo=${destination}`;
  const signUpHref = `/sign-in?mode=sign-up&returnTo=${destination}`;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    fetch("/api/money", { credentials: "same-origin", cache: "no-store" })
      .then(async response => { if (!response.ok) return null; const body = await response.json(); return body.data?.balances as Array<{ currency: string; balance_minor: string }> | undefined; })
      .then(balances => { if (cancelled || !balances) return; const minor = balances.find(item => item.currency === "INR")?.balance_minor ?? "0"; setWalletBalanceFor({ userId, balance: new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(minor) / 100) }); })
      .catch(() => { if (!cancelled) setWalletBalanceFor(null); });
    return () => { cancelled = true; };
  }, [userId]);

  if (session.isPending && !user) {
    return <div className={`account-navigation account-navigation-${variant}`} aria-label="Checking account status" />;
  }

  if (!user) {
    return (
      <div className={`account-navigation account-navigation-${variant}`}>
        <Link className="account-sign-in" href={signInHref} onClick={onNavigate} aria-label="Sign in" title="Sign in">
          <LogIn size={16} aria-hidden="true" />
          <span>Sign in</span>
        </Link>
        <Link className="account-create" href={signUpHref} onClick={onNavigate} aria-label="Create account" title="Create account">
          <UserRoundPlus size={16} aria-hidden="true" />
          <span>Create account</span>
        </Link>
      </div>
    );
  }

  return (
    <div className={`account-navigation account-navigation-${variant}`}>
      <Link className="account-current-user" href="/profile" onClick={onNavigate}>
        <UserRound size={16} aria-hidden="true" />
        <span>{user.name || user.email}</span>
      </Link>
      {variant === "topbar" ? <Link className="account-wallet-balance" href="/money" title="Open AdmitOS Wallet"><Wallet size={14} aria-hidden="true" /><span>{walletBalance ?? "Wallet"}</span></Link> : null}
      <button
        className="account-sign-out"
        type="button"
        aria-label="Sign out"
        title="Sign out"
        disabled={signingOut}
        onClick={async () => {
          if (signingOut) return;
          setSigningOut(true);
          setSignOutError("");
          try {
            const result = await authClient.signOut();
            if (result.error) {
              setSignOutError(result.error.message || "Could not sign out. Please try again.");
              return;
            }
            setSignedOut(true);
            router.replace("/");
            router.refresh();
          } catch (error) {
            setSignOutError(error instanceof Error ? error.message : "Could not sign out. Please try again.");
          } finally {
            setSigningOut(false);
          }
        }}
      >
        <LogOut size={15} aria-hidden="true" />
        <span>{signingOut ? "Signing out…" : "Sign out"}</span>
      </button>
      {signOutError ? <p className="account-sign-out-error" role="alert">{signOutError}</p> : null}
    </div>
  );
}
