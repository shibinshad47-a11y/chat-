"use client";

import type {
  Profile,
  ConversationSummary,
  ConversationStatus,
  ChatMessage,
  MessageType,
  FriendRequestItem,
  SearchUserResult,
} from "./types";
import { normalizeIndianPhoneInput } from "./phone";

const USERS_KEY = "chat_local_users";
const CURRENT_ID_KEY = "chat_local_current_user_id";
const CONVS_KEY = "chat_local_conversations";
const MSGS_KEY = "chat_local_messages";
const FRIEND_REQS_KEY = "chat_local_friend_requests";
const SEARCH_LOG_KEY = "chat_local_search_log";

type LocalConversationRecord = {
  id: string;
  participant_a: string;
  participant_b: string;
  status: ConversationStatus;
  initiated_by: string;
  blocked_by: string | null;
  last_message_text: string | null;
  last_message_type: MessageType | null;
  last_message_at: string | null;
  created_at: string;
};

type LocalFriendRequestRecord = {
  id: string;
  sender_id: string;
  receiver_id: string;
  status: "pending" | "accepted" | "rejected";
  created_at: string;
  updated_at: string;
};

type LocalMessageRecord = ChatMessage;

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(key, JSON.stringify(value));
}

export function getLocalUsers(): Profile[] {
  return readJson<Profile[]>(USERS_KEY, []);
}

export function getLocalCurrentUser(): Profile | null {
  if (typeof window === "undefined") return null;
  const id = window.localStorage.getItem(CURRENT_ID_KEY);
  if (!id) return null;
  return getLocalUsers().find((u) => u.id === id) ?? null;
}

export function loginLocalUser(phoneInput: string, displayName?: string): Profile {
  const normalized = normalizeIndianPhoneInput(phoneInput);
  if (!normalized.isValid) {
    throw new Error(normalized.error);
  }
  const phone = normalized.e164;
  const users = getLocalUsers();
  const now = new Date().toISOString();
  const existing = users.find((u) => u.phone === phone);

  if (existing) {
    const updated: Profile = {
      ...existing,
      display_name:
        displayName?.trim() || existing.display_name || `User ${normalized.digits.slice(-4)}`,
      username: existing.username ?? `user_${normalized.digits.slice(-4)}`,
      bio: existing.bio ?? "",
      discoverable_by_phone: existing.discoverable_by_phone ?? true,
      show_phone_number: existing.show_phone_number ?? true,
      last_seen_at: now,
      is_onboarded: true,
    };
    writeJson(
      USERS_KEY,
      users.map((u) => (u.id === existing.id ? updated : u))
    );
    window.localStorage.setItem(CURRENT_ID_KEY, updated.id);
    return updated;
  }

  const created: Profile = {
    id: `local-${crypto.randomUUID()}`,
    phone,
    display_name: displayName?.trim() || `User ${normalized.digits.slice(-4)}`,
    username: `user_${normalized.digits.slice(-4)}`,
    bio: "",
    avatar_url: null,
    discoverable_by_phone: true,
    show_phone_number: true,
    is_onboarded: true,
    last_seen_at: now,
    created_at: now,
  };
  writeJson(USERS_KEY, [...users, created]);
  window.localStorage.setItem(CURRENT_ID_KEY, created.id);
  return created;
}

export function updateLocalProfile(
  userId: string,
  patch: Partial<Pick<Profile, "display_name" | "username" | "bio" | "discoverable_by_phone" | "show_phone_number" | "avatar_url">>
): Profile {
  const users = getLocalUsers();
  const target = users.find((u) => u.id === userId);
  if (!target) throw new Error("User not found.");

  if (patch.username) {
    const taken = users.some(
      (u) => u.id !== userId && u.username?.toLowerCase() === patch.username?.toLowerCase()
    );
    if (taken) throw new Error("That username is already taken.");
  }

  const updated: Profile = {
    ...target,
    ...patch,
    last_seen_at: new Date().toISOString(),
  };
  writeJson(
    USERS_KEY,
    users.map((u) => (u.id === userId ? updated : u))
  );
  return updated;
}

