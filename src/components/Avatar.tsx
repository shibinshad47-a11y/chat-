"use client";

import { getInitials } from "@/lib/format";

type AvatarProps = {
  src?: string | null;
  name?: string | null;
  phone?: string;
  size?: "sm" | "md" | "lg" | "xl";
  online?: boolean;
};

const sizeMap = {
  sm: "h-9 w-9 text-xs",
  md: "h-11 w-11 text-sm",
  lg: "h-14 w-14 text-base",
  xl: "h-24 w-24 text-2xl",
};

const dotMap = {
  sm: "h-2.5 w-2.5 border",
  md: "h-3 w-3 border-2",
  lg: "h-3.5 w-3.5 border-2",
  xl: "h-4 w-4 border-2",
};

export function Avatar({ src, name, phone, size = "md", online }: AvatarProps) {
  const initials = getInitials(name, phone);

  return (
    <div className="relative inline-flex shrink-0">
      {src ? (
        <img
          src={src}
          alt={name || "User photo"}
          className={`${sizeMap[size]} rounded-full object-cover ring-2 ring-white bg-teal-50`}
        />
      ) : (
        <div
          className={`${sizeMap[size]} flex items-center justify-center rounded-full bg-gradient-to-br from-teal-100 to-teal-200 font-bold text-teal-800 ring-2 ring-white`}
          aria-label={name || "User avatar"}
        >
          {initials}
        </div>
      )}
      {typeof online === "boolean" && (
        <span
          className={`absolute bottom-0 right-0 rounded-full border-white ${dotMap[size]} ${
            online ? "bg-emerald-500" : "bg-slate-300"
          }`}
          title={online ? "Online" : "Offline"}
        />
      )}
    </div>
  );
}
