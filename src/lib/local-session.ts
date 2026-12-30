"use client";

import type {
  Profile,
  ConversationSummary,
  ConversationStatus,
  ChatMessage,
  MessageType,
} from "./types";
import { toE164Indian } from "./phone";

const USERS_KEY = "chat_local_users";
const CURRENT_ID_KEY = "chat_local_current_user_id";
const CONVS_KEY = "chat_local_conversations";
const MSGS_KEY = "chat_local_messages";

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

export function loginLocalUser(phoneDigits: string, displayName?: string): Profile {
  const phone = toE164Indian(phoneDigits);
  const users = getLocalUsers();
  const now = new Date().toISOString();
  const existing = users.find((u) => u.phone === phone);

  if (existing) {
    const updated: Profile = {
      ...existing,
      display_name: displayName?.trim() || existing.display_name || `User ${phoneDigits.slice(-4)}`,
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
    display_name: displayName?.trim() || `User ${phoneDigits.slice(-4)}`,
    avatar_url: null,
    is_onboarded: true,
    last_seen_at: now,
    created_at: now,
  };
  writeJson(USERS_KEY, [...users, created]);
  window.localStorage.setItem(CURRENT_ID_KEY, created.id);
  return created;
}

export function logoutLocalUser() {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(CURRENT_ID_KEY);
}

export function findLocalUserByPhone(e164: string): Profile | null {
  return getLocalUsers().find((u) => u.phone === e164) ?? null;
}

function getAllLocalConvs(): LocalConversationRecord[] {
  return readJson<LocalConversationRecord[]>(CONVS_KEY, []);
}

function getAllLocalMsgs(): LocalMessageRecord[] {
  return readJson<LocalMessageRecord[]>(MSGS_KEY, []);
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
        other_user_phone: other?.phone ?? "",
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

  const created: LocalConversationRecord = {
    id: `conv-${crypto.randomUUID()}`,
    participant_a: pA,
    participant_b: pB,
    status: "pending",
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
