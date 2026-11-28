import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ItemList } from '../components/ItemList';
import { api } from '../lib/api';

export function DrawingsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const list = useQuery({ queryKey: ['drawings'], queryFn: api.drawings.list });
  const invalidate = () => qc.invalidateQueries({ queryKey: ['drawings'] });
  const create = useMutation({ mutationFn: api.drawings.create, onSuccess: (d) => navigate(`/drawings/${d.id}`) });
  const rename = useMutation({ mutationFn: (v: { id: string; name: string }) => api.drawings.update(v.id, { name: v.name }), onSuccess: invalidate });
  const remove = useMutation({ mutationFn: api.drawings.remove, onSuccess: invalidate });

  return (
    <ItemList
      title="Desenhos"
      subtitle="Quadro branco livre para rascunhos, diagramas e ideias"
      newLabel="Novo desenho"
      emptyText="Nenhum desenho ainda."
      items={list.data}
      error={list.error}
      hrefFor={(d) => `/drawings/${d.id}`}
      onCreate={(name) => create.mutate(name)}
      onRename={(d, name) => rename.mutate({ id: d.id, name })}
      onDelete={(d) => remove.mutate(d.id)}
    />
  );
}
