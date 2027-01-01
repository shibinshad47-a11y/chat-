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
  UserCheck,
  Clock,
  Lock,
} from "lucide-react";
import {
  searchLocalUserByPhone,
  sendLocalFriendRequest,
  respondLocalFriendRequest,
} from "@/lib/local-session";
import { Avatar } from "@/components/Avatar";
import { formatLastSeen } from "@/lib/format";
import {
  normalizeIndianPhoneInput,
  formatIndianPhone,
  buildInviteMessage,
  buildInviteUrl,
} from "@/lib/phone";
import type { SearchUserResult } from "@/lib/types";

type SearchUserModalProps = {
  open: boolean;
  onClose: () => void;
  currentUserId: string;
  currentUserPhone: string;
  currentUserName: string;
  onStartChat: (targetUser: SearchUserResult) => Promise<void>;
  onFriendChange?: () => void;
  supabaseConfigured?: boolean;
};

export function SearchUserModal({
  open,
  onClose,
  currentUserId,
  currentUserPhone,
  currentUserName,
  onStartChat,
  onFriendChange,
  supabaseConfigured = true,
}: SearchUserModalProps) {
  const [phoneInput, setPhoneInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [startingChat, setStartingChat] = useState(false);
  const [friendBusy, setFriendBusy] = useState(false);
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

    const normalized = normalizeIndianPhoneInput(phoneInput);
    if (!normalized.isValid) {
      setError(normalized.error);
      return;
    }

    if (currentUserPhone && normalized.e164 === currentUserPhone) {
      setError("That is your own mobile number.");
      return;
    }

    if (!supabaseConfigured) {
      try {
        const res = searchLocalUserByPhone(normalized.e164, currentUserId);
        setSearchedPhone(res.searchedPhone);
        setResult(res.user);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Search failed.");
      }
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(
        `/api/users/search?phone=${encodeURIComponent(normalized.e164)}`,
        { cache: "no-store" }
      );
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Search failed. Please try again.");
        return;
      }

      setSearchedPhone(data.searchedPhone ?? normalized.e164);
      setResult((data.user as SearchUserResult | null) ?? null);
    } catch {
      setError("Network error while searching. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSendFriendRequest() {
    if (!result) return;
    setFriendBusy(true);
    setError(null);
    try {
      if (!supabaseConfigured) {
        const created = sendLocalFriendRequest(currentUserId, result.id);
        setResult({
          ...result,
          friendship_id: created.id,
          friendship_status: "pending_sent",
        });
        onFriendChange?.();
        return;
      }

      const res = await fetch("/api/friends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUserId: result.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not send friend request.");
        return;
      }
      setResult({
        ...result,
        friendship_id: data.request?.id ?? result.friendship_id,
        friendship_status: "pending_sent",
      });
      onFriendChange?.();
    } catch {
      setError("Network error sending friend request.");
    } finally {
      setFriendBusy(false);
    }
  }

  async function handleRespondFriendRequest(action: "accept" | "reject") {
    if (!result?.friendship_id) return;
    setFriendBusy(true);
    setError(null);
    try {
      if (!supabaseConfigured) {
        respondLocalFriendRequest(result.friendship_id, currentUserId, action);
        setResult({
          ...result,
          friendship_status: action === "accept" ? "accepted" : "rejected",
          can_message: action === "accept" ? true : result.can_message,
        });
        onFriendChange?.();
        return;
      }

      const res = await fetch(`/api/friends/${result.friendship_id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || `Could not ${action} friend request.`);
        return;
      }
      setResult({
        ...result,
        friendship_status: action === "accept" ? "accepted" : "rejected",
        can_message: action === "accept" ? true : result.can_message,
      });
      onFriendChange?.();
    } catch {
      setError(`Network error while trying to ${action} request.`);
    } finally {
      setFriendBusy(false);
    }
  }

  async function handleChatClick() {
    if (!result) return;
    setStartingChat(true);
    setError(null);
    try {
      await onStartChat(result);
      setPhoneInput("");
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
      await navigator.clipboard.writeText(message);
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
              Enter an Indian mobile number with or without <span className="font-semibold">+91</span>.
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
            <span className="border-r border-slate-200 bg-teal-50/70 px-3 py-3 text-xs font-bold text-teal-900 select-none">
              IN
            </span>
            <input
              type="tel"
              inputMode="tel"
              placeholder="+91 98765 43210 or 9876543210"
              maxLength={20}
              value={phoneInput}
              onChange={(e) => {
                setError(null);
                setResult(null);
                setSearchedPhone(null);
                setPhoneInput(e.target.value);
              }}
              className="w-full bg-transparent px-3.5 py-3 text-sm font-medium tracking-wide text-slate-900 outline-none placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400"
              autoFocus
            />
          </div>

          <button
            type="submit"
            disabled={loading || !phoneInput.trim()}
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
                Search
              </>
            )}
          </button>
        </form>

        {error && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-700"
          >
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {result && (
          <div className="mt-5 rounded-2xl border border-teal-100 bg-teal-50/60 p-4">
            <div className="flex items-start gap-3">
              <Avatar
                src={result.avatar_url}
                name={result.display_name}
                phone={result.phone ?? undefined}
                size="lg"
                online={result.is_online}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-base font-bold text-slate-900">
                    {result.display_name || "Chat User"}
                  </p>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      result.is_online
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-slate-200/80 text-slate-600"
                    }`}
                  >
                    {result.is_online ? "Online" : "Offline"}
                  </span>
                </div>

                {result.username && (
                  <p className="truncate text-xs font-medium text-teal-700">
                    @{result.username}
                  </p>
                )}

                <p className="mt-1 flex items-center gap-1 text-xs text-slate-600">
                  {result.phone_visible && result.phone ? (
                    <span>{formatIndianPhone(result.phone)}</span>
                  ) : (
                    <>
                      <Lock className="h-3 w-3 text-slate-400" />
                      <span className="italic text-slate-500">Phone hidden by privacy</span>
                    </>
                  )}
                </p>

                {!result.is_online && (
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {formatLastSeen(result.last_seen_at)}
                  </p>
                )}

                {result.bio?.trim() && (
                  <p className="mt-2 rounded-xl bg-white/80 px-2.5 py-1.5 text-xs leading-relaxed text-slate-700">
                    {result.bio}
                  </p>
                )}
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              {result.friendship_status === "accepted" ? (
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-100 px-3 py-2 text-xs font-semibold text-emerald-800">
                  <UserCheck className="h-3.5 w-3.5" />
                  Friends
                </span>
              ) : result.friendship_status === "pending_sent" ? (
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-amber-100 px-3 py-2 text-xs font-semibold text-amber-800">
                  <Clock className="h-3.5 w-3.5" />
                  Request Pending
                </span>
              ) : result.friendship_status === "pending_received" ? (
                <>
                  <button
                    type="button"
                    disabled={friendBusy}
                    onClick={() => handleRespondFriendRequest("accept")}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-teal-700 disabled:opacity-50"
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    Accept Request
                  </button>
                  <button
                    type="button"
                    disabled={friendBusy}
                    onClick={() => handleRespondFriendRequest("reject")}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
                  >
                    Reject
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={friendBusy}
                  onClick={handleSendFriendRequest}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-teal-300 bg-white px-3.5 py-2 text-xs font-semibold text-teal-800 transition hover:bg-teal-50 disabled:opacity-50"
                >
                  {friendBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <UserPlus className="h-3.5 w-3.5" />
                  )}
                  {result.friendship_status === "rejected" ? "Send Request Again" : "Add Friend"}
                </button>
              )}

              <button
                type="button"
                onClick={handleChatClick}
                disabled={startingChat}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-teal-700 disabled:bg-teal-300"
              >
                {startingChat ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <MessageCircle className="h-3.5 w-3.5" />
                )}
                {result.can_message ? "Message" : "Send Chat Request"}
              </button>
            </div>
          </div>
        )}

        {searchedPhone && !result && !loading && !error && (
          <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50/80 p-4 text-center">
            <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-teal-100 text-teal-700">
              <UserPlus className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold text-slate-900">
              No discoverable account found
            </p>
            <p className="mt-1 text-xs text-slate-600">
              {formatIndianPhone(searchedPhone)} is not registered or has phone discovery turned off.
            </p>
            <div className="mt-3.5 grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={handleCopyInvite}
                className="flex flex-col items-center gap-1 rounded-xl border border-teal-200 bg-white px-2 py-2.5 text-[11px] font-semibold text-teal-800 transition hover:bg-teal-50"
              >
                {copied ? (
                  <Check className="h-4 w-4 text-emerald-600" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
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
          For privacy, searches are limited to 15 per hour and respect each user&apos;s discovery settings.
        </p>
      </div>
    </div>
  );
}
