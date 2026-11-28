import { Mic, MicOff, Volume2 } from 'lucide-react';
import { useState } from 'react';
import { speak, useSpeechInput } from '../../lib/speech';
import { Button } from '../ui';

export function VoiceTest() {
  const [heard, setHeard] = useState('');
  const speech = useSpeechInput(setHeard);
  return (
    <div className="space-y-4 text-sm">
      <p className="text-zinc-500">
        No chat, clique no microfone e descreva o que está pensando — o agente transforma em cards, árvores e desenhos. O ditado usa o reconhecimento de voz do
        navegador (Chrome ou Edge) e precisa de permissão de microfone.
      </p>
      {!speech.supported ? (
        <div className="rounded-lg bg-amber-500/10 p-3 text-amber-600 dark:text-amber-400">Este navegador não suporta ditado. Abra o Flowdeck no Chrome ou no Edge.</div>
      ) : (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-zinc-200 p-6 dark:border-zinc-800">
          <button
            onClick={speech.listening ? speech.stop : speech.start}
            className={`grid size-16 place-items-center rounded-full text-white shadow-lg transition ${speech.listening ? 'animate-pulse bg-red-500' : 'bg-accent-500 hover:scale-105'}`}
            aria-label={speech.listening ? 'Parar' : 'Testar microfone'}
          >
            {speech.listening ? <MicOff className="size-7" /> : <Mic className="size-7" />}
          </button>
          <div className="min-h-10 text-center">
            {speech.listening ? (
              <span className="text-accent-500">{speech.interim || 'Ouvindo... diga algo como "criar card comprar pão para amanhã"'}</span>
            ) : heard ? (
              <span>
                Entendi: <strong>“{heard}”</strong>
              </span>
            ) : (
              <span className="text-zinc-500">Clique e fale uma frase</span>
            )}
          </div>
          {speech.error && <p className="text-red-500">{speech.error}</p>}
        </div>
      )}
      <Button onClick={() => speak('Olá! Eu sou o assistente do Flowdeck. Posso organizar seus quadros por voz.')}>
        <Volume2 className="size-4" /> Testar leitura em voz alta
      </Button>
    </div>
  );
}
