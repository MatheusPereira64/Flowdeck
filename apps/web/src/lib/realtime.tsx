import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

type Change = { t: string; op: string; id?: string | null; b?: string | null; c?: string | null; d?: string | null; cv?: string | null };

/** Quais consultas do front ficam desatualizadas com cada alteração do banco. */
function keysFor(ch: Change): QueryKey[] {
  const cardish: QueryKey[] = [ch.b ? ['board', ch.b] : ['board'], ['today'], ['agenda'], ['dashboard'], ['relations'], ['search'], ['card-search']];
  switch (ch.t) {
    case 'cards':
    case 'columns':
    case 'labels':
    case 'card_labels':
    case 'card_dependencies':
      return [...cardish, ...(ch.c ? [['card-activity', ch.c] as QueryKey] : [])];
    case 'card_comments':
      return [['board'], ['card-comments', ch.c], ['card-activity', ch.c]];
    case 'attachments':
      return [['board'], ['attachments', ch.c ?? ch.d]];
    case 'automations':
      return [['automations', ch.b]];
    case 'boards':
      return [['boards'], ['board', ch.id], ['dashboard']];
    case 'documents':
      return [['documents'], ['document-tags'], ['document', ch.id], ['search']];
    case 'drawings':
      // O editor aberto não é recarregado (evita apagar o que você está desenhando)
      return [['drawings']];
    case 'plan_trees':
      return [['plan-trees'], ['dashboard']];
    case 'agents':
    case 'agent_routines':
      return [['agents'], ['routines']];
    case 'chat_conversations':
      return [['conversations']];
    case 'chat_messages':
      return [['conversation', ch.cv], ['conversations']];
    case 'pending_actions':
      return [['conversation-actions', ch.cv]];
    default:
      return [];
  }
}

// Enquanto um card é arrastado, adiamos a atualização dos quadros para não "puxar o tapete"
let paused = false;
let deferred: QueryKey[] = [];
let flushDeferred: (() => void) | null = null;
export function setRealtimePaused(v: boolean) {
  paused = v;
  if (!v) flushDeferred?.();
}

const Ctx = createContext(false);
/** true quando o canal de tempo real está conectado (dá para reduzir o polling). */
export const useRealtime = () => useContext(Ctx);

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const invalidate = (keys: QueryKey[]) => {
      const seen = new Set<string>();
      for (const k of keys) {
        const id = JSON.stringify(k);
        if (seen.has(id)) continue;
        seen.add(id);
        qc.invalidateQueries({ queryKey: k.filter((x) => x != null) as QueryKey });
      }
    };
    flushDeferred = () => {
      const keys = deferred;
      deferred = [];
      invalidate(keys);
    };
    const es = new EventSource('/api/events');
    es.addEventListener('ready', (e) => setConnected(!!JSON.parse((e as MessageEvent).data).realtime));
    es.addEventListener('changes', (e) => {
      const batch = JSON.parse((e as MessageEvent).data) as Change[];
      const keys = batch.flatMap(keysFor);
      if (paused) {
        const boardKeys = keys.filter((k) => k[0] === 'board');
        deferred.push(...boardKeys);
        invalidate(keys.filter((k) => k[0] !== 'board'));
      } else invalidate(keys);
    });
    es.onerror = () => setConnected(false);
    return () => {
      es.close();
      flushDeferred = null;
    };
  }, [qc]);

  return <Ctx.Provider value={connected}>{children}</Ctx.Provider>;
}
