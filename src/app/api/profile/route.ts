import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getSupabasePublicEnv } from "@/lib/supabase/env";

const updateProfileSchema = z.object({
  display_name: z.string().trim().min(2).max(40).optional(),
  username: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_]{3,24}$/, "Username must be 3–24 letters, numbers, or underscores.")
    .nullable()
    .optional(),
  bio: z.string().trim().max(160).optional(),
  discoverable_by_phone: z.boolean().optional(),
  show_phone_number: z.boolean().optional(),
});

export async function GET() {
  if (!getSupabasePublicEnv().isConfigured) {
    return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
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

    const { data, error } = await supabase
      .from("profiles")
      .select(
        "id, phone, display_name, username, bio, avatar_url, discoverable_by_phone, show_phone_number, is_onboarded, last_seen_at, created_at"
      )
      .eq("id", user.id)
      .maybeSingle();

    if (error) {
      return NextResponse.json({ error: "Could not load profile." }, { status: 500 });
    }

    return NextResponse.json({ profile: data });
  } catch {
    return NextResponse.json({ error: "Server error loading profile." }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  if (!getSupabasePublicEnv().isConfigured) {
    return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid profile fields." },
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

    const updates: Record<string, unknown> = {
      last_seen_at: new Date().toISOString(),
    };
    if (parsed.data.display_name !== undefined) updates.display_name = parsed.data.display_name;
    if (parsed.data.username !== undefined) updates.username = parsed.data.username;
    if (parsed.data.bio !== undefined) updates.bio = parsed.data.bio;
    if (parsed.data.discoverable_by_phone !== undefined) {
      updates.discoverable_by_phone = parsed.data.discoverable_by_phone;
    }
    if (parsed.data.show_phone_number !== undefined) {
      updates.show_phone_number = parsed.data.show_phone_number;
    }

    const { data, error } = await supabase
      .from("profiles")
      .update(updates)
      .eq("id", user.id)
      .select(
        "id, phone, display_name, username, bio, avatar_url, discoverable_by_phone, show_phone_number, is_onboarded, last_seen_at, created_at"
      )
      .single();

    if (error) {
      if (error.code === "23505") {
        return NextResponse.json(
          { error: "That username is already taken. Please choose another." },
          { status: 409 }
        );
      }
      return NextResponse.json({ error: error.message || "Could not update profile." }, { status: 400 });
    }

    return NextResponse.json({ ok: true, profile: data });
  } catch {
    return NextResponse.json({ error: "Server error updating profile." }, { status: 500 });
  }
}
