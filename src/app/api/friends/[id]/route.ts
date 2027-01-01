import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getSupabasePublicEnv } from "@/lib/supabase/env";

const actionSchema = z.object({
  action: z.enum(["accept", "reject"]),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!getSupabasePublicEnv().isConfigured) {
    return NextResponse.json(
      { error: "Database is not configured." },
      { status: 503 }
    );
  }

  const { id } = await context.params;
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid friend request ID." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Action must be 'accept' or 'reject'." },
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

    const { data, error } = await supabase.rpc("respond_friend_request", {
      p_request_id: id,
      p_action: parsed.data.action,
    });

    if (error) {
      return NextResponse.json(
        { error: error.message || "Could not update friend request." },
        { status: 400 }
      );
    }

    return NextResponse.json({ ok: true, request: data });
  } catch {
    return NextResponse.json(
      { error: "Server error updating friend request." },
      { status: 500 }
    );
  }
}