export function logoutLocalUser() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(CURRENT_ID_KEY);
}

export function findLocalUserByPhone(e164: string): Profile | null {
  return getLocalUsers().find((u) => u.phone === e164) ?? null;
}

function getAllLocalFriendReqs(): LocalFriendRequestRecord[] {
  return readJson<LocalFriendRequestRecord[]>(FRIEND_REQS_KEY, []);
}

function getAllLocalConvs(): LocalConversationRecord[] {
  return readJson<LocalConversationRecord[]>(CONVS_KEY, []);
}

function getAllLocalMsgs(): LocalMessageRecord[] {
  return readJson<LocalMessageRecord[]>(MSGS_KEY, []);
}

export function searchLocalUserByPhone(
  rawPhone: string,
  callerId: string
): { found: boolean; searchedPhone: string; user: SearchUserResult | null } {
  const normalized = normalizeIndianPhoneInput(rawPhone);
  if (!normalized.isValid) {
    throw new Error(normalized.error);
  }

  // Enforce 15 searches per hour per user
  const now = Date.now();
  const oneHourAgo = now - 60 * 60 * 1000;
  const log = readJson<Record<string, number[]>>(SEARCH_LOG_KEY, {});
  const recent = (log[callerId] ?? []).filter((ts) => ts > oneHourAgo);
  if (recent.length >= 15) {
    throw new Error("Search limit reached. Please wait a bit and try again.");
  }
  log[callerId] = [...recent, now];
  writeJson(SEARCH_LOG_KEY, log);

  const match = getLocalUsers().find(
    (u) =>
      u.phone === normalized.e164 &&
      u.id !== callerId &&
      (u.discoverable_by_phone ?? true)
  );

  if (!match) {
    return { found: false, searchedPhone: normalized.e164, user: null };
  }

  const fr = getAllLocalFriendReqs().find(
    (r) =>
      (r.sender_id === callerId && r.receiver_id === match.id) ||
      (r.sender_id === match.id && r.receiver_id === callerId)
  );

  const [pA, pB] = callerId < match.id ? [callerId, match.id] : [match.id, callerId];
  const conv = getAllLocalConvs().find((c) => c.participant_a === pA && c.participant_b === pB);

  const friendshipStatus = !fr
    ? "none"
    : fr.status === "accepted"
    ? "accepted"
    : fr.status === "rejected"
    ? "rejected"
    : fr.sender_id === callerId
    ? "pending_sent"
    : "pending_received";

  const phoneVisible = (match.show_phone_number ?? true) || fr?.status === "accepted";
  const isOnline = now - new Date(match.last_seen_at).getTime() <= 2 * 60 * 1000;

  return {
    found: true,
    searchedPhone: normalized.e164,
    user: {
      id: match.id,
      phone: phoneVisible ? match.phone : null,
      phone_visible: phoneVisible,
      display_name: match.display_name || "Chat User",
      username: match.username ?? null,
      bio: match.bio ?? "",
      avatar_url: match.avatar_url ?? null,
      last_seen_at: match.last_seen_at,
      is_online: isOnline,
      friendship_id: fr?.id ?? null,
      friendship_status: friendshipStatus,
      conversation_id: conv?.id ?? null,
      can_message: conv?.status !== "blocked" && (fr?.status === "accepted" || conv?.status === "accepted"),
    },
  };
}

