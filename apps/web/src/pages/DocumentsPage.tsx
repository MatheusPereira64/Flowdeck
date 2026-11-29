import type { Document } from '@kanban/core/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Bold,
  Code,
  Columns2,
  Eye,
  FileText,
  Heading1,
  Heading2,
  Italic,
  Download,
  Link2,
  Paperclip,
  List,
  ListChecks,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Quote,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button, inputClass, Modal } from '../components/ui';
import { api, attachmentUrl, isImageMime } from '../lib/api';
import type { Attachment } from '@kanban/core/types';
import { AttachmentsSection, FileDropZone, filesFromClipboard, useAttachments } from '../components/Attachments';
import { renderMarkdown } from '../lib/markdown';
import { useDebouncedCallback } from '../lib/useDebouncedCallback';
import { useMediaQuery } from '../lib/useMediaQuery';

const TEMPLATES: { name: string; emoji: string; tags: string[]; content: string }[] = [
  { name: 'Em branco', emoji: '📄', tags: [], content: '' },
  {
    name: 'Projeto',
    emoji: '🚀',
    tags: ['projeto'],
    content: `# Objetivo\nO que queremos alcançar e por quê.\n\n## Escopo\n- O que entra\n- O que fica de fora\n\n## Etapas\n- [ ] Primeira etapa\n- [ ] Segunda etapa\n\n## Riscos e dúvidas\n- \n\n## Links\n- `,
  },
  {
    name: 'Esboço',
    emoji: '✏️',
    tags: ['esboço'],
    content: `# Ideia\n\n## Rascunho\n\n## Próximos passos\n- [ ] Validar a ideia`,
  },
  {
    name: 'Reunião',
    emoji: '🗓️',
    tags: ['reunião'],
    content: `# Reunião — ${new Date().toLocaleDateString('pt-BR')}\n\n**Participantes:** \n\n## Pauta\n- \n\n## Decisões\n- \n\n## Ações\n- [ ] Responsável — tarefa — prazo`,
  },
  {
    name: 'Ideia',
    emoji: '💡',
    tags: ['ideias'],
    content: `# Ideia\n\n**Problema:** \n\n**Solução:** \n\n**Por que agora:** `,
  },
];

const EMOJIS = ['📄', '🚀', '✏️', '💡', '🗓️', '📌', '📚', '🧠', '🛠️', '💼', '🎯', '❤️', '🔒', '🌱', '🎨', '📈'];

