import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { LoginForm } from "@/components/LoginForm";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  return <LoginForm supabaseConfigured={getSupabasePublicEnv().isConfigured} />;
}
