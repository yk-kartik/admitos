"use client";

import { LogIn, LogOut, UserRound, UserRoundPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import type { AuthenticatedIdentity } from "@/lib/auth";
import { useState } from "react";

type AccountNavigationProps = {
  activePath: string;
  onNavigate?: () => void;
  variant: "sidebar" | "topbar";
  initialUser: AuthenticatedIdentity | null;
};

function returnPath(path: string): string {
  return path.startsWith("/") && !path.startsWith("//") ? path : "/profile";
}

export function AccountNavigation({ activePath, onNavigate, variant, initialUser }: AccountNavigationProps) {
  const session = authClient.useSession();
  const router = useRouter();
  const [signedOut, setSignedOut] = useState(false);
  const user = !signedOut ? (session.data?.user ?? (session.isPending ? initialUser : null)) : null;
  const destination = encodeURIComponent(returnPath(activePath));
  const signInHref = `/sign-in?returnTo=${destination}`;
  const signUpHref = `/sign-in?mode=sign-up&returnTo=${destination}`;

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
      <button
        className="account-sign-out"
        type="button"
        aria-label="Sign out"
        title="Sign out"
        onClick={async () => {
          await authClient.signOut();
          setSignedOut(true);
          router.replace("/");
          router.refresh();
        }}
      >
        <LogOut size={15} aria-hidden="true" />
        <span>Sign out</span>
      </button>
    </div>
  );
}