export function getLocalFriendRequests(userId: string): FriendRequestItem[] {
  const users = getLocalUsers();
  const now = Date.now();
  return getAllLocalFriendReqs()
    .filter((r) => r.sender_id === userId || r.receiver_id === userId)
    .map((r) => {
      const otherId = r.sender_id === userId ? r.receiver_id : r.sender_id;
      const other = users.find((u) => u.id === otherId);
      const showPhone = (other?.show_phone_number ?? true) || r.status === "accepted";
      return {
        id: r.id,
        sender_id: r.sender_id,
        receiver_id: r.receiver_id,
        status: r.status,
        created_at: r.created_at,
        updated_at: r.updated_at,
        direction: (r.sender_id === userId ? "sent" : "received") as "sent" | "received",
        other_user_id: otherId,
        other_user_name: other?.display_name ?? "Chat User",
        other_user_username: other?.username ?? null,
        other_user_avatar_url: other?.avatar_url ?? null,
        other_user_bio: other?.bio ?? "",
        other_user_phone: showPhone ? other?.phone ?? null : null,
        other_user_last_seen_at: other?.last_seen_at ?? r.updated_at,
        other_user_is_online: other
          ? now - new Date(other.last_seen_at).getTime() <= 2 * 60 * 1000
          : false,
      };
    })
    .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime());
}

export function sendLocalFriendRequest(senderId: string, receiverId: string): LocalFriendRequestRecord {
  if (senderId === receiverId) throw new Error("You cannot add yourself.");
  const reqs = getAllLocalFriendReqs();
  const existing = reqs.find(
    (r) =>
      (r.sender_id === senderId && r.receiver_id === receiverId) ||
      (r.sender_id === receiverId && r.receiver_id === senderId)
  );
  const now = new Date().toISOString();

  if (existing) {
    if (existing.status === "pending") {
      throw new Error("A friend request is already pending.");
    }
    if (existing.status === "accepted") {
      throw new Error("You are already friends.");
    }
    const reopened: LocalFriendRequestRecord = {
      ...existing,
      sender_id: senderId,
      receiver_id: receiverId,
      status: "pending",
      updated_at: now,
    };
    writeJson(
      FRIEND_REQS_KEY,
      reqs.map((r) => (r.id === existing.id ? reopened : r))
    );
    return reopened;
  }

  const created: LocalFriendRequestRecord = {
    id: `freq-${crypto.randomUUID()}`,
    sender_id: senderId,
    receiver_id: receiverId,
    status: "pending",
    created_at: now,
    updated_at: now,
  };
  writeJson(FRIEND_REQS_KEY, [...reqs, created]);
  return created;
}

export function respondLocalFriendRequest(
  reqId: string,
  callerId: string,
  action: "accept" | "reject"
): LocalFriendRequestRecord {
  const reqs = getAllLocalFriendReqs();
  const target = reqs.find((r) => r.id === reqId && r.receiver_id === callerId);
  if (!target) throw new Error("Friend request not found.");

  const now = new Date().toISOString();
  const updated: LocalFriendRequestRecord = {
    ...target,
    status: action === "accept" ? "accepted" : "rejected",
    updated_at: now,
  };
  writeJson(
    FRIEND_REQS_KEY,
    reqs.map((r) => (r.id === reqId ? updated : r))
  );

  if (action === "accept") {
    const convId = getOrCreateLocalConversation(target.sender_id, target.receiver_id);
    const convs = getAllLocalConvs();
    writeJson(
      CONVS_KEY,
      convs.map((c) =>
        c.id === convId && c.status !== "blocked" ? { ...c, status: "accepted" } : c
      )
    );
  }
  return updated;
}

export function getLocalConversations(userId: string): ConversationSummary[] {
  const users = getLocalUsers();
  const msgs = getAllLocalMsgs();
  return getAllLocalConvs()
    .filter((c) => c.participant_a === userId || c.participant_b === userId)
    .map((c) => {
      const otherId = c.participant_a === userId ? c.participant_b : c.participant_a;
      const other = users.find((u) => u.id === otherId);
      const unread = msgs.filter(
        (m) => m.conversation_id === c.id && m.sender_id !== userId && !m.read_at
      ).length;
      const showPhone = (other?.show_phone_number ?? true) || c.status === "accepted";
      return {
        id: c.id,
        status: c.status,
        initiated_by: c.initiated_by,
        blocked_by: c.blocked_by,
        last_message_text: c.last_message_text,
        last_message_type: c.last_message_type,
        last_message_at: c.last_message_at,
        created_at: c.created_at,
        unread_count: unread,
        other_user_id: otherId,
        other_user_phone: showPhone ? other?.phone ?? "" : "",
        other_user_name: other?.display_name ?? "Chat User",
        other_user_avatar_url: other?.avatar_url ?? null,
        other_user_last_seen_at: other?.last_seen_at ?? c.created_at,
      };
    })
    .sort((a, b) => {
      const tA = new Date(a.last_message_at || a.created_at).getTime();
      const tB = new Date(b.last_message_at || b.created_at).getTime();
      return tB - tA;
    });
}

