import { redirect } from "next/navigation";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  if (!getSupabasePublicEnv().isConfigured) {
    redirect("/login");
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
    .select("is_onboarded, display_name")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile?.is_onboarded || !profile?.display_name?.trim()) {
    redirect("/onboarding");
  }

  redirect("/chat");
}
