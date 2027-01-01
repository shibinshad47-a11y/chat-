import { NextResponse } from "next/server";
import { getSupabasePublicEnv } from "@/lib/supabase/env";

export async function GET() {
  const { isConfigured } = getSupabasePublicEnv();
  return NextResponse.json({
    ok: true,
    service: "lotta-chat",
    databaseConfigured: isConfigured,
    timestamp: new Date().toISOString(),
  });
}
