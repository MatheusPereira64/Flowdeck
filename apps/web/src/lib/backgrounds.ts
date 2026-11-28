/** Fundos de quadro estilo Trello: presets de gradiente, cores sólidas ou imagem (URL). */
export const GRADIENTS: Record<string, { label: string; css: string }> = {
  ocean: { label: 'Oceano', css: 'linear-gradient(135deg, #0c4a6e 0%, #0e7490 50%, #14b8a6 100%)' },
  forest: { label: 'Floresta', css: 'linear-gradient(135deg, #14532d 0%, #166534 45%, #2f6f5e 100%)' },
  sunset: { label: 'Pôr do sol', css: 'linear-gradient(135deg, #7c2d12 0%, #c2410c 45%, #db2777 100%)' },
  aurora: { label: 'Aurora', css: 'linear-gradient(135deg, #1e1b4b 0%, #4c1d95 45%, #0f766e 100%)' },
  berry: { label: 'Amora', css: 'linear-gradient(135deg, #4a044e 0%, #86198f 50%, #be185d 100%)' },
  slate: { label: 'Grafite', css: 'linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #334155 100%)' },
  sky: { label: 'Céu', css: 'linear-gradient(135deg, #1d4ed8 0%, #0284c7 50%, #38bdf8 100%)' },
  amber: { label: 'Âmbar', css: 'linear-gradient(135deg, #713f12 0%, #a16207 50%, #ca8a04 100%)' },
};

export const SOLID_BACKGROUNDS = ['#0f766e', '#1d4ed8', '#7e22ce', '#be123c', '#b45309', '#15803d', '#334155', '#18181b'];

/** Converte o valor salvo em CSS `background`; vazio = usa o padrão da página Aparência. */
export function backgroundCss(value: string): string | null {
  if (!value) return null;
  if (value.startsWith('grad:')) return GRADIENTS[value.slice(5)]?.css ?? null;
  if (value.startsWith('#')) return value;
  if (/^https?:\/\//.test(value)) return `center / cover no-repeat url("${value.replace(/"/g, '%22')}")`;
  return null;
}