export function DocumentsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [tag, setTag] = useState('');
  const [newOpen, setNewOpen] = useState(false);

  const list = useQuery({ queryKey: ['documents', q, tag], queryFn: () => api.documents.list({ q: q.trim(), tag }) });
  const tags = useQuery({ queryKey: ['document-tags'], queryFn: api.documents.tags });

  const create = useMutation({
    mutationFn: (t: (typeof TEMPLATES)[number]) => api.documents.create({ title: t.name === 'Em branco' ? 'Sem título' : t.name, emoji: t.emoji, tags: t.tags, content: t.content }),
    onSuccess: (d) => {
      qc.invalidateQueries({ queryKey: ['documents'] });
      qc.invalidateQueries({ queryKey: ['document-tags'] });
      setNewOpen(false);
      navigate(`/documents/${d.id}`);
    },
  });

  return (
    <div className="flex h-full">
      <aside className={`${id ? 'hidden md:flex' : 'flex'} w-full shrink-0 flex-col border-r border-zinc-200 md:w-72 lg:w-80 dark:border-zinc-800`}>
        <div className="space-y-2 border-b border-zinc-200 p-3 dark:border-zinc-800">
          <div className="flex items-center justify-between">
            <h1 className="font-semibold">Documentos</h1>
            <Button variant="primary" onClick={() => setNewOpen(true)}>
              <Plus className="size-4" /> Novo
            </Button>
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute top-2 left-2 size-4 text-zinc-400" />
            <input className={`${inputClass} pl-8`} placeholder="Buscar em títulos e conteúdo" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {!!tags.data?.length && (
            <div className="flex flex-wrap gap-1">
              {tags.data.map((t) => (
                <button
                  key={t.tag}
                  onClick={() => setTag(tag === t.tag ? '' : t.tag)}
                  className={`rounded-full px-2 py-0.5 text-xs ${tag === t.tag ? 'bg-accent-500 text-white' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300'}`}
                >
                  #{t.tag} <span className="opacity-60">{t.count}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <ul className="scrollbar-thin flex-1 overflow-y-auto p-2">
          {list.data?.length === 0 && <li className="p-4 text-center text-sm text-zinc-500">{q || tag ? 'Nada encontrado.' : 'Nenhum documento ainda.'}</li>}
          {list.data?.map((d) => (
            <li key={d.id}>
              <Link
                to={`/documents/${d.id}`}
                className={`block rounded-lg px-3 py-2 ${d.id === id ? 'bg-accent-500/15' : 'hover:bg-zinc-100 dark:hover:bg-zinc-800/60'}`}
              >
                <div className="flex items-center gap-2 text-sm font-medium">
                  <span>{d.emoji}</span>
                  <span className="flex-1 truncate">{d.title}</span>
                  {d.pinned && <Pin className="size-3 shrink-0 text-accent-500" />}
                </div>
                {d.excerpt && <p className="mt-0.5 line-clamp-2 text-xs text-zinc-500">{d.excerpt}</p>}
                <div className="mt-1 flex items-center gap-1.5 text-[10px] text-zinc-400">
                  {d.tags.slice(0, 3).map((t) => (
                    <span key={t}>#{t}</span>
                  ))}
                  <span className="ml-auto">{new Date(d.updatedAt).toLocaleDateString('pt-BR')}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </aside>

      <section className={`${id ? 'flex' : 'hidden md:flex'} min-w-0 flex-1 flex-col`}>
        {id ? (
          <DocumentEditor key={id} id={id} />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-zinc-500">
            <FileText className="size-10" />
            <p className="max-w-sm text-sm">Guarde projetos, esboços e coisas importantes. Seus agentes também podem criar e consultar documentos.</p>
            <Button variant="primary" onClick={() => setNewOpen(true)}>
              <Plus className="size-4" /> Criar documento
            </Button>
          </div>
        )}
      </section>

      <Modal open={newOpen} onClose={() => setNewOpen(false)} title="Novo documento">
        <div className="grid grid-cols-2 gap-2">
          {TEMPLATES.map((t) => (
            <button
              key={t.name}
              disabled={create.isPending}
              onClick={() => create.mutate(t)}
              className="rounded-xl border border-zinc-200 p-3 text-left text-sm hover:border-accent-500/50 hover:bg-accent-500/5 dark:border-zinc-800"
            >
              <div className="text-xl">{t.emoji}</div>
              <div className="mt-1 font-medium">{t.name}</div>
            </button>
          ))}
        </div>
      </Modal>
    </div>
  );
}

type Mode = 'edit' | 'split' | 'preview';

function DocumentEditor({ id }: { id: string }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const doc = useQuery({ queryKey: ['document', id], queryFn: () => api.documents.get(id), staleTime: Infinity, gcTime: 0 });
  const boards = useQuery({ queryKey: ['boards'], queryFn: api.boards.list });
  const [draft, setDraft] = useState<Document | null>(null);
  const draftRef = useRef<Document | null>(null);
  draftRef.current = draft;
  const [savedMode, setMode] = useState<Mode>(() => (localStorage.getItem('flowdeck:doc-mode') as Mode) ?? 'split');
  const wide = useMediaQuery('(min-width: 900px)');
  // Em telas estreitas não há espaço para dividir: mostra só o editor
  const mode: Mode = !wide && savedMode === 'split' ? 'edit' : savedMode;
  const [state, setState] = useState<'saved' | 'pending' | 'saving' | 'error'>('saved');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [tagInput, setTagInput] = useState('');
  const textRef = useRef<HTMLTextAreaElement>(null);
  const att = useAttachments({ documentId: id });
  const [showAtt, setShowAtt] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (doc.data && !draft) setDraft(doc.data);
  }, [doc.data, draft]);
  useEffect(() => {
    try {
      localStorage.setItem('flowdeck:doc-mode', savedMode);
    } catch {
      /* ignore */
    }
  }, [savedMode]);

  const { debounced: save, flush } = useDebouncedCallback((patch: Partial<Document>) => {
    setState('saving');
    api.documents
      .update(id, patch)
      .then(() => {
        setState('saved');
        qc.invalidateQueries({ queryKey: ['documents'] });
        if ('tags' in patch) qc.invalidateQueries({ queryKey: ['document-tags'] });
      })
      .catch(() => setState('error'));
  }, 700);

  /** Atualiza o rascunho e agenda o salvamento (acumula campos alterados). */
  const pendingPatch = useRef<Partial<Document>>({});
  const change = (patch: Partial<Document>) => {
    setDraft((d) => (d ? { ...d, ...patch } : d));
    pendingPatch.current = { ...pendingPatch.current, ...patch };
    setState('pending');
    save(pendingPatch.current);
  };
  useEffect(() => {
    if (state === 'saved') pendingPatch.current = {};
  }, [state]);

  const remove = useMutation({
    mutationFn: () => api.documents.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['documents'] });
      qc.invalidateQueries({ queryKey: ['document-tags'] });
      navigate('/documents');
    },
  });

  const html = useMemo(() => renderMarkdown(draft?.content ?? ''), [draft?.content]);

  /** Envolve a seleção (ou insere no início da linha) com marcação Markdown. */
  const format = (before: string, after = '', linePrefix = false) => {
    const ta = textRef.current;
    if (!ta || !draft) return;
    const { selectionStart: s, selectionEnd: e, value } = ta;
    let next: string;
    let cursor: number;
    if (linePrefix) {
      const lineStart = value.lastIndexOf('\n', s - 1) + 1;
      next = value.slice(0, lineStart) + before + value.slice(lineStart);
      cursor = e + before.length;
    } else {
      const sel = value.slice(s, e) || 'texto';
      next = value.slice(0, s) + before + sel + after + value.slice(e);
      cursor = s + before.length + sel.length;
    }
    change({ content: next });
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(cursor, cursor);
    });
  };

  /** Markdown que referencia o anexo: imagem embutida ou link. */
  const attachmentMd = (a: Attachment) => {
    const name = a.filename.replace(/[[\]]/g, '');
    return isImageMime(a.mime) ? `![${name}](${attachmentUrl(a.id)})` : `[📎 ${name}](${attachmentUrl(a.id)})`;
  };
  /** Insere texto na posição do cursor (ou no fim, se o editor não estiver aberto). */
  const insertText = (text: string) => {
    const ta = textRef.current;
    const value = draftRef.current?.content ?? '';
    const s = ta && mode !== 'preview' ? ta.selectionStart : value.length;
    const e = ta && mode !== 'preview' ? ta.selectionEnd : value.length;
    const pre = value.slice(0, s);
    const sep = pre && !pre.endsWith('\n') ? '\n' : '';
    const next = pre + sep + text + '\n' + value.slice(e);
    change({ content: next });
    const cursor = (pre + sep + text + '\n').length;
    requestAnimationFrame(() => {
      if (!ta) return;
      ta.focus();
      ta.setSelectionRange(cursor, cursor);
    });
  };
  const uploadAndInsert = async (files: File[]) => {
    const done = await att.upload.mutateAsync(files).catch(() => []);
    if (done.length) insertText(done.map(attachmentMd).join('\n'));
  };

  if (doc.error) return <div className="p-6 text-sm text-red-500">{doc.error.message}</div>;
  if (!draft) return <div className="p-6 text-sm text-zinc-500">Carregando...</div>;

  const tools = [
    { icon: Heading1, title: 'Título', run: () => format('# ', '', true) },
    { icon: Heading2, title: 'Subtítulo', run: () => format('## ', '', true) },
    { icon: Bold, title: 'Negrito (Ctrl+B)', run: () => format('**', '**') },
    { icon: Italic, title: 'Itálico (Ctrl+I)', run: () => format('_', '_') },
    { icon: List, title: 'Lista', run: () => format('- ', '', true) },
    { icon: ListChecks, title: 'Checklist', run: () => format('- [ ] ', '', true) },
    { icon: Quote, title: 'Citação', run: () => format('> ', '', true) },
    { icon: Code, title: 'Código', run: () => format('`', '`') },
    { icon: Link2, title: 'Link', run: () => format('[', '](https://)') },
    { icon: Paperclip, title: 'Anexar arquivo ou imagem', run: () => fileRef.current?.click() },
  ];

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 border-b border-zinc-200 px-2 py-2 md:px-4 dark:border-zinc-800">
        <Link to="/documents" className="rounded p-1.5 text-zinc-500 hover:bg-zinc-100 md:hidden dark:hover:bg-zinc-800" aria-label="Voltar para a lista">
          <ArrowLeft className="size-4" />
        </Link>
        <div className="scrollbar-thin flex min-w-0 items-center gap-0.5 overflow-x-auto">
          {mode !== 'preview' &&
            tools.map(({ icon: Icon, title, run }) => (
              <button key={title} onClick={run} title={title} className="rounded p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-200">
                <Icon className="size-4" />
              </button>
            ))}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            multiple
            hidden
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = '';
              if (files.length) void uploadAndInsert(files);
            }}
          />
          <a
            href={`/api/documents/${id}/export.md`}
            download
            title="Exportar em Markdown (.md)"
            className="rounded p-1.5 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <Download className="size-4" />
          </a>
          <button
            onClick={() => setShowAtt((v) => !v)}
            title="Anexos do documento"
            className={`flex items-center gap-1 rounded p-1.5 text-xs ${showAtt ? 'bg-zinc-200 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200' : 'text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'}`}
          >
            <Paperclip className="size-4" />
            {att.items.length > 0 && att.items.length}
          </button>
          <span className={`hidden text-xs sm:inline ${state === 'error' ? 'text-red-500' : 'text-zinc-500'}`}>
            {{ saved: 'Salvo', pending: 'Editando...', saving: 'Salvando...', error: 'Erro ao salvar' }[state]}
          </span>
          <div className="flex rounded-md border border-zinc-300 p-0.5 dark:border-zinc-700">
            {(
              [
                ['edit', Pencil, 'Editar'],
                ['split', Columns2, 'Dividir'],
                ['preview', Eye, 'Visualizar'],
              ] as const
            )
              .filter(([m]) => wide || m !== 'split')
              .map(([m, Icon, label]) => (
              <button key={m} onClick={() => setMode(m)} title={label} className={`rounded px-2 py-1 ${mode === m ? 'bg-zinc-200 dark:bg-zinc-800' : 'text-zinc-500'}`}>
                <Icon className="size-4" />
              </button>
            ))}
          </div>
          <button
            onClick={() => change({ pinned: !draft.pinned })}
            className={`rounded p-1.5 ${draft.pinned ? 'text-accent-500' : 'text-zinc-500'} hover:bg-zinc-100 dark:hover:bg-zinc-800`}
            title={draft.pinned ? 'Desafixar' : 'Fixar no topo'}
          >
            {draft.pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
          </button>
          <button onClick={() => confirm(`Excluir "${draft.title}"?`) && remove.mutate()} className="rounded p-1.5 text-zinc-500 hover:bg-red-500/10 hover:text-red-500" title="Excluir">
            <Trash2 className="size-4" />
          </button>
        </div>
      </div>

      <div className="space-y-2 px-4 pt-4 md:px-8 md:pt-6">
        <div className="relative flex items-center gap-3">
          <button onClick={() => setEmojiOpen((v) => !v)} className="rounded-lg p-1 text-3xl hover:bg-zinc-100 dark:hover:bg-zinc-800" title="Trocar ícone">
            {draft.emoji}
          </button>
          {emojiOpen && (
            <div className="absolute top-12 left-0 z-20 grid grid-cols-8 gap-1 rounded-lg border border-zinc-200 bg-white p-2 shadow-xl dark:border-zinc-800 dark:bg-zinc-900">
              {EMOJIS.map((e) => (
                <button
                  key={e}
                  onClick={() => {
                    change({ emoji: e });
                    setEmojiOpen(false);
                  }}
                  className="size-8 rounded text-lg hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  {e}
                </button>
              ))}
            </div>
          )}
          <input
            className="min-w-0 flex-1 bg-transparent text-2xl font-bold outline-none md:text-3xl"
            value={draft.title}
            placeholder="Sem título"
            onChange={(e) => change({ title: e.target.value })}
            onBlur={() => !draft.title.trim() && change({ title: 'Sem título' })}
            maxLength={200}
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {draft.tags.map((t) => (
            <span key={t} className="flex items-center gap-1 rounded-full bg-zinc-100 px-2 py-0.5 dark:bg-zinc-800">
              #{t}
              <button onClick={() => change({ tags: draft.tags.filter((x) => x !== t) })} aria-label={`Remover ${t}`}>
                <X className="size-3" />
              </button>
            </span>
          ))}
          <input
            className="w-28 bg-transparent px-1 py-0.5 outline-none placeholder:text-zinc-400"
            placeholder="+ tag (Enter)"
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={(e) => {
              const t = tagInput.trim().replace(/^#/, '');
              if (e.key === 'Enter' && t) {
                if (!draft.tags.includes(t)) change({ tags: [...draft.tags, t] });
                setTagInput('');
              }
            }}
          />
          <select
            className="max-w-full rounded-md border border-zinc-300 bg-transparent px-2 py-0.5 sm:ml-auto dark:border-zinc-700"
            value={draft.boardId ?? ''}
            onChange={(e) => change({ boardId: e.target.value || null })}
            title="Vincular a um quadro"
          >
            <option value="">Sem quadro vinculado</option>
            {boards.data?.map((b) => (
              <option key={b.id} value={b.id}>
                📋 {b.name}
              </option>
            ))}
          </select>
          {draft.boardId && (
            <Link to={`/boards/${draft.boardId}`} className="text-accent-500 hover:underline">
              abrir quadro
            </Link>
          )}
        </div>
      </div>

      {(showAtt || att.upload.isPending || att.error) && (
        <div className="scrollbar-thin mx-4 mt-3 max-h-60 overflow-y-auto rounded-lg border border-zinc-200 p-3 md:mx-8 dark:border-zinc-800">
          <AttachmentsSection
            att={{ ...att, upload: { ...att.upload, mutate: (f: File[]) => void uploadAndInsert(f) } as typeof att.upload }}
            onInsert={(a) => insertText(attachmentMd(a))}
            hint="Arraste arquivos para o texto, cole um print (Ctrl+V) ou clique em Adicionar. Imagens aparecem no documento."
          />
        </div>
      )}

      <FileDropZone
        className={`grid min-h-0 flex-1 gap-0 ${mode === 'split' ? 'grid-cols-2' : 'grid-cols-1'}`}
        label="Solte para anexar ao documento"
        onFiles={(f) => void uploadAndInsert(f)}
      >
        {mode !== 'preview' && (
          <textarea
            ref={textRef}
            value={draft.content}
            onChange={(e) => change({ content: e.target.value })}
            onBlur={flush}
            onPaste={(e) => {
              const files = filesFromClipboard(e);
              if (files.length) {
                e.preventDefault();
                void uploadAndInsert(files);
              }
            }}
            onKeyDown={(e) => {
              if (e.ctrlKey || e.metaKey) {
                if (e.key === 'b') {
                  e.preventDefault();
                  format('**', '**');
                }
                if (e.key === 'i') {
                  e.preventDefault();
                  format('_', '_');
                }
                if (e.key === 's') {
                  e.preventDefault();
                  flush();
                }
              }
            }}
            placeholder="Escreva em Markdown... # títulos, **negrito**, - listas, - [ ] tarefas"
            className={`scrollbar-thin min-h-0 resize-none overflow-y-auto bg-transparent px-4 py-4 font-mono md:px-8 text-sm leading-relaxed outline-none ${mode === 'split' ? 'border-r border-zinc-200 dark:border-zinc-800' : ''}`}
          />
        )}
        {mode !== 'edit' && (
          <div className="scrollbar-thin min-h-0 overflow-y-auto px-4 py-4 md:px-8">
            {draft.content.trim() ? (
              <article className="md-preview mx-auto max-w-3xl text-[15px]" dangerouslySetInnerHTML={{ __html: html }} />
            ) : (
              <p className="text-sm text-zinc-400">A pré-visualização aparece aqui.</p>
            )}
          </div>
        )}
      </FileDropZone>
    </div>
  );
}
