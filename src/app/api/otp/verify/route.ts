import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getSupabasePublicEnv } from "@/lib/supabase/env";
import { checkRateLimit } from "@/lib/rate-limit";
import { INDIAN_MOBILE_REGEX, toE164Indian } from "@/lib/phone";

const verifySchema = z.object({
  phoneDigits: z.string().regex(INDIAN_MOBILE_REGEX, {
    message: "Invalid Indian mobile number.",
  }),
  token: z.string().regex(/^\d{6}$/, {
    message: "Enter the 6-digit OTP code.",
  }),
});

export async function POST(req: NextRequest) {
  if (!getSupabasePublicEnv().isConfigured) {
    return NextResponse.json(
      { error: "Supabase is not configured yet." },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const parsed = verifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid OTP details." },
      { status: 400 }
    );
  }

  const phone = toE164Indian(parsed.data.phoneDigits);

  // Limit verification attempts: max 8 per phone per 10 minutes
  const verifyLimit = checkRateLimit(`otp-verify:${phone}`, 8, 10 * 60 * 1000);
  if (!verifyLimit.allowed) {
    return NextResponse.json(
      { error: `Too many invalid attempts. Wait ${verifyLimit.retryAfterSec}s and request a new OTP.` },
      { status: 429, headers: { "Retry-After": String(verifyLimit.retryAfterSec) } }
    );
  }

  try {
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.auth.verifyOtp({
      phone,
      token: parsed.data.token,
      type: "sms",
    });

    if (error || !data.user) {
      return NextResponse.json(
        { error: error?.message || "Invalid or expired OTP code." },
        { status: 400 }
      );
    }

    // Ensure profile row exists and check onboarding status
    const { data: profile } = await supabase
      .from("profiles")
      .select("is_onboarded, display_name")
      .eq("id", data.user.id)
      .maybeSingle();

    if (!profile) {
      await supabase.from("profiles").insert({
        id: data.user.id,
        phone,
      });
    }

    const needsOnboarding = !profile?.is_onboarded || !profile?.display_name?.trim();

    return NextResponse.json({
      ok: true,
      needsOnboarding,
      userId: data.user.id,
    });
  } catch {
    return NextResponse.json({ error: "Server error verifying OTP." }, { status: 500 });
  }
}
