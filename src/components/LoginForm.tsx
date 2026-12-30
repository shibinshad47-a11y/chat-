"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  ArrowRight,
  RotateCcw,
  Lock,
  Loader2,
  CheckCircle2,
  UserRound,
} from "lucide-react";
import { LottaLogo } from "@/components/LottaLogo";
import { SectionNav } from "@/components/SectionNav";
import {
  INDIAN_PHONE_PREFIX,
  sanitizeIndianDigits,
  isValidIndianDigits,
  formatIndianPhone,
} from "@/lib/phone";
import { loginLocalUser } from "@/lib/local-session";

type LoginFormProps = {
  supabaseConfigured?: boolean;
};

export function LoginForm({ supabaseConfigured = true }: LoginFormProps) {
  const router = useRouter();
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [phoneDigits, setPhoneDigits] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const otpInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    if (step === "otp") {
      otpInputRef.current?.focus();
    }
  }, [step]);

  async function handleDirectLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (!isValidIndianDigits(phoneDigits)) {
      setError("Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.");
      return;
    }

    setLoading(true);
    try {
      loginLocalUser(phoneDigits, displayName);
      router.push("/chat");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not log in.");
      setLoading(false);
    }
  }

  async function handleSendOtp(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    setInfo(null);

    if (!isValidIndianDigits(phoneDigits)) {
      setError("Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phoneDigits }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not send OTP. Please try again.");
        return;
      }

      setStep("otp");
      setOtp("");
      setCooldown(data.cooldownSec ?? 30);
      setInfo(`OTP sent to ${formatIndianPhone(`${INDIAN_PHONE_PREFIX}${phoneDigits}`)}.`);
    } catch {
      setError("Network error. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);

    const cleanOtp = otp.replace(/\D/g, "").slice(0, 6);
    if (cleanOtp.length !== 6) {
      setError("Please enter the 6-digit OTP code.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phoneDigits, token: cleanOtp }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Invalid OTP code.");
        return;
      }

      if (data.needsOnboarding) {
        router.push("/onboarding");
      } else {
        router.push("/chat");
      }
      router.refresh();
    } catch {
      setError("Network error verifying OTP. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-[100dvh] flex-col bg-gradient-to-b from-teal-50 via-white to-teal-50/60">
      <SectionNav active="login" showSetupLink={!supabaseConfigured} />
      <main className="flex flex-1 flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-md rounded-3xl border border-teal-100 bg-white p-6 shadow-xl shadow-teal-900/5 sm:p-8">
        <div className="mb-7 text-center">
          <div className="flex justify-center">
            <LottaLogo size="lg" />
          </div>
          <h1 className="mt-5 text-2xl font-bold tracking-tight text-slate-900">
            {!supabaseConfigured
              ? "Login with mobile number"
              : step === "phone"
              ? "Sign in with mobile OTP"
              : "Enter 6-digit OTP"}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            {!supabaseConfigured
              ? "Enter your 10-digit +91 number to join and log in directly."
              : step === "phone"
              ? "Private, fast chat for India. Only +91 numbers."
              : `We sent a verification code to ${formatIndianPhone(`${INDIAN_PHONE_PREFIX}${phoneDigits}`)}`}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
          >
            {error}
          </div>
        )}

        {info && !error && (
          <div className="mb-4 flex items-center gap-2 rounded-2xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-600" />
            <span>{info}</span>
          </div>
        )}

        {!supabaseConfigured ? (
          <form onSubmit={handleDirectLogin} className="space-y-4">
            <div>
              <label
                htmlFor="phone-input"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
              >
                Indian Mobile Number
              </label>
              <div className="flex items-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/60 transition focus-within:border-teal-500 focus-within:bg-white focus-within:ring-4 focus-within:ring-teal-500/10">
                <div className="flex shrink-0 items-center gap-1.5 border-r border-slate-200 bg-teal-50/70 px-3.5 py-3.5 text-sm font-semibold text-teal-900 select-none">
                  <span aria-hidden="true">🇮🇳</span>
                  <span>{INDIAN_PHONE_PREFIX}</span>
                </div>
                <input
                  id="phone-input"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  placeholder="98765 43210"
                  maxLength={10}
                  value={phoneDigits}
                  onChange={(e) => {
                    setError(null);
                    setPhoneDigits(sanitizeIndianDigits(e.target.value));
                  }}
                  className="w-full bg-transparent px-4 py-3.5 text-base font-medium tracking-wider text-slate-900 outline-none placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400"
                  required
                />
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                Use a 10-digit number starting with 6, 7, 8, or 9.
              </p>
            </div>

            <div>
              <label
                htmlFor="name-input"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
              >
                Your Name (Optional)
              </label>
              <div className="flex items-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/60 transition focus-within:border-teal-500 focus-within:bg-white focus-within:ring-4 focus-within:ring-teal-500/10">
                <UserRound className="ml-3.5 h-4 w-4 shrink-0 text-slate-400" />
                <input
                  id="name-input"
                  type="text"
                  maxLength={40}
                  placeholder="e.g. Aarav"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full bg-transparent px-3 py-3 text-sm text-slate-900 outline-none placeholder:text-slate-400"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || phoneDigits.length !== 10}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-teal-600 px-5 py-3.5 text-sm font-semibold text-white shadow-sm shadow-teal-700/20 transition hover:bg-teal-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-teal-300"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Joining…
                </>
              ) : (
                <>
                  Login & Join Chat
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        ) : step === "phone" ? (
          <form onSubmit={handleSendOtp} className="space-y-4">
            <div>
              <label
                htmlFor="phone-input"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
              >
                Indian Mobile Number
              </label>
              <div className="flex items-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/60 transition focus-within:border-teal-500 focus-within:bg-white focus-within:ring-4 focus-within:ring-teal-500/10">
                <div className="flex shrink-0 items-center gap-1.5 border-r border-slate-200 bg-teal-50/70 px-3.5 py-3.5 text-sm font-semibold text-teal-900 select-none">
                  <span aria-hidden="true">🇮🇳</span>
                  <span>{INDIAN_PHONE_PREFIX}</span>
                </div>
                <input
                  id="phone-input"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  placeholder="98765 43210"
                  maxLength={10}
                  value={phoneDigits}
                  onChange={(e) => {
                    setError(null);
                    setPhoneDigits(sanitizeIndianDigits(e.target.value));
                  }}
                  className="w-full bg-transparent px-4 py-3.5 text-base font-medium tracking-wider text-slate-900 outline-none placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400"
                  required
                />
              </div>
              <p className="mt-1.5 text-xs text-slate-500">
                Use a 10-digit number starting with 6, 7, 8, or 9.
              </p>
            </div>

            <button
              type="submit"
              disabled={loading || phoneDigits.length !== 10}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-teal-600 px-5 py-3.5 text-sm font-semibold text-white shadow-sm shadow-teal-700/20 transition hover:bg-teal-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-teal-300"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Sending OTP…
                </>
              ) : (
                <>
                  Send OTP
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="space-y-4">
            <div>
              <label
                htmlFor="otp-input"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
              >
                Verification Code
              </label>
              <input
                ref={otpInputRef}
                id="otp-input"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="• • • • • •"
                maxLength={6}
                value={otp}
                onChange={(e) => {
                  setError(null);
                  setOtp(e.target.value.replace(/\D/g, "").slice(0, 6));
                }}
                className="w-full rounded-2xl border border-slate-200 bg-slate-50/60 px-4 py-3.5 text-center text-2xl font-bold tracking-[0.55em] text-slate-900 outline-none transition placeholder:tracking-[0.3em] placeholder:text-slate-300 focus:border-teal-500 focus:bg-white focus:ring-4 focus:ring-teal-500/10"
                required
              />
            </div>

            <button
              type="submit"
              disabled={loading || otp.length !== 6}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-teal-600 px-5 py-3.5 text-sm font-semibold text-white shadow-sm shadow-teal-700/20 transition hover:bg-teal-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-teal-300"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Verifying…
                </>
              ) : (
                <>
                  Verify & Continue
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>

            <div className="flex items-center justify-between pt-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setStep("phone");
                  setOtp("");
                  setError(null);
                  setInfo(null);
                }}
                className="font-medium text-slate-600 hover:text-teal-700"
              >
                Change number
              </button>

              <button
                type="button"
                disabled={cooldown > 0 || loading}
                onClick={() => handleSendOtp()}
                className="inline-flex items-center gap-1 font-semibold text-teal-700 hover:text-teal-800 disabled:cursor-not-allowed disabled:text-slate-400"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend OTP"}
              </button>
            </div>
          </form>
        )}

        <div className="mt-7 flex items-start gap-2.5 rounded-2xl border border-teal-100 bg-teal-50/60 p-3.5 text-xs text-teal-900">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
          <p className="leading-relaxed">
            <strong>Your privacy stays yours.</strong> Chat never shows a public user directory
            and protects every message with database Row Level Security.
          </p>
        </div>

        <p className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
          <Lock className="h-3 w-3" />
          {supabaseConfigured
            ? "Test OTP mode enabled via Supabase Phone Auth"
            : "Local direct login active until Supabase .env.local is added"}
        </p>
      </div>
      </main>
    </div>
  );
}
