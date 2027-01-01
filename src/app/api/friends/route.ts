import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getSupabasePublicEnv } from "@/lib/supabase/env";

const sendRequestSchema = z.object({
  targetUserId: z.string().uuid({ message: "Invalid user ID." }),
});

export async function GET() {
  if (!getSupabasePublicEnv().isConfigured) {
    return NextResponse.json(
      { error: "Database is not configured." },
      { status: 503 }
    );
  }

  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const { data, error } = await supabase.rpc("get_my_friend_requests");
    if (error) {
      return NextResponse.json(
        { error: error.message || "Could not load friend requests." },
        { status: 500 }
      );
    }

    return NextResponse.json({ requests: data ?? [] });
  } catch {
    return NextResponse.json(
      { error: "Server error loading friend requests." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  if (!getSupabasePublicEnv().isConfigured) {
    return NextResponse.json(
      { error: "Database is not configured." },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const parsed = sendRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid target user." },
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
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }

    const { data, error } = await supabase.rpc("send_friend_request", {
      p_target_user_id: parsed.data.targetUserId,
    });

    if (error) {
      const msg = error.message || "Could not send friend request.";
      const status = msg.toLowerCase().includes("already") ? 409 : 400;
      return NextResponse.json({ error: msg }, { status });
    }

    return NextResponse.json({ ok: true, request: data }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Server error sending friend request." },
      { status: 500 }
    );
  }
}
