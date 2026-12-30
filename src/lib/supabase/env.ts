export function getSupabasePublicEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "";

  const isPlaceholder =
    !url ||
    !anonKey ||
    url.includes("YOUR_PROJECT_ID") ||
    anonKey.includes("YOUR_SUPABASE_ANON");

  return {
    url,
    anonKey,
    isConfigured: !isPlaceholder && url.startsWith("http"),
  };
}
