import { Check, Monitor, Moon, RotateCcw, Sun } from 'lucide-react';
import type { ReactNode } from 'react';
import { Logo, LogoMark } from '../components/Logo';
import { RemindersSettings } from '../components/RemindersSettings';
import { Button, ColorPicker, PageHeader } from '../components/ui';
import { useAppearance, type BoardBg, type Density, type ThemeMode } from '../lib/appearance';

function Section({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <section className="grid gap-4 border-b border-zinc-200 py-6 md:grid-cols-[240px_1fr] dark:border-zinc-800">
      <div>
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="mt-1 text-sm text-zinc-500">{description}</p>
      </div>
      <div>{children}</div>
    </section>
  );
}

function Choice<T extends string>({ value, current, onSelect, children }: { value: T; current: T; onSelect: (v: T) => void; children: ReactNode }) {
  const active = value === current;
  return (
    <button
      onClick={() => onSelect(value)}
      aria-pressed={active}
      className={`relative flex flex-col items-center gap-2 rounded-xl border-2 p-3 text-sm transition ${
        active ? 'border-accent-500 bg-accent-500/5' : 'border-zinc-200 hover:border-zinc-300 dark:border-zinc-800 dark:hover:border-zinc-700'
      }`}
    >
      {active && <Check className="absolute top-1.5 right-1.5 size-3.5 text-accent-500" />}
      {children}
    </button>
  );
}

export function SettingsPage() {
  const { appearance, set, reset } = useAppearance();

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Aparência"
        subtitle="Personalize o visual do Flowdeck (salvo neste navegador)"
        actions={
          <Button variant="ghost" onClick={reset}>
            <RotateCcw className="size-4" /> Restaurar padrão
          </Button>
        }
      />
      <div className="flex-1 overflow-y-auto px-4 md:px-6">
        <div className="mx-auto max-w-4xl">
          <Section title="Tema" description="Claro, escuro ou seguir o sistema operacional.">
            <div className="grid max-w-md grid-cols-3 gap-3">
              {(
                [
                  ['light', 'Claro', Sun],
                  ['dark', 'Escuro', Moon],
                  ['system', 'Sistema', Monitor],
                ] as const
              ).map(([v, label, Icon]) => (
                <Choice<ThemeMode> key={v} value={v} current={appearance.mode} onSelect={(mode) => set({ mode })}>
                  <Icon className="size-5" /> {label}
                </Choice>
              ))}
            </div>
          </Section>

          <Section title="Cor de destaque" description="Usada em botões, abas, seleção, foco e na logo.">
            <ColorPicker value={appearance.accent} onChange={(c) => c && set({ accent: c })} />
            <div className="mt-4 flex items-center gap-3">
              <Button variant="primary">Botão</Button>
              <span className="rounded-full bg-accent-500/15 px-2.5 py-1 text-xs font-medium text-accent-500">Etiqueta</span>
              <span className="border-b-2 border-accent-500 pb-1 text-sm font-medium">Aba ativa</span>
            </div>
          </Section>

          <Section title="Densidade" description="Compacto mostra mais cards e colunas na tela.">
            <div className="grid max-w-md grid-cols-2 gap-3">
              {(
                [
                  ['comfortable', 'Confortável', 3],
                  ['compact', 'Compacto', 5],
                ] as const
              ).map(([v, label, rows]) => (
                <Choice<Density> key={v} value={v} current={appearance.density} onSelect={(density) => set({ density })}>
                  <div className="flex w-full flex-col gap-1">
                    {Array.from({ length: rows }, (_, i) => (
                      <span key={i} className="h-2 rounded bg-zinc-300 dark:bg-zinc-700" style={{ width: `${90 - i * 12}%` }} />
                    ))}
                  </div>
                  {label}
                </Choice>
              ))}
            </div>
          </Section>

          <Section title="Fundo dos quadros" description="Aplica a cor de cada quadro como fundo da área de trabalho.">
            <div className="grid max-w-md grid-cols-3 gap-3">
              {(
                [
                  ['none', 'Neutro', 'transparent'],
                  ['tint', 'Tom suave', 'color-mix(in oklab, var(--accent) 12%, transparent)'],
                  ['gradient', 'Gradiente', 'radial-gradient(ellipse at top left, color-mix(in oklab, var(--accent) 35%, transparent), transparent 70%)'],
                ] as const
              ).map(([v, label, bg]) => (
                <Choice<BoardBg> key={v} value={v} current={appearance.boardBg} onSelect={(boardBg) => set({ boardBg })}>
                  <span className="h-10 w-full rounded-md border border-zinc-200 dark:border-zinc-800" style={{ background: bg }} />
                  {label}
                </Choice>
              ))}
            </div>
          </Section>

          <Section title="Lembretes" description="Avisos de prazo e resumo diário enquanto o Flowdeck está aberto.">
            <div className="max-w-md">
              <RemindersSettings />
            </div>
          </Section>

          <Section title="Logo" description="A marca acompanha a cor de destaque escolhida.">
            <div className="flex items-center gap-6">
              <LogoMark size={64} />
              <LogoMark size={32} />
              <Logo />
            </div>
          </Section>
        </div>
      </div>
    </div>
  );
}
