import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "@/store/useToastStore";

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function useVoiceInput(onAppendText: (text: string) => void) {
  const [recording, setRecording] = useState(false);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const cbRef = useRef(onAppendText);
  cbRef.current = onAppendText;

  const stop = useCallback(() => {
    try {
      recRef.current?.stop();
    } catch {
      // ignore
    }
    recRef.current = null;
    setRecording(false);
  }, []);

  const toggle = useCallback(() => {
    if (recording) {
      stop();
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      toast("Голосовая диктовка не поддерживается в этом окружении", "danger");
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = "ru-RU";
      rec.continuous = true;
      rec.interimResults = false;
      rec.onresult = (ev) => {
        let finalChunk = "";
        for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
          if (ev.results[i].isFinal) {
            finalChunk += `${ev.results[i][0].transcript} `;
          }
        }
        if (finalChunk.trim()) {
          cbRef.current(finalChunk.trim());
        }
      };
      rec.onerror = (ev) => {
        if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
          toast("Разрешите доступ к микрофону для диктовки", "danger");
        } else if (ev.error !== "aborted" && ev.error !== "no-speech") {
          toast(`Ошибка распознавания речи (${ev.error})`, "danger");
        }
        setRecording(false);
      };
      rec.onend = () => {
        recRef.current = null;
        setRecording(false);
      };
      recRef.current = rec;
      rec.start();
      setRecording(true);
      toast("Диктовка включена — говорите...");
    } catch {
      toast("Не удалось запустить микрофон", "danger");
      setRecording(false);
    }
  }, [recording, stop]);

  useEffect(() => () => stop(), [stop]);

  return { recording, toggle, stop };
}
