"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { Camera, Loader2, ArrowRight, UserRound } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Avatar } from "@/components/Avatar";
import { LottaLogo } from "@/components/LottaLogo";
import { formatIndianPhone } from "@/lib/phone";

type OnboardingFormProps = {
  userId: string;
  phone: string;
  initialName: string;
  initialAvatarUrl: string | null;
};

export function OnboardingForm({
  userId,
  phone,
  initialName,
  initialAvatarUrl,
}: OnboardingFormProps) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(initialName);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(initialAvatarUrl);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(initialAvatarUrl);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Please select a valid image file.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Photo must be under 5 MB.");
      return;
    }
    setError(null);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setError("Please enter your name (at least 2 characters).");
      return;
    }

    setSaving(true);
    try {
      const supabase = createClient();
      let finalAvatarUrl = avatarUrl;

      if (selectedFile) {
        const ext = selectedFile.name.split(".").pop()?.toLowerCase() || "jpg";
        const path = `${userId}/avatar-${Date.now()}.${ext}`;
        const { error: uploadError } = await supabase.storage
          .from("avatars")
          .upload(path, selectedFile, {
            cacheControl: "3600",
            upsert: true,
          });
        if (uploadError) {
          throw new Error(`Could not upload photo: ${uploadError.message}`);
        }
        const { data: pub } = supabase.storage.from("avatars").getPublicUrl(path);
        finalAvatarUrl = pub.publicUrl;
        setAvatarUrl(finalAvatarUrl);
      }

      const { error: dbError } = await supabase
        .from("profiles")
        .upsert(
          {
            id: userId,
            phone,
            display_name: trimmed,
            avatar_url: finalAvatarUrl,
            is_onboarded: true,
            last_seen_at: new Date().toISOString(),
          },
          { onConflict: "id" }
        );

      if (dbError) {
        throw new Error(dbError.message);
      }

      router.push("/chat");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your profile.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-gradient-to-b from-teal-50 via-white to-teal-50/60 px-4 py-8">
      <div className="w-full max-w-md rounded-3xl border border-teal-100 bg-white p-6 shadow-xl shadow-teal-900/5 sm:p-8">
        <div className="mb-6 text-center">
          <div className="flex justify-center">
            <LottaLogo size="md" />
          </div>
          <h1 className="mt-5 text-2xl font-bold text-slate-900">Set up your profile</h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Verified as <span className="font-semibold text-teal-800">{formatIndianPhone(phone)}</span>
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="flex flex-col items-center">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="group relative rounded-full focus:outline-none focus:ring-4 focus:ring-teal-500/20"
              aria-label="Upload optional profile photo"
            >
              <Avatar src={previewUrl} name={name || "You"} phone={phone} size="xl" />
              <span className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-teal-600 text-white shadow-sm transition group-hover:bg-teal-700">
                <Camera className="h-4 w-4" />
              </span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <p className="mt-2.5 text-xs text-slate-500">Profile photo is optional (max 5 MB)</p>
          </div>

          <div>
            <label
              htmlFor="display-name"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Your Name
            </label>
            <div className="flex items-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/60 transition focus-within:border-teal-500 focus-within:bg-white focus-within:ring-4 focus-within:ring-teal-500/10">
              <UserRound className="ml-3.5 h-4 w-4 shrink-0 text-slate-400" />
              <input
                id="display-name"
                type="text"
                maxLength={40}
                placeholder="e.g. Aarav Sharma"
                value={name}
                onChange={(e) => {
                  setError(null);
                  setName(e.target.value);
                }}
                className="w-full bg-transparent px-3 py-3.5 text-base text-slate-900 outline-none placeholder:text-slate-400"
                required
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving || name.trim().length < 2}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-teal-600 px-5 py-3.5 text-sm font-semibold text-white shadow-sm shadow-teal-700/20 transition hover:bg-teal-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-teal-300"
          >
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Saving…
              </>
            ) : (
              <>
                Start Chatting
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>
      </div>
    </main>
  );
}
