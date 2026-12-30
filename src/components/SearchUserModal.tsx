"use client";

import { useState, useEffect } from "react";
import {
  X,
  Search,
  MessageCircle,
  Loader2,
  Copy,
  Check,
  Share2,
  ShieldAlert,
  UserPlus,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { findLocalUserByPhone } from "@/lib/local-session";
import { Avatar } from "@/components/Avatar";
import {
  INDIAN_PHONE_PREFIX,
  sanitizeIndianDigits,
  isValidIndianDigits,
  toE164Indian,
  formatIndianPhone,
  buildInviteMessage,
  buildInviteUrl,
} from "@/lib/phone";
import type { SearchUserResult } from "@/lib/types";

type SearchUserModalProps = {
  open: boolean;
  onClose: () => void;
  currentUserPhone: string;
  currentUserName: string;
  onStartChat: (targetUser: SearchUserResult) => Promise<void>;
  supabaseConfigured?: boolean;
};

export function SearchUserModal({
  open,
  onClose,
  currentUserPhone,
  currentUserName,
  onStartChat,
  supabaseConfigured = true,
}: SearchUserModalProps) {
  const [digits, setDigits] = useState("");
  const [loading, setLoading] = useState(false);
  const [startingChat, setStartingChat] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SearchUserResult | null>(null);
  const [searchedPhone, setSearchedPhone] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);
    setSearchedPhone(null);

    if (!isValidIndianDigits(digits)) {
      setError("Enter a full 10-digit Indian mobile number starting with 6, 7, 8, or 9.");
      return;
    }

    const e164 = toE164Indian(digits);
    if (currentUserPhone && e164 === currentUserPhone) {
      setError("That is your own mobile number.");
      return;
    }

    if (!supabaseConfigured) {
      const localMatch = findLocalUserByPhone(e164);
      setSearchedPhone(e164);
      setResult(
        localMatch
          ? {
              id: localMatch.id,
              phone: localMatch.phone,
              display_name: localMatch.display_name,
              avatar_url: localMatch.avatar_url,
            }
          : null
      );
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error: rpcError } = await supabase.rpc("search_user_by_phone", {
        p_phone: e164,
      });

      if (rpcError) {
        setError(rpcError.message || "Search failed. Please try again.");
        return;
      }

      const found = Array.isArray(data) ? (data[0] as SearchUserResult | undefined) : undefined;
      setSearchedPhone(e164);
      setResult(found ?? null);
    } catch {
      setError("Network error while searching. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleChatClick() {
    if (!result) return;
    setStartingChat(true);
    setError(null);
    try {
      await onStartChat(result);
      setDigits("");
      setResult(null);
      setSearchedPhone(null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open chat.");
    } finally {
      setStartingChat(false);
    }
  }

  async function handleCopyInvite() {
    const inviteUrl = buildInviteUrl();
    const message = buildInviteMessage(currentUserName, window.location.origin);
    try {
      await navigator.clipboard.writeText(`${message}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt("Copy this invite link:", inviteUrl);
    }
  }

  const inviteMsg = buildInviteMessage(currentUserName);
  const waHref = searchedPhone
    ? `https://wa.me/${searchedPhone.replace("+", "")}?text=${encodeURIComponent(inviteMsg)}`
    : "#";
  const smsHref = searchedPhone
    ? `sms:${searchedPhone}?body=${encodeURIComponent(inviteMsg)}`
    : "#";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="search-user-title"
        className="w-full max-w-md rounded-3xl border border-teal-100 bg-white p-6 shadow-2xl shadow-teal-950/15"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="search-user-title" className="text-lg font-bold text-slate-900">
              Find someone on Chat
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Type a full 10-digit Indian mobile number to check if they&apos;re registered.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close search"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSearch} className="mt-5 space-y-3">
          <div className="flex items-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/70 transition focus-within:border-teal-500 focus-within:bg-white focus-within:ring-4 focus-within:ring-teal-500/10">
            <span className="border-r border-slate-200 bg-teal-50/70 px-3.5 py-3 text-sm font-semibold text-teal-900 select-none">
              {INDIAN_PHONE_PREFIX}
            </span>
            <input
              type="tel"
              inputMode="numeric"
              placeholder="9876543210"
              maxLength={10}
              value={digits}
              onChange={(e) => {
                setError(null);
                setResult(null);
                setSearchedPhone(null);
                setDigits(sanitizeIndianDigits(e.target.value));
              }}
              className="w-full bg-transparent px-3.5 py-3 text-sm font-medium tracking-wider text-slate-900 outline-none placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400"
              autoFocus
            />
          </div>

          <button
            type="submit"
            disabled={loading || digits.length !== 10}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-teal-700 disabled:cursor-not-allowed disabled:bg-teal-300"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Searching…
              </>
            ) : (
              <>
                <Search className="h-4 w-4" />
                Search Number
              </>
            )}
          </button>
        </form>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-700">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {result && (
          <div className="mt-5 flex items-center justify-between gap-3 rounded-2xl border border-teal-100 bg-teal-50/60 p-3.5">
            <div className="flex min-w-0 items-center gap-3">
              <Avatar
                src={result.avatar_url}
                name={result.display_name}
                phone={result.phone}
                size="md"
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-slate-900">
                  {result.display_name || "Chat User"}
                </p>
                <p className="truncate text-xs text-slate-600">
                  {formatIndianPhone(result.phone)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleChatClick}
              disabled={startingChat}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-teal-700 disabled:bg-teal-300"
            >
              {startingChat ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <MessageCircle className="h-3.5 w-3.5" />
              )}
              Chat
            </button>
          </div>
        )}

        {searchedPhone && !result && !loading && !error && (
          <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50/80 p-4 text-center">
            <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-teal-100 text-teal-700">
              <UserPlus className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold text-slate-900">
              Not on Chat yet
            </p>
            <p className="mt-1 text-xs text-slate-600">
              {formatIndianPhone(searchedPhone)} is not registered. Send them an invite link!
            </p>
            <div className="mt-3.5 grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={handleCopyInvite}
                className="flex flex-col items-center gap-1 rounded-xl border border-teal-200 bg-white px-2 py-2.5 text-[11px] font-semibold text-teal-800 transition hover:bg-teal-50"
              >
                {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                {copied ? "Copied!" : "Copy link"}
              </button>
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-col items-center gap-1 rounded-xl border border-emerald-200 bg-white px-2 py-2.5 text-[11px] font-semibold text-emerald-800 transition hover:bg-emerald-50"
              >
                <Share2 className="h-4 w-4" />
                WhatsApp
              </a>
              <a
                href={smsHref}
                className="flex flex-col items-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-2.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100"
              >
                <MessageCircle className="h-4 w-4" />
                SMS
              </a>
            </div>
          </div>
        )}

        <p className="mt-4 text-center text-[11px] text-slate-400">
          For privacy, searches are limited to 15 per hour and exact numbers only.
        </p>
      </div>
    </div>
  );
}
