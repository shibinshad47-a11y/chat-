"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Camera, Loader2, ArrowRight, UserRound, AtSign, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getLocalCurrentUser, updateLocalProfile } from "@/lib/local-session";
import { Avatar } from "@/components/Avatar";
import { LottaLogo } from "@/components/LottaLogo";
import { formatIndianPhone } from "@/lib/phone";

type OnboardingFormProps = {
  userId: string;
  phone: string;
  initialName: string;
  initialUsername?: string;
  initialBio?: string;
  initialAvatarUrl: string | null;
  initialDiscoverableByPhone?: boolean;
  initialShowPhoneNumber?: boolean;
  supabaseConfigured?: boolean;
};

export function OnboardingForm({
  userId,
  phone: initialPhone,
  initialName,
  initialUsername = "",
  initialBio = "",
  initialAvatarUrl,
  initialDiscoverableByPhone = true,
  initialShowPhoneNumber = true,
  supabaseConfigured = true,
}: OnboardingFormProps) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);

  const [phone, setPhone] = useState(initialPhone);
  const [name, setName] = useState(initialName);
  const [username, setUsername] = useState(initialUsername);
  const [bio, setBio] = useState(initialBio);
  const [discoverableByPhone, setDiscoverableByPhone] = useState(initialDiscoverableByPhone);
  const [showPhoneNumber, setShowPhoneNumber] = useState(initialShowPhoneNumber);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(initialAvatarUrl);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(initialAvatarUrl);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeLocalId, setActiveLocalId] = useState(userId);

  useEffect(() => {
    if (supabaseConfigured) return;
    const localUser = getLocalCurrentUser();
    if (!localUser) {
      router.replace("/login");
      return;
    }
    setActiveLocalId(localUser.id);
    setPhone(localUser.phone);
    setName(localUser.display_name || "");
    setUsername(localUser.username || "");
    setBio(localUser.bio || "");
    setAvatarUrl(localUser.avatar_url);
    setPreviewUrl(localUser.avatar_url);
    setDiscoverableByPhone(localUser.discoverable_by_phone ?? true);
    setShowPhoneNumber(localUser.show_phone_number ?? true);
  }, [supabaseConfigured, router]);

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

    const trimmedName = name.trim();
    const trimmedUsername = username.trim().replace(/^@/, "");
    const trimmedBio = bio.trim();

    if (trimmedName.length < 2) {
      setError("Please enter your name (at least 2 characters).");
      return;
    }
    if (trimmedUsername && !/^[a-zA-Z0-9_]{3,24}$/.test(trimmedUsername)) {
      setError("Username must be 3–24 letters, numbers, or underscores.");
      return;
    }

    setSaving(true);
    try {
      if (!supabaseConfigured) {
        let localAvatar = avatarUrl;
        if (selectedFile) {
          localAvatar = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
            reader.onerror = () => reject(new Error("Could not read image."));
            reader.readAsDataURL(selectedFile);
          });
        }
        updateLocalProfile(activeLocalId, {
          display_name: trimmedName,
          username: trimmedUsername || null,
          bio: trimmedBio,
          avatar_url: localAvatar,
          discoverable_by_phone: discoverableByPhone,
          show_phone_number: showPhoneNumber,
        });
        router.push("/chat");
        router.refresh();
        return;
      }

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

      const { error: dbError } = await supabase.from("profiles").upsert(
        {
          id: userId,
          phone,
          display_name: trimmedName,
          username: trimmedUsername || null,
          bio: trimmedBio,
          avatar_url: finalAvatarUrl,
          discoverable_by_phone: discoverableByPhone,
          show_phone_number: showPhoneNumber,
          is_onboarded: true,
          last_seen_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );

      if (dbError) {
        if (dbError.code === "23505") {
          throw new Error("That username is already taken. Please choose another.");
        }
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
          <h1 className="mt-5 text-2xl font-bold text-slate-900">Your Profile & Privacy</h1>
          {phone && (
            <p className="mt-1.5 text-sm text-slate-600">
              Verified as{" "}
              <span className="font-semibold text-teal-800">{formatIndianPhone(phone)}</span>
            </p>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex flex-col items-center pb-2">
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
            <p className="mt-2 text-xs text-slate-500">Profile photo is optional (max 5 MB)</p>
          </div>

          <div>
            <label
              htmlFor="display-name"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Full Name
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
                className="w-full bg-transparent px-3 py-3 text-sm text-slate-900 outline-none placeholder:text-slate-400"
                required
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="username-input"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Username (Optional)
            </label>
            <div className="flex items-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/60 transition focus-within:border-teal-500 focus-within:bg-white focus-within:ring-4 focus-within:ring-teal-500/10">
              <AtSign className="ml-3.5 h-4 w-4 shrink-0 text-slate-400" />
              <input
                id="username-input"
                type="text"
                maxLength={24}
                placeholder="aarav_sharma"
                value={username}
                onChange={(e) => {
                  setError(null);
                  setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, ""));
                }}
                className="w-full bg-transparent px-3 py-3 text-sm text-slate-900 outline-none placeholder:text-slate-400"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="bio-input"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Short Bio (Optional)
            </label>
            <textarea
              id="bio-input"
              rows={2}
              maxLength={160}
              placeholder="Hey there! I am using Chat."
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full resize-none rounded-2xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-teal-500 focus:bg-white focus:ring-4 focus:ring-teal-500/10"
            />
          </div>

          <div className="space-y-2.5 rounded-2xl border border-teal-100 bg-teal-50/50 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-teal-900">
              <ShieldCheck className="h-4 w-4 text-teal-600" />
              <span>Privacy Controls</span>
            </div>

            <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-slate-700">
              <span>Allow others to find me by phone number</span>
              <input
                type="checkbox"
                checked={discoverableByPhone}
                onChange={(e) => setDiscoverableByPhone(e.target.checked)}
                className="h-4 w-4 accent-teal-600"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-3 text-xs text-slate-700">
              <span>Show my phone number before we become friends</span>
              <input
                type="checkbox"
                checked={showPhoneNumber}
                onChange={(e) => setShowPhoneNumber(e.target.checked)}
                className="h-4 w-4 accent-teal-600"
              />
            </label>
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
                Save & Open Chat
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>
      </div>
    </main>
  );
}
