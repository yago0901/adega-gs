"use client";

import { useRouter } from "next/navigation";
import { signOut } from "@/lib/auth-client";

type SignOutButtonProps = {
  variant?: "icon" | "text";
};

export default function SignOutButton({
  variant = "icon",
}: SignOutButtonProps) {
  const router = useRouter();

  async function handleSignOut() {
    await signOut();
    router.replace("/");
    router.refresh();
  }

  if (variant === "text") {
    return (
      <button
        type="button"
        onClick={handleSignOut}
        className="rounded-xl px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
      >
        Sair
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleSignOut}
      aria-label="Sair"
      className="group relative flex h-10 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 text-slate-700 shadow-sm transition hover:border-emerald-500 hover:text-emerald-700"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-4 w-4"
        aria-hidden
      >
        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
        <polyline points="16 17 21 12 16 7" />
        <line x1="21" y1="12" x2="9" y2="12" />
      </svg>
      <span className="pointer-events-none absolute right-0 top-full z-20 mt-2 whitespace-nowrap rounded-lg bg-[#191a1f] px-2.5 py-1.5 text-xs font-medium text-white opacity-0 shadow-lg transition group-hover:opacity-100">
        Sair
      </span>
    </button>
  );
}