export function getOrCreateLocalConversation(callerId: string, targetId: string): string {
  const [pA, pB] = callerId < targetId ? [callerId, targetId] : [targetId, callerId];
  const convs = getAllLocalConvs();
  const existing = convs.find((c) => c.participant_a === pA && c.participant_b === pB);
  if (existing) return existing.id;

  const isFriend = getAllLocalFriendReqs().some(
    (r) =>
      ((r.sender_id === pA && r.receiver_id === pB) ||
        (r.sender_id === pB && r.receiver_id === pA)) &&
      r.status === "accepted"
  );

  const created: LocalConversationRecord = {
    id: `conv-${crypto.randomUUID()}`,
    participant_a: pA,
    participant_b: pB,
    status: isFriend ? "accepted" : "pending",
    initiated_by: callerId,
    blocked_by: null,
    last_message_text: null,
    last_message_type: null,
    last_message_at: null,
    created_at: new Date().toISOString(),
  };
  writeJson(CONVS_KEY, [...convs, created]);
  return created.id;
}

export function respondLocalConversation(
  convId: string,
  callerId: string,
  action: "accept" | "block" | "unblock"
) {
  const convs = getAllLocalConvs();
  writeJson(
    CONVS_KEY,
    convs.map((c) => {
      if (c.id !== convId) return c;
      if (action === "accept") {
        return { ...c, status: "accepted", blocked_by: null };
      }
      if (action === "block") {
        return { ...c, status: "blocked", blocked_by: callerId };
      }
      return { ...c, status: "accepted", blocked_by: null };
    })
  );
}

export function getLocalMessages(convId: string): ChatMessage[] {
  return getAllLocalMsgs()
    .filter((m) => m.conversation_id === convId)
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
}

export function sendLocalMessage(
  convId: string,
  senderId: string,
  text: string | null,
  type: MessageType = "text",
  signedUrl: string | null = null,
  durationSec: number | null = null
): ChatMessage {
  const now = new Date().toISOString();
  const msg: LocalMessageRecord = {
    id: `msg-${crypto.randomUUID()}`,
    conversation_id: convId,
    sender_id: senderId,
    type,
    body: text,
    media_path: signedUrl ? `local-${Date.now()}` : null,
    media_duration_sec: durationSec,
    read_at: null,
    created_at: now,
    signed_url: signedUrl,
  };
  const msgs = getAllLocalMsgs();
  writeJson(MSGS_KEY, [...msgs, msg]);

  const preview =
    type === "image" ? "Photo" : type === "voice" ? "Voice message" : (text ?? "").slice(0, 140);
  const convs = getAllLocalConvs();
  writeJson(
    CONVS_KEY,
    convs.map((c) =>
      c.id === convId
        ? { ...c, last_message_text: preview, last_message_type: type, last_message_at: now }
        : c
    )
  );
  return msg;
}

export function markLocalRead(convId: string, readerId: string) {
  const now = new Date().toISOString();
  const msgs = getAllLocalMsgs();
  let changed = false;
  const next = msgs.map((m) => {
    if (m.conversation_id === convId && m.sender_id !== readerId && !m.read_at) {
      changed = true;
      return { ...m, read_at: now };
    }
    return m;
  });
  if (changed) writeJson(MSGS_KEY, next);
}
