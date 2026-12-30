"use client";

import { useState, useRef, useEffect } from "react";
import { Play, Pause } from "lucide-react";
import { formatDuration } from "@/lib/format";

type VoiceMessagePlayerProps = {
  src: string;
  durationSec?: number | null;
  isMine: boolean;
};

export function VoiceMessagePlayer({ src, durationSec, isMine }: VoiceMessagePlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalDuration, setTotalDuration] = useState(durationSec ?? 0);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;

    const onTime = () => setCurrentTime(el.currentTime);
    const onLoaded = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        setTotalDuration(el.duration);
      }
    };
    const onEnded = () => {
      setPlaying(false);
      setCurrentTime(0);
    };

    el.addEventListener("timeupdate", onTime);
    el.addEventListener("loadedmetadata", onLoaded);
    el.addEventListener("ended", onEnded);

    return () => {
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("loadedmetadata", onLoaded);
      el.removeEventListener("ended", onEnded);
    };
  }, []);

  async function togglePlay() {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      try {
        await el.play();
        setPlaying(true);
      } catch {
        setPlaying(false);
      }
    }
  }

  const progress = totalDuration > 0 ? Math.min(100, (currentTime / totalDuration) * 100) : 0;

  return (
    <div className="flex min-w-[210px] items-center gap-3 py-0.5">
      <audio ref={audioRef} src={src} preload="metadata" />
      <button
        type="button"
        onClick={togglePlay}
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition ${
          isMine
            ? "bg-white/20 text-white hover:bg-white/30"
            : "bg-teal-600 text-white hover:bg-teal-700"
        }`}
        aria-label={playing ? "Pause voice message" : "Play voice message"}
      >
        {playing ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
      </button>

      <div className="flex-1">
        <div
          className={`h-1.5 w-full overflow-hidden rounded-full ${
            isMine ? "bg-white/25" : "bg-teal-100"
          }`}
        >
          <div
            className={`h-full rounded-full transition-[width] duration-150 ${
              isMine ? "bg-white" : "bg-teal-600"
            }`}
            style={{ width: `${progress}%` }}
          />
        </div>
        <div
          className={`mt-1 flex justify-between text-[11px] tabular-nums ${
            isMine ? "text-teal-50/90" : "text-slate-500"
          }`}
        >
          <span>{formatDuration(playing ? currentTime : 0)}</span>
          <span>{formatDuration(totalDuration)}</span>
        </div>
      </div>
    </div>
  );
}
