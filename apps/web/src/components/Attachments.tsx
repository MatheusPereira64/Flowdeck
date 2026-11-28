import type { Attachment } from '@kanban/core/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, ExternalLink, File as FileGeneric, FileText, ImageIcon, Paperclip, Upload } from 'lucide-react';
import { useRef, useState, type DragEvent, type ReactNode } from 'react';
import { MAX_UPLOAD_MB, api, attachmentUrl, isImageMime } from '../lib/api';

export type AttachmentTarget = { cardId: string } | { documentId: string };

const keyOf = (t: AttachmentTarget) => ['attachments', 'cardId' in t ? t.cardId : t.documentId];

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** Lista + upload/remoção de anexos de um card ou documento. */
export function useAttachments(target: AttachmentTarget, onChanged?: () => void) {
  const qc = useQueryClient();
  const key = keyOf(target);
  const list = useQuery({
    queryKey: key,
    queryFn: () => ('cardId' in target ? api.attachments.listCard(target.cardId) : api.attachments.listDocument(target.documentId)),
  });
  const [error, setError] = useState<string | null>(null);
  const changed = () => {
    qc.invalidateQueries({ queryKey: key });
    onChanged?.();
  };
  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      setError(null);
      const done: Attachment[] = [];
      for (const f of files) {
        if (f.size > MAX_UPLOAD_MB * 1024 * 1024) {
          setError(`“${f.name}” passa de ${MAX_UPLOAD_MB} MB`);
          continue;
        }
        done.push('cardId' in target ? await api.attachments.uploadCard(target.cardId, f) : await api.attachments.uploadDocument(target.documentId, f));
      }
      return done;
    },
    onSuccess: changed,
    onError: (e) => setError(e instanceof Error ? e.message : 'Falha no upload'),
  });
  const remove = useMutation({ mutationFn: (id: string) => api.attachments.remove(id), onSuccess: changed });
  return { items: list.data ?? [], loading: list.isLoading, upload, remove, error };
}

/** Arquivos colados (Ctrl+V de print, imagem copiada...). Ignora colagem de texto puro. */
export function filesFromClipboard(e: React.ClipboardEvent) {
  const files = Array.from(e.clipboardData.files);
  return files.map((f, i) =>
    // prints colados chegam como "image.png": dá um nome com data para não ficar tudo igual
    /^image\.\w+$/.test(f.name) ? new File([f], `colado-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}${i ? `-${i}` : ''}.${f.name.split('.').pop()}`, { type: f.type }) : f,
  );
}

/** Área que aceita arquivos arrastados, com aviso visual. */
export function FileDropZone({ onFiles, children, className = '', label = 'Solte para anexar' }: { onFiles: (files: File[]) => void; children: ReactNode; className?: string; label?: string }) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer.types).includes('Files');
  return (
    <div
      className={`relative ${className}`}
      onDragEnter={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        depth.current++;
        setOver(true);
      }}
      onDragOver={(e) => hasFiles(e) && e.preventDefault()}
      onDragLeave={(e) => {
        if (!hasFiles(e)) return;
        if (--depth.current <= 0) setOver(false);
      }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        depth.current = 0;
        setOver(false);
        const files = Array.from(e.dataTransfer.files);
        if (files.length) onFiles(files);
      }}
    >
      {children}
      {over && (
        <div className="pointer-events-none absolute inset-0 z-30 grid place-items-center rounded-[inherit] border-2 border-dashed border-accent-500 bg-accent-500/10 backdrop-blur-[1px]">
          <span className="flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-accent-600 shadow dark:bg-zinc-900 dark:text-accent-400">
            <Upload className="size-4" /> {label}
          </span>
        </div>
      )}
    </div>
  );
}

/** Botão + input de arquivo escondido. */
export function UploadButton({ onFiles, children, className, accept }: { onFiles: (files: File[]) => void; children: ReactNode; className?: string; accept?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={className} onClick={() => ref.current?.click()}>
        {children}
      </button>
      <input
        ref={ref}
        type="file"
        multiple
        accept={accept}
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (files.length) onFiles(files);
        }}
      />
    </>
  );
}

function FileIcon({ mime }: { mime: string }) {
  if (mime === 'application/pdf') return <FileText className="size-6 text-red-500" />;
  if (mime.startsWith('image/')) return <ImageIcon className="size-6 text-sky-500" />;
  return <FileGeneric className="size-6 text-zinc-400" />;
}

const dateFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

