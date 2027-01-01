import { redirect } from "next/navigation";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { OnboardingForm } from "@/components/OnboardingForm";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  if (!getSupabasePublicEnv().isConfigured) {
    return (
      <OnboardingForm
        userId="local-pending"
        phone=""
        initialName=""
        initialAvatarUrl={null}
        supabaseConfigured={false}
      />
    );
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
    .select("phone, display_name, username, bio, avatar_url, discoverable_by_phone, show_phone_number")
    .eq("id", user.id)
    .maybeSingle();

  const normalizedPhone =
    profile?.phone ||
    (user.phone?.startsWith("+") ? user.phone : user.phone ? `+${user.phone}` : "");

  return (
    <OnboardingForm
      userId={user.id}
      phone={normalizedPhone}
      initialName={profile?.display_name ?? ""}
      initialUsername={profile?.username ?? ""}
      initialBio={profile?.bio ?? ""}
      initialAvatarUrl={profile?.avatar_url ?? null}
      initialDiscoverableByPhone={profile?.discoverable_by_phone ?? true}
      initialShowPhoneNumber={profile?.show_phone_number ?? true}
      supabaseConfigured={true}
    />
  );
}
