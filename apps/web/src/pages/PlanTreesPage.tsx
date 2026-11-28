import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ItemList } from '../components/ItemList';
import { api } from '../lib/api';

export function PlanTreesPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const list = useQuery({ queryKey: ['plan-trees'], queryFn: api.planTrees.list });
  const invalidate = () => qc.invalidateQueries({ queryKey: ['plan-trees'] });
  const create = useMutation({ mutationFn: api.planTrees.create, onSuccess: (t) => navigate(`/plans/${t.id}`) });
  const rename = useMutation({ mutationFn: (v: { id: string; name: string }) => api.planTrees.update(v.id, { name: v.name }), onSuccess: invalidate });
  const remove = useMutation({ mutationFn: api.planTrees.remove, onSuccess: invalidate });

  return (
    <ItemList
      title="Árvores de planos"
      subtitle="Mapas de objetivos, caminhos e etapas ligados aos seus cards"
      newLabel="Nova árvore"
      emptyText="Nenhuma árvore ainda. Crie uma para mapear um objetivo em etapas."
      items={list.data}
      error={list.error}
      hrefFor={(t) => `/plans/${t.id}`}
      meta={(t) =>
        t.nodeCount > 0 ? (
          <span className="flex items-center gap-2 text-xs text-zinc-500">
            <span className="h-1.5 w-20 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
              <span className="block h-full bg-emerald-500" style={{ width: `${(t.doneCount / t.nodeCount) * 100}%` }} />
            </span>
            {t.doneCount}/{t.nodeCount}
          </span>
        ) : null
      }
      onCreate={(name) => create.mutate(name)}
      onRename={(t, name) => rename.mutate({ id: t.id, name })}
      onDelete={(t) => remove.mutate(t.id)}
    />
  );
}
