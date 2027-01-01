export type Profile = {
  id: string;
  phone: string;
  display_name: string;
  username?: string | null;
  bio?: string;
  avatar_url: string | null;
  discoverable_by_phone?: boolean;
  show_phone_number?: boolean;
  is_onboarded: boolean;
  last_seen_at: string;
  created_at: string;
};

export type ConversationStatus = "pending" | "accepted" | "blocked";
export type MessageType = "text" | "image" | "voice";

export type FriendshipStatus =
  | "none"
  | "pending_sent"
  | "pending_received"
  | "accepted"
  | "rejected";

export type FriendRequestItem = {
  id: string;
  sender_id: string;
  receiver_id: string;
  status: "pending" | "accepted" | "rejected";
  created_at: string;
  updated_at: string;
  direction: "sent" | "received";
  other_user_id: string;
  other_user_name: string;
  other_user_username: string | null;
  other_user_avatar_url: string | null;
  other_user_bio: string;
  other_user_phone: string | null;
  other_user_last_seen_at: string;
  other_user_is_online: boolean;
};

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
  phone: string | null;
  phone_visible: boolean;
  display_name: string;
  username: string | null;
  bio: string;
  avatar_url: string | null;
  last_seen_at: string;
  is_online: boolean;
  friendship_id: string | null;
  friendship_status: FriendshipStatus;
  conversation_id: string | null;
  can_message: boolean;
};
