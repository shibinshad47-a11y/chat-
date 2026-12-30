export type Profile = {
  id: string;
  phone: string;
  display_name: string;
  avatar_url: string | null;
  is_onboarded: boolean;
  last_seen_at: string;
  created_at: string;
};

export type ConversationStatus = "pending" | "accepted" | "blocked";
export type MessageType = "text" | "image" | "voice";

export type ConversationSummary = {
  id: string;
  status: ConversationStatus;
  initiated_by: string;
  blocked_by: string | null;
  last_message_text: string | null;
  last_message_type: MessageType | null;
  last_message_at: string | null;
  created_at: string;
  unread_count: number;
  other_user_id: string;
  other_user_phone: string;
  other_user_name: string;
  other_user_avatar_url: string | null;
  other_user_last_seen_at: string;
};

export type ChatMessage = {
  id: string;
  conversation_id: string;
  sender_id: string;
  type: MessageType;
  body: string | null;
  media_path: string | null;
  media_duration_sec: number | null;
  read_at: string | null;
  created_at: string;
  signed_url?: string | null;
};

export type SearchUserResult = {
  id: string;
  phone: string;
  display_name: string;
  avatar_url: string | null;
};
