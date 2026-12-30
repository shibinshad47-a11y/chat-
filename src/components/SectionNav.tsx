"use client";

import Link from "next/link";
import { LogIn, MessageCircle } from "lucide-react";
import { LottaLogo } from "@/components/LottaLogo";

type SectionNavProps = {
  active: "login" | "chat";
  showSetupLink?: boolean;
};

export function SectionNav({ active, showSetupLink = false }: SectionNavProps) {
  return (
    <nav
      aria-label="Primary sections"
      className="flex shrink-0 items-center justify-between border-b border-teal-100 bg-white px-4 py-2.5 sm:px-6"
    >
      <Link href="/chat" className="shrink-0">
        <LottaLogo size="sm" />
      </Link>

      <div className="flex items-center gap-1.5 rounded-2xl bg-teal-50/80 p-1">
        <Link
          href="/login"
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition sm:px-4 sm:text-sm ${
            active === "login"
              ? "bg-teal-600 text-white shadow-sm shadow-teal-700/20"
              : "text-teal-800 hover:bg-white/80"
          }`}
        >
          <LogIn className="h-3.5 w-3.5" />
          <span>1. Login</span>
        </Link>
        <Link
          href="/chat"
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition sm:px-4 sm:text-sm ${
            active === "chat"
              ? "bg-teal-600 text-white shadow-sm shadow-teal-700/20"
              : "text-teal-800 hover:bg-white/80"
          }`}
        >
          <MessageCircle className="h-3.5 w-3.5" />
          <span>2. Chat</span>
        </Link>
      </div>

      {showSetupLink ? (
        <Link
          href="/setup"
          className="hidden rounded-xl border border-teal-200 px-3 py-1.5 text-xs font-semibold text-teal-800 transition hover:bg-teal-50 sm:inline-flex"
        >
          Supabase Setup
        </Link>
      ) : (
        <div className="hidden w-24 sm:block" aria-hidden="true" />
      )}
    </nav>
  );
}
