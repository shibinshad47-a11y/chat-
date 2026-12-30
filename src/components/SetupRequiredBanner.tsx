import Link from "next/link";
import { ShieldCheck, Database, KeyRound, MessageCircle } from "lucide-react";
import { LottaLogo } from "./LottaLogo";

export function SetupRequiredBanner() {
  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-gradient-to-b from-teal-50 via-white to-teal-50/50 p-4">
      <div className="w-full max-w-xl rounded-3xl border border-teal-100 bg-white p-6 shadow-xl shadow-teal-900/5 sm:p-8">
        <div className="mb-6">
          <LottaLogo size="md" />
          <h1 className="mt-5 text-2xl font-bold text-slate-900">
            Connect Supabase to start Chat
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            No fake data is used here. Connect your free Supabase project once so login,
            search, real-time chat, photos, and voice messages work for real.
          </p>
        </div>

        <ol className="space-y-4 text-sm text-slate-700">
          <li className="flex gap-3 rounded-2xl border border-slate-100 bg-slate-50/80 p-4">
            <Database className="mt-0.5 h-5 w-5 shrink-0 text-teal-600" />
            <div>
              <p className="font-semibold text-slate-900">1. Create a project & run SQL</p>
              <p className="mt-1 text-slate-600">
                Open <strong>supabase.com</strong> → New Project → <strong>SQL Editor</strong>{" "}
                → paste the contents of{" "}
                <code className="rounded bg-teal-100/70 px-1.5 py-0.5 text-xs font-medium text-teal-900">
                  supabase/schema.sql
                </code>{" "}
                and click <strong>Run</strong>.
              </p>
            </div>
          </li>

          <li className="flex gap-3 rounded-2xl border border-slate-100 bg-slate-50/80 p-4">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-600" />
            <div>
              <p className="font-semibold text-slate-900">2. Enable Phone Auth with test OTP</p>
              <p className="mt-1 text-slate-600">
                Go to <strong>Authentication → Sign In / Providers → Phone</strong>, turn it on,
                and add test numbers like{" "}
                <code className="rounded bg-teal-100/70 px-1.5 py-0.5 text-xs font-medium text-teal-900">
                  +919876543210=123456
                </code>
                .
              </p>
            </div>
          </li>

          <li className="flex gap-3 rounded-2xl border border-slate-100 bg-slate-50/80 p-4">
            <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-teal-600" />
            <div>
              <p className="font-semibold text-slate-900">3. Add keys to .env.local</p>
              <p className="mt-1 text-slate-600">
                Copy{" "}
                <code className="rounded bg-teal-100/70 px-1.5 py-0.5 text-xs font-medium text-teal-900">
                  .env.local.example
                </code>{" "}
                to{" "}
                <code className="rounded bg-teal-100/70 px-1.5 py-0.5 text-xs font-medium text-teal-900">
                  .env.local
                </code>
                , paste your Project URL and anon key, then restart{" "}
                <code className="rounded bg-slate-200 px-1.5 py-0.5 text-xs">npm run dev</code>.
              </p>
            </div>
          </li>
        </ol>

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
          <Link
            href="/chat"
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-teal-600 px-5 py-3 text-sm font-semibold text-white shadow-sm shadow-teal-700/20 transition hover:bg-teal-700"
          >
            <MessageCircle className="h-4 w-4" />
            Open Chats Section
          </Link>
          <Link
            href="/login"
            className="flex items-center justify-center rounded-2xl border border-teal-200 bg-teal-50/60 px-5 py-3 text-sm font-semibold text-teal-800 transition hover:bg-teal-100/70"
          >
            Login Page
          </Link>
        </div>
      </div>
    </main>
  );
}
