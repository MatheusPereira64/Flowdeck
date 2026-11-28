import DOMPurify from 'dompurify';
import { marked } from 'marked';

/** Markdown → HTML seguro (GFM, quebras de linha, links abrindo em nova aba). */
export function renderMarkdown(md: string): string {
  const html = marked.parse(md, { gfm: true, breaks: true, async: false }) as string;
  const clean = DOMPurify.sanitize(html, { ADD_ATTR: ['target'] });
  return clean.replace(/<a /g, '<a target="_blank" rel="noreferrer" ');
}
