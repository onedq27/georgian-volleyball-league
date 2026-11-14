import { parse as parseHtml, type HTMLElement } from 'node-html-parser';

export type El = HTMLElement;

export interface Doc {
  root: El;
  /** Element by exact id. */
  byId(id: string): El | null;
  /** Ids ending with the given suffix, in document order. */
  idsEndingWith(suffix: string): string[];
}

export function load(html: string): Doc {
  const root = parseHtml(html, { blockTextElements: { script: false, style: false, noscript: false } });
  const map = new Map<string, El>();
  const order: string[] = [];
  for (const el of root.querySelectorAll('[id]')) {
    const id = el.getAttribute('id');
    if (id && !map.has(id)) {
      map.set(id, el);
      order.push(id);
    }
  }
  return {
    root,
    byId: (id) => map.get(id) ?? null,
    idsEndingWith: (suffix) => order.filter((id) => id.endsWith(suffix)),
  };
}

const ENTITIES: Record<string, string> = {
  '&nbsp;': ' ', '&amp;': '&', '&quot;': '"', '&#39;': "'", '&lt;': '<', '&gt;': '>',
};

export function decode(s: string): string {
  return s
    .replace(/&(nbsp|amp|quot|lt|gt|#39);/g, (m) => ENTITIES[m] ?? m)
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
}

/** Trimmed, entity-decoded, whitespace-collapsed text; null when empty or a lone dash. */
export function text(el: El | null | undefined): string | null {
  if (!el) return null;
  return clean(el.text);
}

export function clean(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const t = decode(raw).replace(/\s+/g, ' ').trim();
  return t === '' || t === '-' ? null : t;
}

export function int(raw: string | null | undefined): number | null {
  const t = clean(raw);
  if (t === null || !/^-?\d+$/.test(t)) return null;
  return Number(t);
}

export function float(raw: string | null | undefined): number | null {
  const t = clean(raw);
  if (t === null) return null;
  const n = Number(t.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/** Numeric query parameter out of any string containing a URL (handles &amp;). */
export function intParam(s: string | null | undefined, name: string): number | null {
  if (!s) return null;
  const m = new RegExp(`[?&;]${name}=(\\d+)`, 'i').exec(decode(s));
  return m ? Number(m[1]) : null;
}

export function teamIdFromLogo(s: string | null | undefined): number | null {
  if (!s) return null;
  const m = /TeamLogo_(\d+)/.exec(s);
  return m ? Number(m[1]) : null;
}

/** `07/11/2026 - 14:00` → `2026-11-07T14:00`; midnight means "time not set" → date only. */
export function parseDateTime(raw: string | null | undefined): string | null {
  const t = clean(raw);
  if (!t) return null;
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s*-?\s*(\d{1,2}):(\d{2}))?/.exec(t);
  if (!m) return null;
  const date = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  if (m[4] === undefined) return date;
  const time = `${m[4].padStart(2, '0')}:${m[5]}`;
  return time === '00:00' ? date : `${date}T${time}`;
}
