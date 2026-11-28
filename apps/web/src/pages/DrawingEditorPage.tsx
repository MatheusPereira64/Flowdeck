import { Excalidraw } from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useRef, useState, type ComponentProps } from 'react';
import { Link, useOutletContext, useParams } from 'react-router-dom';
import { ErrorBox } from '../components/ui';
import { api } from '../lib/api';
import type { Theme } from '../lib/appearance';
import { useDebouncedCallback } from '../lib/useDebouncedCallback';

type OnChange = NonNullable<ComponentProps<typeof Excalidraw>['onChange']>;
type InitialData = ComponentProps<typeof Excalidraw>['initialData'];
type SaveState = 'saved' | 'pending' | 'saving' | 'error';

export function DrawingEditorPage() {
  const { id = '' } = useParams();
  const { theme } = useOutletContext<{ theme: Theme }>();
  // staleTime infinito: a cena só é lida ao abrir; depois o editor é a fonte da verdade
  const drawing = useQuery({ queryKey: ['drawing', id], queryFn: () => api.drawings.get(id), staleTime: Infinity, gcTime: 0 });
  const [state, setState] = useState<SaveState>('saved');
  const lastVersion = useRef<number | null>(null);
  const fitted = useRef(false);
  const apiRef = useRef<Parameters<NonNullable<ComponentProps<typeof Excalidraw>['excalidrawAPI']>>[0] | null>(null);

  const { debounced: save } = useDebouncedCallback((scene: Record<string, unknown>) => {
    setState('saving');
    api.drawings
      .update(id, { scene })
      .then(() => setState('saved'))
      .catch(() => setState('error'));
  }, 800);

  const onChange: OnChange = (elements, appState, files) => {
    // onChange dispara a cada movimento do cursor; só salva quando a cena muda
    const version = elements.reduce((acc, el) => acc + el.version, 0) + Object.keys(files).length;
    if (lastVersion.current === null) {
      lastVersion.current = version;
      // Primeira renderização com a cena carregada: enquadra todo o conteúdo (útil para desenhos do agente)
      if (!fitted.current && elements.some((el) => !el.isDeleted)) {
        fitted.current = true;
        requestAnimationFrame(() =>
          apiRef.current?.scrollToContent(
            elements.filter((el) => !el.isDeleted),
            { fitToViewport: true, viewportZoomFactor: 0.85, animate: false },
          ),
        );
      }
      return;
    }
    if (version === lastVersion.current) return;
    lastVersion.current = version;
    setState('pending');
    const usedFiles = new Set(elements.filter((el) => !el.isDeleted && 'fileId' in el && el.fileId).map((el) => (el as { fileId: string }).fileId));
    save({
      elements: elements.filter((el) => !el.isDeleted),
      appState: {
        viewBackgroundColor: appState.viewBackgroundColor,
        gridModeEnabled: appState.gridModeEnabled,
        gridSize: appState.gridSize,
      },
      files: Object.fromEntries(Object.entries(files).filter(([fid]) => usedFiles.has(fid))),
    });
  };

  if (drawing.error) return <ErrorBox error={drawing.error} />;
  if (!drawing.data) return <div className="p-6 text-sm text-zinc-500">Carregando...</div>;

  const scene = drawing.data.scene as { elements?: unknown[]; appState?: Record<string, unknown>; files?: Record<string, unknown> };
  const initialData = {
    elements: scene.elements ?? [],
    appState: { ...scene.appState, collaborators: new Map() },
    files: scene.files ?? {},
    scrollToContent: true,
  } as unknown as InitialData;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-zinc-200 px-3 py-2 text-sm md:px-4 dark:border-zinc-800">
        <Link to="/drawings" className="rounded p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800" aria-label="Voltar">
          <ArrowLeft className="size-4" />
        </Link>
        <span className="font-medium">{drawing.data.name}</span>
        <span className={`ml-auto text-xs ${state === 'error' ? 'text-red-500' : 'text-zinc-500'}`}>
          {{ saved: 'Salvo', pending: 'Alterações pendentes...', saving: 'Salvando...', error: 'Erro ao salvar' }[state]}
        </span>
      </div>
      <div className="min-h-0 flex-1">
        <Excalidraw
          key={id}
          initialData={initialData}
          onChange={onChange}
          theme={theme}
          langCode="pt-BR"
          excalidrawAPI={(xapi) => {
            apiRef.current = xapi;
          }}
        />
      </div>
    </div>
  );
}
