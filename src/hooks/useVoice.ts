import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

const VOICE_OFF = "Voice isn't switched on yet. You can keep typing.";

/**
 * Turns an edge-function failure into a plain message. Voice must never block typing,
 * so raw errors like "Failed to send a request to the Edge Function" never reach the screen.
 */
export async function friendlyVoiceError(error: unknown, fallback: string): Promise<string> {
  const err = error as { name?: string; message?: string; context?: Response } | null;
  if (err?.name === "FunctionsFetchError" || err?.name === "FunctionsRelayError") return VOICE_OFF;
  if (err?.name === "FunctionsHttpError") {
    const status = err.context?.status ?? 0;
    if (status === 503 || status === 404) return VOICE_OFF;
    if (status === 429) return "Voice is busy right now. Try again in a moment, or keep typing.";
    if (status === 402) return "Voice is paused for this account. You can keep typing.";
    if (status === 401) return "Please sign in again to use voice. You can keep typing.";
    try {
      const body = await err.context?.clone().json();
      if (typeof body?.error === "string" && !/elevenlabs|edge function/i.test(body.error)) return body.error;
    } catch { /* not JSON */ }
    return fallback;
  }
  const message = err?.message ?? "";
  if (!message || /edge function|fetch|network|elevenlabs/i.test(message)) return fallback;
  return message;
}

/** Volume level (0..1) under which the mic counts as silent in talk mode. */
const SILENCE_LEVEL = 0.02;
const SILENCE_AFTER_SPEECH_MS = 1400;
const NO_SPEECH_GIVE_UP_MS = 8000;
const MAX_TALK_MS = 45_000;

/**
 * Mic recording → ElevenLabs STT through the voice-transcribe edge function.
 * Audio is sent once for transcription and never stored; only the text is kept.
 * start({ autoStop: true }) stops on its own when the speaker goes quiet (talk mode).
 */
export function useVoiceRecorder(onTranscript: (text: string) => void) {
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const alive = useRef(true);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const silenceRef = useRef<{ ctx: AudioContext; timer: number } | null>(null);

  const cleanupStream = useCallback(() => {
    if (silenceRef.current) {
      window.clearInterval(silenceRef.current.timer);
      silenceRef.current.ctx.close().catch(() => {});
      silenceRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      const recorder = recorderRef.current;
      if (recorder) {
        recorder.onstop = null;
        recorder.ondataavailable = null;
        recorder.onerror = null;
        if (recorder.state !== "inactive") recorder.stop();
      }
      cleanupStream();
      recorderRef.current = null;
      chunksRef.current = [];
    };
  }, [cleanupStream]);

  const stop = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
  }, []);

  const start = useCallback(async (opts: { autoStop?: boolean } = {}) => {
    if (recording || transcribing) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error("Voice recording is not available on this device. You can keep typing.");
      return;
    }
    if (typeof MediaRecorder === "undefined") {
      toast.error("This iOS/browser version does not support voice recording. You can keep typing.");
      return;
    }

    try {
      cleanupStream();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!alive.current) { stream.getTracks().forEach(track => track.stop()); return; }
      streamRef.current = stream;
      chunksRef.current = [];

      const supported = (type: string) => {
        try { return MediaRecorder.isTypeSupported(type); } catch { return false; }
      };
      const mime = supported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : supported("audio/mp4")
          ? "audio/mp4"
          : supported("audio/webm")
            ? "audio/webm"
            : "";

      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      recorderRef.current = rec;

      rec.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };

      rec.onerror = () => {
        cleanupStream();
        recorderRef.current = null;
        setRecording(false);
        toast.error("Voice recording stopped unexpectedly. Your typed answer is still safe.");
      };

      rec.onstop = async () => {
        cleanupStream();
        recorderRef.current = null;
        setRecording(false);

        const type = rec.mimeType || mime || "audio/webm";
        const blob = new Blob(chunksRef.current, { type });
        chunksRef.current = [];
        if (blob.size < 1500) {
          toast.error("Recording was too short. Hold the mic a little longer or type your answer.");
          return;
        }

        const ext = type.includes("mp4") ? "mp4" : type.includes("webm") ? "webm" : "wav";
        const form = new FormData();
        form.append("file", blob, `recording.${ext}`);
        setTranscribing(true);

        try {
          const { data, error } = await supabase.functions.invoke("voice-transcribe", { body: form });
          if (!alive.current) return;
          if (error) throw error;
          if (data?.error) throw new Error(data.error);
          const text = (data?.text ?? "").trim();
          if (!text) toast.error("I couldn't hear that clearly. Try again or type your answer.");
          else onTranscript(text);
        } catch (error: unknown) {
          if (!alive.current) return;
          toast.error(await friendlyVoiceError(error, "Voice didn't work that time. You can keep typing."));
        } finally {
          if (alive.current) setTranscribing(false);
        }
      };

      // Timeslices make Safari/WKWebView return chunks more reliably for short recordings.
      rec.start(250);
      setRecording(true);

      if (opts.autoStop) {
        try {
          const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          const ctx = new Ctx();
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 1024;
          ctx.createMediaStreamSource(stream).connect(analyser);
          const buf = new Float32Array(analyser.fftSize);
          const startedAt = Date.now();
          let heard = false;
          let quietSince = Date.now();
          const timer = window.setInterval(() => {
            analyser.getFloatTimeDomainData(buf);
            let sum = 0;
            for (const v of buf) sum += v * v;
            const level = Math.sqrt(sum / buf.length);
            const t = Date.now();
            if (level > SILENCE_LEVEL) { heard = true; quietSince = t; }
            const done = (heard && t - quietSince > SILENCE_AFTER_SPEECH_MS)
              || (!heard && t - startedAt > NO_SPEECH_GIVE_UP_MS)
              || t - startedAt > MAX_TALK_MS;
            if (done && rec.state !== "inactive") rec.stop();
          }, 100);
          silenceRef.current = { ctx, timer };
        } catch {
          // No Web Audio: the person taps Stop instead.
        }
      }
    } catch (error: any) {
      cleanupStream();
      recorderRef.current = null;
      setRecording(false);
      toast.error(
        error?.name === "NotAllowedError"
          ? "Microphone access is off. Enable it in iPhone Settings or keep typing."
          : "Could not start the microphone. You can keep typing.",
      );
    }
  }, [cleanupStream, onTranscript, recording, transcribing]);

  return { recording, transcribing, start, stop };
}

