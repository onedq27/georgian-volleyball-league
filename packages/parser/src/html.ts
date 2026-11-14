/**
 * The upstream pages are 150–580 KB of ASP.NET markup. Building a DOM for them costs 15–40 ms of
 * CPU, more than a free Cloudflare Worker may spend per request, so pages are read with a
 * single-pass index of elements that carry an id, plus targeted regexes on slices.
 */
export interface El {
  id: string;
  /** Offset of the opening tag in the page. */
  index: number;
  /** Raw attribute text of the opening tag. */
  attrs: string;
  /** Text between the opening tag and the next tag (not decoded). */
  text: string;
  getAttribute(name: string): string | null;
}

export interface Doc {
  html: string;
  /** Element by exact id (first occurrence). */
  byId(id: string): El | null;
  /** Elements whose id matches, in document order. */
  matching(pattern: RegExp): El[];
  /** Page text from this element up to the next element of `list` (or `max` characters). */
  slice(el: El, list?: El[], max?: number): string;
}

const TAG_WITH_ID = /<[a-zA-Z][a-zA-Z0-9]*\b([^>]*?\bid="([^"]+)"[^>]*)>([^<]*)/g;

export function attr(attrs: string, name: string): string | null {
  const m = new RegExp(`(?:^|\\s)${name}="([^"]*)"`, 'i').exec(attrs);
  return m ? decode(m[1]) : null;
}

export function load(html: string): Doc {
  const map = new Map<string, El>();
  const order: El[] = [];
  for (const m of html.matchAll(TAG_WITH_ID)) {
    const attrs = m[1];
    const el: El = { id: m[2], index: m.index!, attrs, text: m[3], getAttribute: (n) => attr(attrs, n) };
    order.push(el);
    if (!map.has(el.id)) map.set(el.id, el);
  }
  return {
    html,
    byId: (id) => map.get(id) ?? null,
    matching: (pattern) => order.filter((el) => pattern.test(el.id)),
    slice(el, list, max = 20_000) {
      const next = list?.find((other) => other.index > el.index);
      return html.slice(el.index, Math.min(next ? next.index : html.length, el.index + max));
    },
  };
}

/** Cleaned texts of every `<p>` in a piece of markup (null for empty or dash). */
export function pTexts(markup: string): (string | null)[] {
  return [...markup.matchAll(/<p\b[^>]*>([^<]*)/g)].map((m) => clean(m[1]));
}

export function stripTags(markup: string): string | null {
  return clean(markup.replace(/<[^>]+>/g, ' '));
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

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/**
 * `07/11/2026 - 14:00` or `07 November 2026 - 14:00` → `2026-11-07T14:00`.
 * Midnight means "time not set" upstream → date only.
 */
export function parseDateTime(raw: string | null | undefined): string | null {
  const t = clean(raw);
  if (!t) return null;
  let day: string, month: string, year: string, rest: string;
  const numeric = /(\d{1,2})\/(\d{1,2})\/(\d{4})(.*)$/.exec(t);
  const named = /(\d{1,2})\s+([A-Za-z]{3})[A-Za-z]*\s+(\d{4})(.*)$/.exec(t);
  if (numeric) {
    [, day, month, year, rest] = numeric;
  } else if (named) {
    const idx = MONTHS.indexOf(named[2].toLowerCase());
    if (idx < 0) return null;
    [, day, , year, rest] = named;
    month = String(idx + 1);
  } else {
    return null;
  }
  const date = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const tm = /(\d{1,2}):(\d{2})/.exec(rest);
  if (!tm) return date;
  const time = `${tm[1].padStart(2, '0')}:${tm[2]}`;
  return time === '00:00' ? date : `${date}T${time}`;
}
