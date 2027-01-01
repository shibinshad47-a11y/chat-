"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  LogOut,
  ArrowLeft,
  Send,
  Smile,
  Image as ImageIcon,
  Camera,
  Mic,
  Check,
  CheckCheck,
  ShieldBan,
  ShieldCheck,
  Loader2,
  MessageSquarePlus,
  UserCog,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  getLocalCurrentUser,
  getLocalConversations,
  getOrCreateLocalConversation,
  respondLocalConversation,
  getLocalMessages,
  sendLocalMessage,
  markLocalRead,
  logoutLocalUser,
  getLocalFriendRequests,
  respondLocalFriendRequest,
} from "@/lib/local-session";
import { Avatar } from "@/components/Avatar";
import { LottaLogo } from "@/components/LottaLogo";
import { SectionNav } from "@/components/SectionNav";
import { SearchUserModal } from "@/components/SearchUserModal";
import { EmojiPicker } from "@/components/EmojiPicker";
import { VoiceRecorder } from "@/components/VoiceRecorder";
import { VoiceMessagePlayer } from "@/components/VoiceMessagePlayer";
import { CameraModal } from "@/components/CameraModal";
import { formatChatTime, formatMessageClock, formatLastSeen } from "@/lib/format";
import { formatIndianPhone } from "@/lib/phone";
import type {
  Profile,
  ConversationSummary,
  ChatMessage,
  SearchUserResult,
  FriendRequestItem,
} from "@/lib/types";

type ChatWorkspaceProps = {
  currentUser: Profile;
  supabaseConfigured?: boolean;
};

