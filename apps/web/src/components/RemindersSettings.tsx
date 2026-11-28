import { BellOff, BellRing } from 'lucide-react';
import { LEAD_OPTIONS, useReminders } from '../lib/reminders';
import { Button, inputClass } from './ui';

/** Configuração dos lembretes (usada no Meu dia e na página Aparência). */
export function RemindersSettings() {
  const { prefs, setPrefs, permission, requestPermission, test } = useReminders();
  const toggleLead = (v: number) => setPrefs({ leads: prefs.leads.includes(v) ? prefs.leads.filter((x) => x !== v) : [...prefs.leads, v].sort((a, b) => a - b) });
  return (
    <div className="space-y-3 text-sm">
      <label className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 font-medium">
          {prefs.enabled ? <BellRing className="size-4 text-accent-500" /> : <BellOff className="size-4 text-zinc-400" />} Lembretes de prazo
        </span>
        <input
          type="checkbox"
          role="switch"
          className="size-4 accent-accent-500"
          checked={prefs.enabled}
          onChange={async (e) => {
            setPrefs({ enabled: e.target.checked });
            if (e.target.checked && permission === 'default') await requestPermission();
          }}
        />
      </label>
      {prefs.enabled && (
        <>
          <div className="space-y-1">
            <span className="text-xs font-semibold text-zinc-500">Avisar</span>
            <div className="flex flex-wrap gap-1.5">
              {LEAD_OPTIONS.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => toggleLead(o.value)}
                  className={`rounded-full border px-2.5 py-0.5 text-xs ${
                    prefs.leads.includes(o.value) ? 'border-accent-500 bg-accent-500/10 text-accent-500' : 'border-zinc-300 dark:border-zinc-700'
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>
          <label className="flex items-center justify-between gap-3">
            <span>Resumo do dia</span>
            <span className="flex items-center gap-2">
              <input
                type="time"
                className={`${inputClass.replace('w-full ', '')} w-28`}
                value={prefs.summaryTime ?? ''}
                disabled={!prefs.summaryTime}
                onChange={(e) => setPrefs({ summaryTime: e.target.value || '08:00' })}
              />
              <input type="checkbox" className="size-4 accent-accent-500" checked={!!prefs.summaryTime} onChange={(e) => setPrefs({ summaryTime: e.target.checked ? '08:00' : null })} />
            </span>
          </label>
          {permission === 'denied' && (
            <p className="rounded-md bg-amber-500/10 p-2 text-xs text-amber-600 dark:text-amber-400">
              As notificações do sistema estão bloqueadas para este site. Os avisos aparecem dentro do app; para receber com a aba em segundo plano, libere em 🔒 → Notificações na barra de endereço.
            </p>
          )}
          {permission === 'default' && (
            <Button className="w-full" onClick={requestPermission}>
              Permitir notificações do sistema
            </Button>
          )}
          <Button variant="ghost" className="w-full" onClick={test}>
            Testar aviso
          </Button>
          <p className="text-xs text-zinc-500">Os lembretes funcionam enquanto o Flowdeck estiver aberto em alguma aba (pode ficar em segundo plano).</p>
        </>
      )}
    </div>
  );
}
