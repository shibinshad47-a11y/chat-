"use client";

import { useState } from "react";

const EMOJI_GROUPS: { label: string; icon: string; items: string[] }[] = [
  {
    label: "Smileys",
    icon: "😊",
    items: [
      "😀", "😃", "😄", "😁", "😅", "😂", "🤣", "😊",
      "😇", "🙂", "😉", "😍", "🥰", "😘", "😋", "😜",
      "🤔", "🤗", "😴", "😎", "🥳", "😭", "😮", "😢",
    ],
  },
  {
    label: "Gestures",
    icon: "🙏",
    items: [
      "🙏", "👍", "👎", "👏", "🙌", "🤝", "✌️", "🤞",
      "💪", "👌", "👋", "🎉", "🔥", "✨", "💯", "⭐",
      "❤️", "🧡", "💛", "💚", "💙", "💜", "🤍", "💔",
    ],
  },
  {
    label: "Everyday",
    icon: "☕",
    items: [
      "🇮🇳", "☕", "🍵", "🍛", "🍕", "🎉", "🎂", "🎵",
      "📞", "📱", "💻", "🚗", "✈️", "🏠", "🌙", "☀️",
      "🌧️", "🌸", "💐", "🏏", "⚽", "🎬", "📚", "✅",
    ],
  },
];

export function EmojiPicker({ onSelect }: { onSelect: (emoji: string) => void }) {
  const [activeTab, setActiveTab] = useState(0);

  return (
    <div
      className="w-72 rounded-2xl border border-teal-100 bg-white p-2.5 shadow-xl shadow-teal-950/10"
      role="dialog"
      aria-label="Emoji picker"
    >
      <div className="mb-2 flex gap-1 border-b border-slate-100 pb-2">
        {EMOJI_GROUPS.map((group, idx) => (
          <button
            key={group.label}
            type="button"
            onClick={() => setActiveTab(idx)}
            className={`flex flex-1 items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-xs font-semibold transition ${
              activeTab === idx
                ? "bg-teal-50 text-teal-800"
                : "text-slate-500 hover:bg-slate-50 hover:text-slate-800"
            }`}
          >
            <span>{group.icon}</span>
            <span>{group.label}</span>
          </button>
        ))}
      </div>
      <div className="grid grid-cols-8 gap-1">
        {EMOJI_GROUPS[activeTab].items.map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => onSelect(emoji)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-lg transition hover:scale-110 hover:bg-teal-50"
          >
            {emoji}
          </button>
        ))}
      </div>
    </div>
  );
}
