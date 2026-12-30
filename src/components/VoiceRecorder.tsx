"use client";

import { useState, useRef, useEffect } from "react";
import { Trash2, Send, Loader2 } from "lucide-react";
import { formatDuration } from "@/lib/format";

type VoiceRecorderProps = {
  onSend: (blob: Blob, durationSec: number, mimeType: string) => Promise<void>;
  onCancel: () => void;
  onError: (msg: string) => void;
};

export function VoiceRecorder({ onSend, onCancel, onError }: VoiceRecorderProps) {
  const [seconds, setSeconds] = useState(0);
  const [uploading, setUploading] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef<number>(Date.now());
  const cancelledRef = useRef(false);

  useEffect(() => {
    let active = true;
    let timerId: number | undefined;

    async function start() {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        onError("Voice recording is not supported on this browser.");
        onCancel();
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const preferredMime =
          typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
            ? "audio/webm;codecs=opus"
            : typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported("audio/mp4")
            ? "audio/mp4"
            : "";

        const recorder = preferredMime
          ? new MediaRecorder(stream, { mimeType: preferredMime })
          : new MediaRecorder(stream);

        recorderRef.current = recorder;
        chunksRef.current = [];
        startedAtRef.current = Date.now();

        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunksRef.current.push(ev.data);
        };

        recorder.start(200);
        timerId = window.setInterval(() => {
          setSeconds(Math.floor((Date.now() - startedAtRef.current) / 1000));
        }, 250);
      } catch {
        onError("Microphone permission denied. Allow mic access to send voice messages.");
        onCancel();
      }
    }

    start();

    return () => {
      active = false;
      if (timerId) window.clearInterval(timerId);
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        cancelledRef.current = true;
        recorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleCancel() {
    cancelledRef.current = true;
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    onCancel();
  }

  async function handleStopAndSend() {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === "inactive") return;

    setUploading(true);
    const durationSec = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
    const mimeType = recorder.mimeType || "audio/webm";

    await new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
      recorder.stop();
    });

    streamRef.current?.getTracks().forEach((t) => t.stop());

    if (cancelledRef.current || chunksRef.current.length === 0) {
      setUploading(false);
      onCancel();
      return;
    }

    const blob = new Blob(chunksRef.current, { type: mimeType.split(";")[0] });
    try {
      await onSend(blob, durationSec, mimeType.split(";")[0]);
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="flex flex-1 items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2">
      <div className="flex items-center gap-2.5">
        <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-rose-500" />
        <span className="text-sm font-semibold tabular-nums text-rose-700">
          Recording {formatDuration(seconds)}
        </span>
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={handleCancel}
          disabled={uploading}
          className="rounded-xl p-2 text-rose-600 transition hover:bg-rose-100 disabled:opacity-50"
          aria-label="Cancel voice recording"
        >
          <Trash2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={handleStopAndSend}
          disabled={uploading || seconds < 1}
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-teal-700 disabled:bg-teal-300"
          aria-label="Send voice message"
        >
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          Send
        </button>
      </div>
    </div>
  );
}
