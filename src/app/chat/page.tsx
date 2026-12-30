import { redirect } from "next/navigation";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { ChatWorkspace } from "@/components/ChatWorkspace";
import type { Profile } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ChatPage() {
  if (!getSupabasePublicEnv().isConfigured) {
    const setupUser: Profile = {
      id: "setup-pending",
      phone: "",
      display_name: "Not signed in",
      avatar_url: null,
      is_onboarded: false,
      last_seen_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
    };
    return <ChatWorkspace currentUser={setupUser} supabaseConfigured={false} />;
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile || !profile.is_onboarded || !profile.display_name?.trim()) {
    redirect("/onboarding");
  }

  return <ChatWorkspace currentUser={profile as Profile} />;
}
