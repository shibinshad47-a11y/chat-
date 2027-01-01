import { NextRequest, NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { normalizeIndianPhoneInput } from "@/lib/phone";
import { checkRateLimit } from "@/lib/rate-limit";
import type { SearchUserResult } from "@/lib/types";

export async function GET(req: NextRequest) {
  if (!getSupabasePublicEnv().isConfigured) {
    return NextResponse.json(
      { error: "Database is not configured. Add Supabase credentials to environment variables." },
      { status: 503 }
    );
  }

  const rawPhone = req.nextUrl.searchParams.get("phone") ?? "";
  const normalized = normalizeIndianPhoneInput(rawPhone);
  if (!normalized.isValid) {
    return NextResponse.json(
      { error: normalized.error },
      { status: 400 }
    );
  }

  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentication required. Please log in to search users." },
        { status: 401 }
      );
    }

    // Server-side burst limit (in addition to DB-enforced 15/hour limit)
    const rate = checkRateLimit(`search:user:${user.id}`, 15, 60 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: `Search limit reached. Please wait ${rate.retryAfterSec}s before searching again.`,
        },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSec) } }
      );
    }

    const { data, error: rpcError } = await supabase.rpc("search_user_by_phone", {
      p_phone: normalized.e164,
    });

    if (rpcError) {
      const msg = rpcError.message || "Search failed.";
      const status = msg.toLowerCase().includes("limit")
        ? 429
        : msg.toLowerCase().includes("not authenticated")
        ? 401
        : msg.toLowerCase().includes("invalid")
        ? 400
        : 500;
      return NextResponse.json({ error: msg }, { status });
    }

    const match = Array.isArray(data) ? (data[0] as SearchUserResult | undefined) : undefined;

    if (!match) {
      return NextResponse.json({
        found: false,
        searchedPhone: normalized.e164,
        user: null,
      });
    }

    return NextResponse.json({
      found: true,
      searchedPhone: normalized.e164,
      user: {
        id: match.id,
        phone: match.phone_visible ? match.phone : null,
        phone_visible: Boolean(match.phone_visible),
        display_name: match.display_name || "Chat User",
        username: match.username ?? null,
        bio: match.bio ?? "",
        avatar_url: match.avatar_url ?? null,
        last_seen_at: match.last_seen_at,
        is_online: Boolean(match.is_online),
        friendship_id: match.friendship_id ?? null,
        friendship_status: match.friendship_status ?? "none",
        conversation_id: match.conversation_id ?? null,
        can_message: Boolean(match.can_message),
      } satisfies SearchUserResult,
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to search right now due to a server error. Please try again." },
      { status: 500 }
    );
  }
}