let voiceOffNoticeShown = false;

/** Text → ElevenLabs speech through the voice-speak edge function. */
export function useVoiceSpeaker() {
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playback = useRef(0);

  const stop = useCallback(() => {
    playback.current++;
    audioRef.current?.pause();
    audioRef.current = null;
    setSpeakingId(null);
    setLoadingId(null);
  }, []);

  useEffect(() => () => { playback.current++; audioRef.current?.pause(); audioRef.current = null; }, []);

  const speak = useCallback(async (id: string, text: string) => {
    stop();
    if (!text.trim()) return;
    setLoadingId(id);
    const request = playback.current;
    try {
      const { data, error } = await supabase.functions.invoke("voice-speak", { body: { text } });
      if (request !== playback.current) return;
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      if (!data?.audio) throw new Error("No voice audio returned");

      const audio = new Audio(`data:${data.mime || "audio/mpeg"};base64,${data.audio}`);
      audioRef.current = audio;
      audio.onended = () => {
        if (audioRef.current === audio) audioRef.current = null;
        setSpeakingId((cur) => (cur === id ? null : cur));
      };
      audio.onerror = () => {
        if (audioRef.current === audio) audioRef.current = null;
        setSpeakingId((cur) => (cur === id ? null : cur));
      };
      setSpeakingId(id);
      await audio.play();
    } catch (error: unknown) {
      if (request !== playback.current) return;
      // Voice should never block the workflow. The text is always visible.
      const message = await friendlyVoiceError(error, "The spoken voice isn't available right now. The text is all here.");
      if (request !== playback.current) return;
      // Spoken replies are optional: say so once per session, not on every question.
      if (!voiceOffNoticeShown) { voiceOffNoticeShown = true; toast.error(message); }
    } finally {
      if (request === playback.current) setLoadingId((cur) => (cur === id ? null : cur));
    }
  }, [stop]);

  return { speak, stop, speakingId, loadingId };
}
