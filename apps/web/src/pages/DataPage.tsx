import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArchiveRestore, CheckCircle2, Download, FileText, HardDriveDownload, Loader2, Save, Upload } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { formatBytes } from '../components/Attachments';
import { Button, PageHeader, inputClass } from '../components/ui';
import { api, type RestoreResult } from '../lib/api';

const dtFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function Section({ title, description, children, id }: { title: string; description: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="grid gap-4 border-b border-zinc-200 py-6 md:grid-cols-[240px_1fr] dark:border-zinc-800">
      <div>
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="mt-1 text-sm text-zinc-500">{description}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-3 text-sm">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${checked ? 'bg-accent-500' : 'bg-zinc-300 dark:bg-zinc-700'}`}
      >
        <span className={`size-4 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-4' : ''}`} />
      </button>
      {label}
    </label>
  );
}

const TABLE_LABEL: Record<string, string> = {
  boards: 'quadros',
  cards: 'cards',
  documents: 'documentos',
  drawings: 'desenhos',
  planTrees: 'árvores',
  attachments: 'anexos',
  chatConversations: 'conversas',
  agents: 'agentes',
  automations: 'automações',
};

export function DataPage() {
  const qc = useQueryClient();
  const backups = useQuery({ queryKey: ['backups'], queryFn: api.backups.list });
  const boards = useQuery({ queryKey: ['boards'], queryFn: api.boards.list });
  const [secrets, setSecrets] = useState(false);
  const [restored, setRestored] = useState<RestoreResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const refreshAll = () => {
    qc.invalidateQueries();
  };
  const run = useMutation({ mutationFn: api.backups.run, onSuccess: () => qc.invalidateQueries({ queryKey: ['backups'] }) });
  const save = useMutation({ mutationFn: api.backups.saveSettings, onSuccess: () => qc.invalidateQueries({ queryKey: ['backups'] }) });
  const onRestored = (r: RestoreResult) => {
    setRestored(r);
    setError(null);
    refreshAll();
  };
  const onFail = (e: unknown) => setError(e instanceof Error ? e.message : 'Falha ao restaurar');
  const restoreFile = useMutation({ mutationFn: api.backups.restoreFile, onSuccess: onRestored, onError: onFail });
  const restoreSaved = useMutation({ mutationFn: api.backups.restoreSaved, onSuccess: onRestored, onError: onFail });
  const restoring = restoreFile.isPending || restoreSaved.isPending;

  const confirmRestore = (what: string) =>
    confirm(`Restaurar ${what}?\n\nTODOS os dados atuais (quadros, cards, documentos, desenhos, conversas...) serão substituídos pelos do backup.\nAntes disso, um backup do estado atual é salvo automaticamente.`);

  const cfg = backups.data?.settings;

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Dados e backup" subtitle="Backups automáticos, restauração e exportação" />
      <div className="flex-1 overflow-y-auto px-4 md:px-6">
        <div className="mx-auto max-w-4xl">
          {restored && (
            <div className="mt-6 flex items-start gap-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-500" />
              <div>
                <b>Backup restaurado</b> (de {dtFmt.format(new Date(restored.exportedAt))}):{' '}
                {Object.entries(TABLE_LABEL)
                  .map(([k, l]) => `${restored.counts[k] ?? 0} ${l}`)
                  .join(', ')}
                . O estado anterior foi salvo em <code>{restored.safetyBackup}</code>.
              </div>
            </div>
          )}
          {error && (
            <div className="mt-6 flex items-start gap-3 rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-500">
              <AlertTriangle className="mt-0.5 size-5 shrink-0" /> {error}
            </div>
          )}

          <Section
            title="Backup automático"
            description={
              <>
                Salvo em <code className="text-xs">data/backups</code> na pasta do Flowdeck enquanto a API estiver rodando.
              </>
            }
          >
            {!cfg ? (
              <Loader2 className="size-5 animate-spin text-zinc-400" />
            ) : (
              <div className="space-y-4">
                <Toggle checked={cfg.enabled} onChange={(enabled) => save.mutate({ enabled })} label="Fazer backups automaticamente" />
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <label className="flex items-center gap-2">
                    A cada
                    <select className={`${inputClass} !w-auto`} value={cfg.intervalHours} onChange={(e) => save.mutate({ intervalHours: Number(e.target.value) })}>
                      {[6, 12, 24, 48, 168].map((h) => (
                        <option key={h} value={h}>
                          {h === 168 ? '7 dias' : h >= 24 ? `${h / 24} dia(s)` : `${h} horas`}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center gap-2">
                    manter os últimos
                    <input
                      type="number"
                      min={1}
                      max={365}
                      defaultValue={cfg.keep}
                      key={cfg.keep}
                      onBlur={(e) => Number(e.target.value) !== cfg.keep && save.mutate({ keep: Number(e.target.value) })}
                      className={`${inputClass} !w-20`}
                    />
                  </label>
                </div>
                <Toggle checked={cfg.includeSecrets} onChange={(includeSecrets) => save.mutate({ includeSecrets })} label="Incluir chaves de API nos backups" />
                <div className="flex flex-wrap items-center gap-3">
                  <Button variant="primary" onClick={() => run.mutate()} disabled={run.isPending}>
                    {run.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Fazer backup agora
                  </Button>
                  {backups.data?.state?.lastRunAt && (
                    <span className="text-xs text-zinc-500">
                      Último: {dtFmt.format(new Date(backups.data.state.lastRunAt))} ({backups.data.state.reason})
                    </span>
                  )}
                </div>

                {backups.data && backups.data.files.length > 0 && (
                  <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
                    {backups.data.files.map((f) => (
                      <li key={f.name} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                        <span className="min-w-0 flex-1">
                          <span className="block">{dtFmt.format(new Date(f.createdAt))}</span>
                          <span className="block truncate text-xs text-zinc-500">
                            {f.name} · {formatBytes(f.size)}
                          </span>
                        </span>
                        <a href={api.backups.fileUrl(f.name)} download className="flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200">
                          <Download className="size-3.5" /> Baixar
                        </a>
                        <button
                          disabled={restoring}
                          onClick={() => confirmRestore(`o backup de ${dtFmt.format(new Date(f.createdAt))}`) && restoreSaved.mutate(f.name)}
                          className="flex items-center gap-1 text-xs text-zinc-500 hover:text-amber-500 disabled:opacity-50"
                        >
                          <ArchiveRestore className="size-3.5" /> Restaurar
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </Section>

          <Section title="Exportar tudo" description="Um arquivo .json.gz com todos os dados e anexos. Guarde num lugar seguro (pendrive, nuvem).">
            <div className="space-y-3">
              <Toggle checked={secrets} onChange={setSecrets} label="Incluir chaves de API (deixe desligado se for compartilhar o arquivo)" />
              <a
                href={api.backups.exportUrl({ secrets })}
                download
                className="inline-flex items-center gap-1.5 rounded-md bg-accent-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-600"
              >
                <HardDriveDownload className="size-4" /> Baixar backup completo
              </a>
            </div>
          </Section>

          <Section
            title="Restaurar de um arquivo"
            description="Substitui todos os dados pelos do arquivo. Um backup do estado atual é feito antes, então dá para voltar atrás."
          >
            <input
              ref={fileRef}
              type="file"
              accept=".gz,.json,application/gzip,application/json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f && confirmRestore(`“${f.name}”`)) restoreFile.mutate(f);
              }}
            />
            <Button onClick={() => fileRef.current?.click()} disabled={restoring}>
              {restoring ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} {restoring ? 'Restaurando...' : 'Escolher arquivo de backup'}
            </Button>
          </Section>

          <Section title="Exportar em Markdown" description="Quadros viram listas com checkboxes, datas e etiquetas — ótimo para Obsidian, Notion ou Git.">
            <ul className="flex flex-wrap gap-2">
              {boards.data?.map((b) => (
                <li key={b.id}>
                  <a
                    href={`/api/boards/${b.id}/export.md`}
                    download
                    className="flex items-center gap-1.5 rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                  >
                    <FileText className="size-4" style={{ color: b.color }} /> {b.name}.md
                  </a>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-zinc-500">Documentos têm o botão de exportar no próprio editor.</p>
          </Section>
        </div>
      </div>
    </div>
  );
}
