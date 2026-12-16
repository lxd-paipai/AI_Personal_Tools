import { marked } from 'marked';

marked.setOptions({
  gfm: true,
  breaks: true
});

/**
 * Render Markdown safely for client preview by stripping active script/event/iframe payloads.
 */
export function renderSafeMarkdown(markdown: string): string {
  const rawHtml = marked.parse(markdown, { async: false }) as string;
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return rawHtml.replace(/<script[\s\S]*?<\/script>/gi, '');
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, 'text/html');

  const forbiddenTags = ['script', 'iframe', 'object', 'embed', 'style', 'link', 'meta', 'form'];
  for (const tag of forbiddenTags) {
    doc.querySelectorAll(tag).forEach((el) => el.remove());
  }

  doc.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim().toLowerCase();
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name);
        continue;
      }
      if ((name === 'href' || name === 'src') && (val.startsWith('javascript:') || val.startsWith('vbscript:'))) {
        el.removeAttribute(attr.name);
        continue;
      }
    }
    if (el.tagName.toLowerCase() === 'a') {
      el.setAttribute('target', '_blank');
      el.setAttribute('rel', 'noopener noreferrer');
    }
  });

  return doc.body.innerHTML;
}
