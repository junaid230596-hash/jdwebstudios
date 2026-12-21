import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';

/** Markdown to safe HTML. Raw HTML typed into a post is cleaned, so a post can never run scripts or break the page. */
export function renderMarkdown(md: string): string {
  const raw = marked.parse(md, { gfm: true, async: false }) as string;
  return sanitizeHtml(raw, {
    allowedTags: ['h2', 'h3', 'h4', 'p', 'ul', 'ol', 'li', 'a', 'strong', 'em', 'code', 'pre', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'img', 'hr', 'br'],
    allowedAttributes: { a: ['href', 'rel'], img: ['src', 'alt', 'loading'], th: ['align'], td: ['align'] },
    allowedSchemes: ['https', 'mailto'], allowedSchemesAppliedToAttributes: ['href', 'src'], allowProtocolRelative: false,
    transformTags: {
      h1: 'h2',
      a: (_t, a) => ({ tagName: 'a', attribs: { ...a, rel: 'noopener' } }),
      img: (_t, a) => ({ tagName: 'img', attribs: { ...a, loading: 'lazy' } }),
    },
    exclusiveFilter: (f) => (f.tag === 'img' && !(f.attribs.src ?? '').match(/^(https:\/\/|assets\/|media\/)/)) || (f.tag === 'a' && !(f.attribs.href ?? '').match(/^(https:\/\/|mailto:|[a-z0-9\-/]+\.html(#[\w-]+)?$|#[\w-]+$)/)),
  });
}
export const readMinutes = (md: string) => Math.max(1, Math.round(md.split(/\s+/).filter(Boolean).length / 200));
