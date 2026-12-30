import { redirect } from "next/navigation";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { SetupRequiredBanner } from "@/components/SetupRequiredBanner";
import { OnboardingForm } from "@/components/OnboardingForm";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  if (!getSupabasePublicEnv().isConfigured) {
    return <SetupRequiredBanner />;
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
    .select("phone, display_name, avatar_url, is_onboarded")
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
      initialAvatarUrl={profile?.avatar_url ?? null}
    />
  );
}