export function AttachmentList({
  items,
  coverId,
  onSetCover,
  onRemove,
  onInsert,
}: {
  items: Attachment[];
  coverId?: string | null;
  onSetCover?: (id: string | null) => void;
  onRemove: (a: Attachment) => void;
  /** Documentos: insere a imagem/link no texto */
  onInsert?: (a: Attachment) => void;
}) {
  const [preview, setPreview] = useState<Attachment | null>(null);
  return (
    <>
      <ul className="space-y-2">
        {items.map((a) => {
          const img = isImageMime(a.mime);
          const isCover = coverId === a.id;
          return (
            <li key={a.id} className="group flex items-center gap-3 rounded-lg p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800/60">
              <button
                onClick={() => (img ? setPreview(a) : window.open(attachmentUrl(a.id), '_blank', 'noopener'))}
                className="grid h-14 w-20 shrink-0 place-items-center overflow-hidden rounded-md bg-zinc-100 dark:bg-zinc-800"
                title="Abrir"
              >
                {img ? <img src={attachmentUrl(a.id)} alt="" loading="lazy" className="size-full object-cover" /> : <FileIcon mime={a.mime} />}
              </button>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium" title={a.filename}>
                  {a.filename}
                </div>
                <div className="text-xs text-zinc-500">
                  {formatBytes(a.size)} · {dateFmt.format(new Date(a.createdAt))}
                  {isCover && <span className="ml-1.5 rounded bg-accent-500/15 px-1 text-accent-500">capa</span>}
                </div>
                <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-zinc-500">
                  <a href={attachmentUrl(a.id)} target="_blank" rel="noopener" className="hover:text-zinc-800 hover:underline dark:hover:text-zinc-200">
                    Abrir
                  </a>
                  <a href={attachmentUrl(a.id, true)} download={a.filename} className="hover:text-zinc-800 hover:underline dark:hover:text-zinc-200">
                    Baixar
                  </a>
                  {img && onSetCover && (
                    <button onClick={() => onSetCover(isCover ? null : a.id)} className="hover:text-zinc-800 hover:underline dark:hover:text-zinc-200">
                      {isCover ? 'Remover capa' : 'Tornar capa'}
                    </button>
                  )}
                  {onInsert && (
                    <button onClick={() => onInsert(a)} className="hover:text-zinc-800 hover:underline dark:hover:text-zinc-200">
                      Inserir no texto
                    </button>
                  )}
                  <button
                    onClick={() => confirm(`Excluir “${a.filename}”?`) && onRemove(a)}
                    className="hover:text-red-500 hover:underline"
                  >
                    Excluir
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {preview && <ImagePreview attachment={preview} onClose={() => setPreview(null)} />}
    </>
  );
}

function ImagePreview({ attachment: a, onClose }: { attachment: Attachment; onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-[90] flex flex-col items-center justify-center gap-3 bg-black/85 p-4"
      onMouseDown={onClose}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
      tabIndex={-1}
      ref={(el) => el?.focus()}
    >
      <img src={attachmentUrl(a.id)} alt={a.filename} className="max-h-[85vh] max-w-full rounded-lg object-contain shadow-2xl" onMouseDown={(e) => e.stopPropagation()} />
      <div className="flex items-center gap-4 text-sm text-white/80" onMouseDown={(e) => e.stopPropagation()}>
        <span className="truncate">{a.filename}</span>
        <a href={attachmentUrl(a.id)} target="_blank" rel="noopener" className="flex items-center gap-1 hover:text-white">
          <ExternalLink className="size-4" /> Abrir
        </a>
        <a href={attachmentUrl(a.id, true)} download={a.filename} className="flex items-center gap-1 hover:text-white">
          <Download className="size-4" /> Baixar
        </a>
      </div>
    </div>
  );
}

/** Seção “Anexos” pronta (título, botão, lista, erro). */
export function AttachmentsSection({
  att,
  coverId,
  onSetCover,
  onInsert,
  hint,
}: {
  att: ReturnType<typeof useAttachments>;
  coverId?: string | null;
  onSetCover?: (id: string | null) => void;
  onInsert?: (a: Attachment) => void;
  hint?: string;
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold">
          <Paperclip className="size-4 text-zinc-500" /> Anexos
          {att.items.length > 0 && <span className="text-xs font-normal text-zinc-500">{att.items.length}</span>}
        </h3>
        <UploadButton
          onFiles={(f) => att.upload.mutate(f)}
          className="rounded-md bg-zinc-100 px-3 py-1.5 text-sm hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700"
        >
          {att.upload.isPending ? 'Enviando...' : 'Adicionar'}
        </UploadButton>
      </div>
      {att.items.length > 0 ? (
        <AttachmentList items={att.items} coverId={coverId} onSetCover={onSetCover} onInsert={onInsert} onRemove={(a) => att.remove.mutate(a.id)} />
      ) : (
        <p className="text-sm text-zinc-500">{hint ?? 'Arraste arquivos para cá, cole um print (Ctrl+V) ou clique em Adicionar.'}</p>
      )}
      {att.error && <p className="text-sm text-red-500">{att.error}</p>}
    </section>
  );
}