export function ChatWorkspace({ currentUser: initialUser, supabaseConfigured = true }: ChatWorkspaceProps) {
  const router = useRouter();
  const supabase = useMemo(
    () => (supabaseConfigured ? createClient() : null),
    [supabaseConfigured]
  );

  const [currentUser, setCurrentUser] = useState<Profile>(initialUser);
  const isLocalSignedIn = supabaseConfigured || Boolean(currentUser.phone);

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [friendRequests, setFriendRequests] = useState<FriendRequestItem[]>([]);
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [activeTab, setActiveTab] = useState<"chats" | "requests">("chats");
  const [activeConvId, setActiveConvId] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [errorToast, setErrorToast] = useState<string | null>(null);

  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [searchOpen, setSearchOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [safetyBusy, setSafetyBusy] = useState(false);

  const galleryInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const activeConvIdRef = useRef<string | null>(null);
  const signedUrlCacheRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    activeConvIdRef.current = activeConvId;
  }, [activeConvId]);

  const showError = useCallback((msg: string) => {
    setErrorToast(msg);
    window.setTimeout(() => {
      setErrorToast((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  const resolveSignedUrl = useCallback(
    async (path: string | null): Promise<string | null> => {
      if (!path || !supabase) return null;
      const cached = signedUrlCacheRef.current.get(path);
      if (cached) return cached;
      const { data, error } = await supabase.storage
        .from("chat-media")
        .createSignedUrl(path, 60 * 60);
      if (error || !data?.signedUrl) return null;
      signedUrlCacheRef.current.set(path, data.signedUrl);
      return data.signedUrl;
    },
    [supabase]
  );

  const loadConversations = useCallback(async () => {
    if (!supabase) {
      const localUser = getLocalCurrentUser();
      if (localUser) {
        setCurrentUser(localUser);
        setConversations(getLocalConversations(localUser.id));
        setFriendRequests(getLocalFriendRequests(localUser.id));
      } else {
        setConversations([]);
        setFriendRequests([]);
      }
      setLoadingConvs(false);
      return;
    }
    const { data, error } = await supabase.rpc("get_my_conversations");
    if (error) {
      showError("Could not load chats.");
      setLoadingConvs(false);
      return;
    }
    const rows = ((data as ConversationSummary[]) ?? []).map((row) => ({
      ...row,
      unread_count: Number(row.unread_count ?? 0),
    }));
    setConversations(rows);
    setLoadingConvs(false);

    const { data: frData } = await supabase.rpc("get_my_friend_requests");
    if (Array.isArray(frData)) {
      setFriendRequests(frData as FriendRequestItem[]);
    }
  }, [supabase, showError]);

  const markConversationRead = useCallback(
    async (convId: string) => {
      if (!supabase) {
        const localUser = getLocalCurrentUser();
        if (localUser) {
          markLocalRead(convId, localUser.id);
          setConversations((prev) =>
            prev.map((c) => (c.id === convId ? { ...c, unread_count: 0 } : c))
          );
        }
        return;
      }
      await supabase.rpc("mark_conversation_read", { p_conversation_id: convId });
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, unread_count: 0 } : c))
      );
    },
    [supabase]
  );

  const loadMessages = useCallback(
    async (convId: string) => {
      if (!supabase) {
        setMessages(getLocalMessages(convId));
        setLoadingMsgs(false);
        await markConversationRead(convId);
        return;
      }
      setLoadingMsgs(true);
      const { data, error } = await supabase
        .from("messages")
        .select("*")
        .eq("conversation_id", convId)
        .order("created_at", { ascending: true });

      if (error) {
        showError("Could not load messages.");
        setLoadingMsgs(false);
        return;
      }

      const raw = (data as ChatMessage[]) ?? [];
      const hydrated = await Promise.all(
        raw.map(async (m) => ({
          ...m,
          signed_url: m.media_path ? await resolveSignedUrl(m.media_path) : null,
        }))
      );
      setMessages(hydrated);
      setLoadingMsgs(false);
      await markConversationRead(convId);
    },
    [supabase, resolveSignedUrl, markConversationRead, showError]
  );

  // Initial chat list load
  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  // Load messages when active conversation changes
  useEffect(() => {
    if (!activeConvId) {
      setMessages([]);
      return;
    }
    setEmojiOpen(false);
    setRecording(false);
    loadMessages(activeConvId);
  }, [activeConvId, loadMessages]);

  // Auto-scroll to newest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, activeConvId]);

  // Live cross-tab sync for local mode (before Supabase .env.local is added)
  useEffect(() => {
    if (supabase) return;
    const onStorage = () => {
      loadConversations();
      if (activeConvIdRef.current) {
        setMessages(getLocalMessages(activeConvIdRef.current));
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [supabase, loadConversations]);

  // Real-time presence (online status) + heartbeat last_seen_at
  useEffect(() => {
    if (!supabase) return;
    const channel = supabase.channel("lotta-online", {
      config: { presence: { key: currentUser.id } },
    });

    channel
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState();
        setOnlineUserIds(new Set(Object.keys(state)));
      })
      .subscribe(async (status: string) => {
        if (status === "SUBSCRIBED") {
          await channel.track({ online_at: new Date().toISOString() });
        }
      });

    const updateLastSeen = () => {
      supabase
        .from("profiles")
        .update({ last_seen_at: new Date().toISOString() })
        .eq("id", currentUser.id)
        .then(() => {});
    };
    updateLastSeen();
    const hb = window.setInterval(updateLastSeen, 60000);

    return () => {
      window.clearInterval(hb);
      supabase.removeChannel(channel);
    };
  }, [supabase, currentUser.id]);

  // Real-time messages & conversations updates
  useEffect(() => {
    if (!supabase) return;
    const channel = supabase
      .channel(`lotta-db-${currentUser.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "conversations" },
        () => {
          loadConversations();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "friend_requests" },
        () => {
          loadConversations();
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages" },
        async (payload: { new: Record<string, unknown> }) => {
          const incoming = payload.new as unknown as ChatMessage;
          loadConversations();

          if (incoming.conversation_id === activeConvIdRef.current) {
            const signedUrl = incoming.media_path
              ? await resolveSignedUrl(incoming.media_path)
              : null;
            setMessages((prev) => {
              if (prev.some((m) => m.id === incoming.id)) return prev;
              return [...prev, { ...incoming, signed_url: signedUrl }];
            });
            if (incoming.sender_id !== currentUser.id) {
              await markConversationRead(incoming.conversation_id);
            }
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "messages" },
        (payload: { new: Record<string, unknown> }) => {
          const updated = payload.new as unknown as ChatMessage;
          if (updated.conversation_id === activeConvIdRef.current) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === updated.id ? { ...m, read_at: updated.read_at } : m
              )
            );
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, currentUser.id, loadConversations, resolveSignedUrl, markConversationRead]);

  const activeConv = conversations.find((c) => c.id === activeConvId) ?? null;

  const incomingRequests = conversations.filter(
    (c) => c.status === "pending" && c.initiated_by !== currentUser.id
  );
  const incomingFriendRequests = friendRequests.filter(
    (f) => f.direction === "received" && f.status === "pending"
  );
  const totalIncomingBadges = incomingRequests.length + incomingFriendRequests.length;
  const mainChats = conversations.filter(
    (c) => !(c.status === "pending" && c.initiated_by !== currentUser.id)
  );
  const visibleList = activeTab === "chats" ? mainChats : incomingRequests;

  async function handleFriendRequestAction(requestId: string, action: "accept" | "reject") {
    setSafetyBusy(true);
    try {
      if (!supabase) {
        respondLocalFriendRequest(requestId, currentUser.id, action);
        await loadConversations();
        if (action === "accept") setActiveTab("chats");
        return;
      }
      const res = await fetch(`/api/friends/${requestId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        showError(data.error || `Could not ${action} friend request.`);
        return;
      }
      await loadConversations();
      if (action === "accept") setActiveTab("chats");
    } catch {
      showError(`Network error trying to ${action} friend request.`);
    } finally {
      setSafetyBusy(false);
    }
  }

  async function handleStartChat(targetUser: SearchUserResult) {
    if (!supabase) {
      const localUser = getLocalCurrentUser();
      if (!localUser) {
        router.push("/login");
        return;
      }
      const convId = getOrCreateLocalConversation(localUser.id, targetUser.id);
      await loadConversations();
      setActiveTab("chats");
      setActiveConvId(convId);
      return;
    }
    const { data, error } = await supabase.rpc("get_or_create_conversation", {
      p_target_user_id: targetUser.id,
    });
    if (error || !data) {
      throw new Error(error?.message || "Could not start chat.");
    }
    const convId = data as string;
    await loadConversations();
    setActiveTab("chats");
    setActiveConvId(convId);
  }

  async function handleSafetyAction(action: "accept" | "block" | "unblock") {
    if (!activeConv) return;
    if (!supabase) {
      respondLocalConversation(activeConv.id, currentUser.id, action);
      await loadConversations();
      if (action === "accept") setActiveTab("chats");
      return;
    }
    setSafetyBusy(true);
    try {
      const { error } = await supabase.rpc("respond_to_conversation", {
        p_conversation_id: activeConv.id,
        p_action: action,
      });
      if (error) {
        showError(error.message || `Could not ${action} chat.`);
        return;
      }
      await loadConversations();
      if (action === "accept") {
        setActiveTab("chats");
      }
    } finally {
      setSafetyBusy(false);
    }
  }

  async function handleSendText(e?: React.FormEvent) {
    e?.preventDefault();
    if (!activeConv || !draft.trim() || sending) return;
    const text = draft.trim();
    if (!supabase) {
      sendLocalMessage(activeConv.id, currentUser.id, text, "text");
      setDraft("");
      setEmojiOpen(false);
      setMessages(getLocalMessages(activeConv.id));
      await loadConversations();
      return;
    }
    setDraft("");
    setEmojiOpen(false);
    setSending(true);

    try {
      const { error } = await supabase.from("messages").insert({
        conversation_id: activeConv.id,
        sender_id: currentUser.id,
        type: "text",
        body: text,
      });
      if (error) {
        setDraft(text);
        showError(error.message || "Could not send message.");
      }
    } finally {
      setSending(false);
    }
  }

  async function uploadAndSendImage(file: File) {
    if (!activeConv) return;
    if (!supabase) {
      const reader = new FileReader();
      reader.onload = async () => {
        if (typeof reader.result === "string") {
          sendLocalMessage(activeConv.id, currentUser.id, null, "image", reader.result);
          setMessages(getLocalMessages(activeConv.id));
          await loadConversations();
        }
      };
      reader.readAsDataURL(file);
      return;
    }
    if (!file.type.startsWith("image/")) {
      showError("Please choose an image file.");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      showError("Image must be under 15 MB.");
      return;
    }

    setUploadingMedia(true);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const storagePath = `${activeConv.id}/img-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("chat-media")
        .upload(storagePath, file, { contentType: file.type, upsert: false });

      if (uploadError) {
        showError(`Upload failed: ${uploadError.message}`);
        return;
      }

      const { error: msgError } = await supabase.from("messages").insert({
        conversation_id: activeConv.id,
        sender_id: currentUser.id,
        type: "image",
        body: null,
        media_path: storagePath,
      });

      if (msgError) {
        showError(msgError.message || "Could not send photo.");
      }
    } finally {
      setUploadingMedia(false);
    }
  }

  async function uploadAndSendVoice(blob: Blob, durationSec: number, mimeType: string) {
    if (!activeConv) return;
    if (!supabase) {
      const reader = new FileReader();
      reader.onload = async () => {
        if (typeof reader.result === "string") {
          sendLocalMessage(
            activeConv.id,
            currentUser.id,
            null,
            "voice",
            reader.result,
            durationSec
          );
          setMessages(getLocalMessages(activeConv.id));
          setRecording(false);
          await loadConversations();
        }
      };
      reader.readAsDataURL(blob);
      return;
    }
    setUploadingMedia(true);
    try {
      const ext = mimeType.includes("mp4")
        ? "m4a"
        : mimeType.includes("ogg")
        ? "ogg"
        : "webm";
      const storagePath = `${activeConv.id}/voice-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("chat-media")
        .upload(storagePath, blob, { contentType: mimeType, upsert: false });

      if (uploadError) {
        showError(`Voice upload failed: ${uploadError.message}`);
        return;
      }

      const { error: msgError } = await supabase.from("messages").insert({
        conversation_id: activeConv.id,
        sender_id: currentUser.id,
        type: "voice",
        body: null,
        media_path: storagePath,
        media_duration_sec: durationSec,
      });

      if (msgError) {
        showError(msgError.message || "Could not send voice message.");
      } else {
        setRecording(false);
      }
    } finally {
      setUploadingMedia(false);
    }
  }

  async function handleSignOut() {
    if (!supabase) {
      logoutLocalUser();
      router.push("/login");
      return;
    }
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  const isBlocked = activeConv?.status === "blocked";
  const blockedByMe = isBlocked && activeConv?.blocked_by === currentUser.id;
  const isIncomingPending =
    activeConv?.status === "pending" && activeConv?.initiated_by !== currentUser.id;
  const isOutgoingPending =
    activeConv?.status === "pending" && activeConv?.initiated_by === currentUser.id;

  const canSend = Boolean(activeConv && !isBlocked && !isIncomingPending);

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-white">
      <SectionNav active="chat" showSetupLink={!supabaseConfigured} />
      <div className="flex min-h-0 flex-1 w-full overflow-hidden bg-white">
      {/* Error Toast */}
      {errorToast && (
        <div
          role="alert"
          className="fixed left-1/2 top-4 z-50 flex -translate-x-1/2 items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-800 shadow-lg"
        >
          <span>{errorToast}</span>
          <button
            type="button"
            onClick={() => setErrorToast(null)}
            className="text-rose-500 hover:text-rose-800"
            aria-label="Dismiss error"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Sidebar / Chat List */}
      <aside
        className={`${
          activeConvId ? "hidden md:flex" : "flex"
        } h-full w-full flex-col border-r border-slate-200/80 bg-white md:w-[340px] lg:w-[380px] shrink-0`}
      >
        {/* Top bar */}
        <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <h2 className="text-base font-bold text-slate-900">Chats</h2>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-teal-50 text-teal-700 transition hover:bg-teal-100"
              title="Find user by mobile number"
              aria-label="Search user by mobile number"
            >
              <Search className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => router.push("/onboarding")}
              className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
              title="Edit profile"
              aria-label="Edit profile"
            >
              <UserCog className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Current user mini strip */}
        <div className="flex items-center justify-between border-b border-slate-100 bg-teal-50/40 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <Avatar
              src={currentUser.avatar_url}
              name={currentUser.display_name}
              phone={currentUser.phone}
              size="sm"
              online={true}
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900">
                {currentUser.display_name || "You"}
              </p>
              <p className="truncate text-[11px] text-slate-500">
                {currentUser.phone
                  ? formatIndianPhone(currentUser.phone)
                  : "Not logged in yet"}
              </p>
            </div>
          </div>
          {isLocalSignedIn ? (
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-teal-700"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              New Chat
            </button>
          ) : (
            <button
              type="button"
              onClick={() => router.push("/login")}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-teal-700"
            >
              Log in
            </button>
          )}
        </div>

        {/* Chats / Requests tabs */}
        <div className="flex border-b border-slate-100 px-3 pt-2">
          <button
            type="button"
            onClick={() => setActiveTab("chats")}
            className={`flex-1 border-b-2 pb-2.5 text-xs font-bold uppercase tracking-wide transition ${
              activeTab === "chats"
                ? "border-teal-600 text-teal-800"
                : "border-transparent text-slate-400 hover:text-slate-700"
            }`}
          >
            Chats ({mainChats.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("requests")}
            className={`flex flex-1 items-center justify-center gap-1.5 border-b-2 pb-2.5 text-xs font-bold uppercase tracking-wide transition ${
              activeTab === "requests"
                ? "border-teal-600 text-teal-800"
                : "border-transparent text-slate-400 hover:text-slate-700"
            }`}
          >
            <span>Requests</span>
            {totalIncomingBadges > 0 && (
              <span className="rounded-full bg-teal-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {totalIncomingBadges}
              </span>
            )}
          </button>
        </div>

        {/* List body */}
        <div className="lotta-scroll flex-1 overflow-y-auto">
          {activeTab === "requests" && friendRequests.length > 0 && (
            <div className="border-b border-slate-100 bg-teal-50/30 p-3">
              <p className="mb-2 px-1 text-[10px] font-bold uppercase tracking-wider text-teal-800">
                Friend Requests
              </p>
              <ul className="space-y-2">
                {friendRequests.map((fr) => (
                  <li
                    key={fr.id}
                    className="rounded-2xl border border-teal-100 bg-white p-3 shadow-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <Avatar
                        src={fr.other_user_avatar_url}
                        name={fr.other_user_name}
                        phone={fr.other_user_phone ?? undefined}
                        size="sm"
                        online={fr.other_user_is_online}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-slate-900">
                          {fr.other_user_name || "Chat User"}
                        </p>
                        {fr.other_user_username && (
                          <p className="truncate text-[11px] text-teal-700">
                            @{fr.other_user_username}
                          </p>
                        )}
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          fr.status === "accepted"
                            ? "bg-emerald-100 text-emerald-700"
                            : fr.status === "rejected"
                            ? "bg-rose-100 text-rose-700"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {fr.status === "accepted"
                          ? "Friends"
                          : fr.status === "rejected"
                          ? "Rejected"
                          : fr.direction === "sent"
                          ? "Pending"
                          : "New"}
                      </span>
                    </div>
                    {fr.direction === "received" && fr.status === "pending" && (
                      <div className="mt-2.5 flex gap-2">
                        <button
                          type="button"
                          disabled={safetyBusy}
                          onClick={() => handleFriendRequestAction(fr.id, "accept")}
                          className="flex-1 rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          disabled={safetyBusy}
                          onClick={() => handleFriendRequestAction(fr.id, "reject")}
                          className="flex-1 rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {loadingConvs ? (
            <div className="flex h-40 items-center justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-teal-600" />
            </div>
          ) : visibleList.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-600">
                <Search className="h-6 w-6" />
              </div>
              <p className="text-sm font-semibold text-slate-800">
                {activeTab === "chats" ? "No chats yet" : "No chat requests"}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                {activeTab === "chats"
                  ? "Search by a full 10-digit Indian mobile number to start chatting or send an invite link."
                  : "New requests from people who find your number will appear here so you can accept or block them."}
              </p>
              {activeTab === "chats" && (
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-teal-700"
                >
                  <Search className="h-3.5 w-3.5" />
                  Search by number
                </button>
              )}
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {visibleList.map((conv) => {
                const isSelected = conv.id === activeConvId;
                const isOnline = onlineUserIds.has(conv.other_user_id);
                return (
                  <li key={conv.id}>
                    <button
                      type="button"
                      onClick={() => setActiveConvId(conv.id)}
                      className={`flex w-full items-center gap-3 px-4 py-3.5 text-left transition ${
                        isSelected ? "bg-teal-50/90" : "hover:bg-slate-50"
                      }`}
                    >
                      <Avatar
                        src={conv.other_user_avatar_url}
                        name={conv.other_user_name}
                        phone={conv.other_user_phone}
                        size="md"
                        online={isOnline}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {conv.other_user_name || formatIndianPhone(conv.other_user_phone)}
                          </p>
                          <span className="shrink-0 text-[11px] text-slate-400">
                            {formatChatTime(conv.last_message_at || conv.created_at)}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center justify-between gap-2">
                          <p className="truncate text-xs text-slate-500">
                            {conv.status === "blocked" ? (
                              <span className="text-rose-500">Blocked</span>
                            ) : conv.last_message_type === "image" ? (
                              "Photo"
                            ) : conv.last_message_type === "voice" ? (
                              "Voice message"
                            ) : (
                              conv.last_message_text || "Say hi on Chat"
                            )}
                          </p>
                          {conv.unread_count > 0 && (
                            <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-teal-600 px-1.5 text-[10px] font-bold text-white">
                              {conv.unread_count > 99 ? "99+" : conv.unread_count}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>

      {/* Main Chat Pane */}
      <main
        className={`${
          activeConvId ? "flex" : "hidden md:flex"
        } h-full flex-1 flex-col bg-gradient-to-b from-teal-50/35 to-slate-50/60`}
      >
        {!activeConv ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <LottaLogo size="lg" />
            <h2 className="mt-6 text-xl font-bold text-slate-900">
              Private chat for India
            </h2>
            <p className="mt-2 max-w-sm text-sm text-slate-600">
              Select a conversation from the left, or search a full 10-digit +91 mobile
              number to start a new real-time chat.
            </p>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="mt-6 inline-flex items-center gap-2 rounded-2xl bg-teal-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-700"
            >
              <Search className="h-4 w-4" />
              Find someone by number
            </button>
          </div>
        ) : (
          <>
            {/* Active chat header */}
            <header className="flex items-center justify-between border-b border-slate-200/80 bg-white px-3 py-3 sm:px-5">
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveConvId(null)}
                  className="rounded-full p-2 text-slate-600 hover:bg-slate-100 md:hidden"
                  aria-label="Back to chat list"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setProfileOpen(true)}
                  className="flex min-w-0 items-center gap-2.5 rounded-xl p-1 text-left transition hover:bg-slate-50"
                  title="View profile"
                >
                  <Avatar
                    src={activeConv.other_user_avatar_url}
                    name={activeConv.other_user_name}
                    phone={activeConv.other_user_phone}
                    size="md"
                    online={onlineUserIds.has(activeConv.other_user_id)}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900 sm:text-base">
                      {activeConv.other_user_name ||
                        formatIndianPhone(activeConv.other_user_phone)}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {onlineUserIds.has(activeConv.other_user_id) ? (
                        <span className="font-medium text-emerald-600">Online</span>
                      ) : (
                        formatLastSeen(activeConv.other_user_last_seen_at)
                      )}
                    </p>
                  </div>
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {isBlocked ? (
                  blockedByMe && (
                    <button
                      type="button"
                      disabled={safetyBusy}
                      onClick={() => handleSafetyAction("unblock")}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 transition hover:bg-teal-100 disabled:opacity-50"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Unblock
                    </button>
                  )
                ) : (
                  <button
                    type="button"
                    disabled={safetyBusy}
                    onClick={() => handleSafetyAction("block")}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                    title="Block user"
                  >
                    <ShieldBan className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Block</span>
                  </button>
                )}
              </div>
            </header>

            {/* Incoming chat request safety banner */}
            {isIncomingPending && (
              <div className="flex flex-col items-start justify-between gap-3 border-b border-amber-200 bg-amber-50 px-4 py-3 sm:flex-row sm:items-center">
                <div>
                  <p className="text-sm font-bold text-amber-950">New chat request</p>
                  <p className="text-xs text-amber-800">
                    {activeConv.other_user_name || formatIndianPhone(activeConv.other_user_phone)}{" "}
                    wants to chat with you. Accept to reply, or block to stop messages.
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={safetyBusy}
                    onClick={() => handleSafetyAction("block")}
                    className="rounded-xl border border-rose-200 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                  >
                    Block
                  </button>
                  <button
                    type="button"
                    disabled={safetyBusy}
                    onClick={() => handleSafetyAction("accept")}
                    className="rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
                  >
                    Accept Chat
                  </button>
                </div>
              </div>
            )}

            {isOutgoingPending && (
              <div className="border-b border-teal-100 bg-teal-50/80 px-4 py-2 text-center text-xs font-medium text-teal-800">
                Chat request sent — waiting for{" "}
                {activeConv.other_user_name || "this user"} to accept.
              </div>
            )}

            {isBlocked && (
              <div className="border-b border-rose-200 bg-rose-50 px-4 py-2.5 text-center text-xs font-medium text-rose-700">
                {blockedByMe
                  ? "You blocked this user. Unblock to resume chatting."
                  : "This conversation is blocked."}
              </div>
            )}

            {/* Message stream */}
            <div className="lotta-scroll flex-1 overflow-y-auto px-3 py-4 sm:px-6">
              {loadingMsgs ? (
                <div className="flex h-40 items-center justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-teal-600" />
                </div>
              ) : messages.length === 0 ? (
                <div className="flex h-full items-center justify-center">
                  <p className="rounded-2xl border border-teal-100 bg-white/80 px-4 py-2.5 text-xs font-medium text-slate-500">
                    No messages yet. Say hello to start the conversation!
                  </p>
                </div>
              ) : (
                <div className="mx-auto flex max-w-3xl flex-col gap-2">
                  {messages.map((msg) => {
                    const isMine = msg.sender_id === currentUser.id;
                    return (
                      <div
                        key={msg.id}
                        className={`flex ${isMine ? "justify-end" : "justify-start"}`}
                      >
                        <div
                          className={`max-w-[82%] rounded-2xl px-3.5 py-2 shadow-xs sm:max-w-[70%] ${
                            isMine
                              ? "rounded-br-md bg-teal-600 text-white"
                              : "rounded-bl-md border border-slate-100 bg-white text-slate-900"
                          }`}
                        >
                          {msg.type === "image" && msg.signed_url ? (
                            <button
                              type="button"
                              onClick={() => setLightboxUrl(msg.signed_url ?? null)}
                              className="block overflow-hidden rounded-xl focus:outline-none"
                            >
                              <img
                                src={msg.signed_url}
                                alt="Shared photo"
                                className="max-h-72 w-full rounded-xl object-cover"
                              />
                            </button>
                          ) : msg.type === "image" ? (
                            <p className="text-xs italic opacity-75">Loading photo…</p>
                          ) : msg.type === "voice" && msg.signed_url ? (
                            <VoiceMessagePlayer
                              src={msg.signed_url}
                              durationSec={msg.media_duration_sec}
                              isMine={isMine}
                            />
                          ) : msg.type === "voice" ? (
                            <p className="text-xs italic opacity-75">Loading voice note…</p>
                          ) : (
                            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                              {msg.body}
                            </p>
                          )}

                          <div
                            className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                              isMine ? "text-teal-50/90" : "text-slate-400"
                            }`}
                          >
                            <span>{formatMessageClock(msg.created_at)}</span>
                            {isMine &&
                              (msg.read_at ? (
                                <CheckCheck
                                  className="h-3.5 w-3.5 text-teal-100"
                                  aria-label="Read"
                                />
                              ) : (
                                <Check className="h-3.5 w-3.5 text-teal-200/80" aria-label="Sent" />
                              ))}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  <div ref={messagesEndRef} />
                </div>
              )}
            </div>

            {/* Composer */}
            <footer className="relative border-t border-slate-200/80 bg-white px-3 py-2.5 sm:px-5">
              {emojiOpen && canSend && (
                <div className="absolute bottom-[calc(100%+8px)] left-3 z-20 sm:left-5">
                  <EmojiPicker
                    onSelect={(emoji) => setDraft((prev) => `${prev}${emoji}`)}
                  />
                </div>
              )}

              {!canSend ? (
                <p className="py-2 text-center text-xs text-slate-400">
                  {isIncomingPending
                    ? "Accept the chat request above to reply."
                    : "Messaging is disabled for this blocked chat."}
                </p>
              ) : recording ? (
                <div className="mx-auto flex max-w-3xl items-center">
                  <VoiceRecorder
                    onSend={uploadAndSendVoice}
                    onCancel={() => setRecording(false)}
                    onError={showError}
                  />
                </div>
              ) : (
                <form
                  onSubmit={handleSendText}
                  className="mx-auto flex max-w-3xl items-center gap-1.5 sm:gap-2"
                >
                  <button
                    type="button"
                    onClick={() => setEmojiOpen((o) => !o)}
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition ${
                      emojiOpen
                        ? "bg-teal-100 text-teal-800"
                        : "text-slate-500 hover:bg-teal-50 hover:text-teal-700"
                    }`}
                    aria-label="Insert emoji"
                  >
                    <Smile className="h-5 w-5" />
                  </button>

                  <button
                    type="button"
                    disabled={uploadingMedia}
                    onClick={() => galleryInputRef.current?.click()}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-500 transition hover:bg-teal-50 hover:text-teal-700 disabled:opacity-40"
                    aria-label="Send photo from gallery"
                    title="Gallery photo"
                  >
                    <ImageIcon className="h-5 w-5" />
                  </button>
                  <input
                    ref={galleryInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) uploadAndSendImage(file);
                    }}
                  />

                  <button
                    type="button"
                    disabled={uploadingMedia}
                    onClick={() => setCameraOpen(true)}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-500 transition hover:bg-teal-50 hover:text-teal-700 disabled:opacity-40"
                    aria-label="Take a camera photo"
                    title="Camera photo"
                  >
                    <Camera className="h-5 w-5" />
                  </button>

                  <input
                    type="text"
                    placeholder={uploadingMedia ? "Uploading media…" : "Type a message…"}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    disabled={uploadingMedia}
                    className="min-w-0 flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-teal-500 focus:bg-white focus:ring-4 focus:ring-teal-500/10"
                  />

                  {draft.trim() ? (
                    <button
                      type="submit"
                      disabled={sending || uploadingMedia}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-teal-600 text-white shadow-sm transition hover:bg-teal-700 active:scale-95 disabled:bg-teal-300"
                      aria-label="Send message"
                    >
                      {sending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={uploadingMedia}
                      onClick={() => setRecording(true)}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-teal-50 text-teal-700 transition hover:bg-teal-100 disabled:opacity-40"
                      aria-label="Record voice message"
                      title="Voice message"
                    >
                      {uploadingMedia ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Mic className="h-5 w-5" />
                      )}
                    </button>
                  )}
                </form>
              )}
            </footer>
          </>
        )}
      </main>

      {/* Modals */}
      <SearchUserModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        currentUserId={currentUser.id}
        currentUserPhone={currentUser.phone}
        currentUserName={currentUser.display_name}
        onStartChat={handleStartChat}
        onFriendChange={loadConversations}
        supabaseConfigured={supabaseConfigured}
      />

      <CameraModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={uploadAndSendImage}
      />

      {profileOpen && activeConv && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setProfileOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="User profile"
            className="w-full max-w-sm rounded-3xl border border-teal-100 bg-white p-6 text-center shadow-2xl"
          >
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setProfileOpen(false)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close profile"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex flex-col items-center">
              <Avatar
                src={activeConv.other_user_avatar_url}
                name={activeConv.other_user_name}
                phone={activeConv.other_user_phone}
                size="xl"
                online={onlineUserIds.has(activeConv.other_user_id)}
              />
              <h3 className="mt-4 text-lg font-bold text-slate-900">
                {activeConv.other_user_name || "Chat User"}
              </h3>
              <p className="mt-0.5 text-sm font-medium text-teal-700">
                {formatIndianPhone(activeConv.other_user_phone)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {onlineUserIds.has(activeConv.other_user_id)
                  ? "Online now"
                  : formatLastSeen(activeConv.other_user_last_seen_at)}
              </p>
            </div>
            <div className="mt-6 flex gap-2">
              <button
                type="button"
                onClick={() => setProfileOpen(false)}
                className="flex-1 rounded-2xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-700"
              >
                Back to Chat
              </button>
              {isBlocked ? (
                blockedByMe && (
                  <button
                    type="button"
                    disabled={safetyBusy}
                    onClick={async () => {
                      await handleSafetyAction("unblock");
                      setProfileOpen(false);
                    }}
                    className="rounded-2xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-sm font-semibold text-teal-800 hover:bg-teal-100 disabled:opacity-50"
                  >
                    Unblock
                  </button>
                )
              ) : (
                <button
                  type="button"
                  disabled={safetyBusy}
                  onClick={async () => {
                    await handleSafetyAction("block");
                    setProfileOpen(false);
                  }}
                  className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                >
                  Block
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute right-4 top-4 rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
            aria-label="Close photo preview"
          >
            <X className="h-6 w-6" />
          </button>
          <img
            src={lightboxUrl}
            alt="Full size photo"
            className="max-h-[90dvh] max-w-[92vw] rounded-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
      </div>
    </div>
  );
}
