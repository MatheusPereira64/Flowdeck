import { useCallback, useEffect, useRef, useState } from 'react';

/** Tipagem mínima da Web Speech API (não faz parte do lib.dom do TypeScript). */
type SpeechResult = { isFinal: boolean; 0: { transcript: string } };
type SpeechEvent = { resultIndex: number; results: ArrayLike<SpeechResult> };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: SpeechEvent) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};
type RecognitionCtor = new () => Recognition;

function getCtor(): RecognitionCtor | null {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const ERRORS: Record<string, string> = {
  'not-allowed': 'Permissão do microfone negada. Libere o microfone para este site no navegador.',
  'no-speech': 'Não ouvi nada. Tente de novo.',
  network: 'O reconhecimento de voz do navegador precisa de internet (Chrome/Edge usam um serviço online).',
  'audio-capture': 'Nenhum microfone encontrado.',
};

/**
 * Ditado por voz (pt-BR). `onFinal` recebe o texto final quando você para de falar.
 * Suportado no Chrome e Edge; no Firefox não há Web Speech API.
 */
export function useSpeechInput(onFinal: (text: string) => void) {
  const supported = typeof window !== 'undefined' && !!getCtor();
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<Recognition | null>(null);
  const finalRef = useRef('');
  const onFinalRef = useRef(onFinal);
  onFinalRef.current = onFinal;

  const stop = useCallback(() => recRef.current?.stop(), []);

  const start = useCallback(() => {
    const Ctor = getCtor();
    if (!Ctor) return;
    setError(null);
    finalRef.current = '';
    const rec = new Ctor();
    rec.lang = 'pt-BR';
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let live = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]!;
        if (r.isFinal) finalRef.current += `${r[0].transcript} `;
        else live += r[0].transcript;
      }
      setInterim(`${finalRef.current}${live}`.trim());
    };
    rec.onerror = (e) => setError(ERRORS[e.error] ?? `Erro no reconhecimento de voz: ${e.error}`);
    rec.onend = () => {
      setListening(false);
      setInterim('');
      const text = finalRef.current.trim();
      if (text) onFinalRef.current(text);
      recRef.current = null;
    };
    recRef.current = rec;
    rec.start();
    setListening(true);
  }, []);

  useEffect(() => () => recRef.current?.abort(), []);

  return { supported, listening, interim, error, start, stop };
}

/** Lê um texto em voz alta (pt-BR). */
export function speak(text: string) {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/[*_`#>]/g, ''));
  u.lang = 'pt-BR';
  const voice = window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith('pt'));
  if (voice) u.voice = voice;
  window.speechSynthesis.speak(u);
}
