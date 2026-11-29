import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Lock, WifiOff } from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { api } from '../lib/api';
import { LogoMark } from './Logo';

/** Mostra o app só quando a API libera; senão, a tela de login (acesso pela rede). */
export function AuthGate({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const status = useQuery({ queryKey: ['auth-status'], queryFn: api.auth.status, retry: 2, staleTime: 60_000 });
  const [forced, setForced] = useState<string | null>(null);

  useEffect(() => {
    const on = (e: Event) => setForced((e as CustomEvent<string>).detail);
    window.addEventListener('flowdeck:auth', on);
    return () => window.removeEventListener('flowdeck:auth', on);
  }, []);

  if (status.isLoading)
    return (
      <div className="grid h-full place-items-center">
        <Loader2 className="size-6 animate-spin text-zinc-400" />
      </div>
    );
  // Sem resposta da API: deixa o app aparecer (ele mostra os próprios erros)
  const reason = forced === 'NO_PASSWORD' ? 'no-password' : forced === 'LOGIN_REQUIRED' ? 'login' : status.data?.allowed === false ? status.data.reason : null;
  if (!reason) return <>{children}</>;

  return (
    <div className="grid h-full place-items-center bg-zinc-50 p-4 dark:bg-zinc-950">
      <div className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mb-5 flex flex-col items-center gap-2 text-center">
          <LogoMark size={48} />
          <h1 className="text-xl font-bold">Flowdeck</h1>
        </div>
        {reason === 'no-password' ? (
          <div className="space-y-2 text-center text-sm text-zinc-500">
            <WifiOff className="mx-auto size-8 text-amber-500" />
            <p className="font-medium text-zinc-800 dark:text-zinc-200">Acesso pela rede desativado</p>
            <p>
              No computador onde o Flowdeck roda, abra <b>Dados → Acesso pela rede</b> e defina uma senha. Depois recarregue esta página.
            </p>
          </div>
        ) : (
          <LoginForm
            onSuccess={async () => {
              setForced(null);
              await qc.invalidateQueries();
            }}
          />
        )}
      </div>
    </div>
  );
}

function LoginForm({ onSuccess }: { onSuccess: () => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.auth.login(password);
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha no login');
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block text-sm font-medium" htmlFor="fd-password">
        <span className="mb-1.5 flex items-center gap-1.5">
          <Lock className="size-4 text-zinc-500" /> Senha
        </span>
        <input
          id="fd-password"
          type="password"
          autoFocus
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 outline-none focus:border-accent-500 dark:border-zinc-700 dark:bg-zinc-950"
        />
      </label>
      {error && <p className="text-sm text-red-500">{error}</p>}
      <button type="submit" disabled={busy || !password} className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent-500 py-2 font-medium text-white hover:bg-accent-600 disabled:opacity-60">
        {busy && <Loader2 className="size-4 animate-spin" />} Entrar
      </button>
      <p className="text-center text-xs text-zinc-500">A sessão fica salva neste aparelho por 30 dias.</p>
    </form>
  );
}
