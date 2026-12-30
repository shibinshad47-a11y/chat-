import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { checkRateLimit } from "@/lib/rate-limit";
import { INDIAN_MOBILE_REGEX, toE164Indian } from "@/lib/phone";

const sendSchema = z.object({
  phoneDigits: z.string().regex(INDIAN_MOBILE_REGEX, {
    message: "Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.",
  }),
});

export async function POST(req: NextRequest) {
  if (!getSupabasePublicEnv().isConfigured) {
    return NextResponse.json(
      { error: "Supabase is not configured yet. Follow the setup guide to add your keys to .env.local." },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const parsed = sendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid Indian mobile number." },
      { status: 400 }
    );
  }

  const phone = toE164Indian(parsed.data.phoneDigits);
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown";

  // Limit: 30s cooldown & max 5 OTP requests per phone per 10 minutes
  const phoneLimit = checkRateLimit(`otp:phone:${phone}`, 5, 10 * 60 * 1000, 30 * 1000);
  if (!phoneLimit.allowed) {
    return NextResponse.json(
      { error: `Too many OTP requests. Please wait ${phoneLimit.retryAfterSec}s before trying again.` },
      { status: 429, headers: { "Retry-After": String(phoneLimit.retryAfterSec) } }
    );
  }

  // Limit: max 10 OTP requests per IP per 10 minutes
  const ipLimit = checkRateLimit(`otp:ip:${ip}`, 10, 10 * 60 * 1000);
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: `Too many requests from this network. Please wait ${ipLimit.retryAfterSec}s.` },
      { status: 429, headers: { "Retry-After": String(ipLimit.retryAfterSec) } }
    );
  }

  try {
    const supabase = await createServerSupabaseClient();
    const { error } = await supabase.auth.signInWithOtp({
      phone,
      options: {
        shouldCreateUser: true,
      },
    });

    if (error) {
      return NextResponse.json(
        { error: error.message || "Could not send OTP. Check Supabase Phone Auth settings." },
        { status: 400 }
      );
    }

    return NextResponse.json({
      ok: true,
      phone,
      cooldownSec: 30,
    });
  } catch {
    return NextResponse.json({ error: "Server error sending OTP." }, { status: 500 });
  }
}
