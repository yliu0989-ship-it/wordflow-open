export interface Card {
  id: string;
  en: string;
  zh: string;
}

export interface Deck {
  id: string;
  name: string;
  cards: Card[];
  queue: string[];
  rounds: number;
  started: boolean;
}

export function advance(queue: string[], action: string): string[] {
  if (!queue.length) return [];
  if (action === 'known') return queue.slice(1);
  if (action === 'next') {
    const rest = queue.slice(1);
    rest.splice(Math.min(2, rest.length), 0, queue[0]);
    return rest;
  }
  return [...queue];
}

// Keep progress for unchanged words; new or replaced English words enter the study queue.
export function reconcileQueue(previousCards: Card[], nextCards: Card[], queue: string[]): string[] {
  const previous = new Map(previousCards.map((c) => [c.id, c.en.trim().toLowerCase()]));
  const remaining = new Set(nextCards.map((c) => c.id));
  const next = queue.filter((id) => remaining.has(id));
  const queued = new Set(next);
  for (const card of nextCards) {
    if (previous.get(card.id) !== card.en.trim().toLowerCase() && !queued.has(card.id)) {
      next.push(card.id);
      queued.add(card.id);
    }
  }
  return next;
}

export function parseLines(text: string): Array<{ en: string; zh: string }> {
  const rows: Array<{ en: string; zh: string }> = [];
  const seen = new Set<string>();
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const cells: string[] = [];
    let value = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (quoted && line[i + 1] === '"') {
          value += '"';
          i++;
        } else {
          quoted = !quoted;
        }
      } else if (!quoted && ['\t', ',', '|'].includes(ch)) {
        cells.push(value.trim());
        value = '';
      } else {
        value += ch;
      }
    }
    if (quoted) throw new Error('有一行引号未闭合，请检查词表。');
    cells.push(value.trim());
    const en = cells[0];
    const zh = cells.slice(1).join('；');
    if (/^(english|word|英文|单词)$/i.test(en) && /中文|chinese|meaning|translation|definition/i.test(zh)) {
      continue;
    }
    if (!en || en.length > 120 || !/[a-z]/i.test(en)) {
      throw new Error('每行请以英文单词或短语开头，最多 120 个字符。');
    }
    if (seen.has(en.toLowerCase())) continue;
    seen.add(en.toLowerCase());
    rows.push({ en, zh });
  }
  return rows;
}

export function isValidDeck(d: unknown): d is Deck {
  if (!d || typeof d !== 'object') return false;
  const candidate = d as Record<string, unknown>;
  if (
    typeof candidate.id !== 'string' ||
    typeof candidate.name !== 'string' ||
    !Array.isArray(candidate.cards) ||
    candidate.cards.length === 0 ||
    candidate.cards.length > 200 ||
    !Array.isArray(candidate.queue) ||
    typeof candidate.rounds !== 'number' ||
    typeof candidate.started !== 'boolean'
  ) {
    return false;
  }
  const cards = candidate.cards as unknown[];
  const ids = new Set<string>();
  for (const item of cards) {
    if (!item || typeof item !== 'object') return false;
    const c = item as Record<string, unknown>;
    if (
      typeof c.id !== 'string' ||
      typeof c.en !== 'string' ||
      !c.en.trim() ||
      typeof c.zh !== 'string'
    ) {
      return false;
    }
    ids.add(c.id);
  }
  if (ids.size !== cards.length) return false;
  const queueIds = new Set<string>();
  for (const q of candidate.queue) {
    if (typeof q !== 'string' || !ids.has(q) || queueIds.has(q)) return false;
    queueIds.add(q);
  }
  return true;
}

export const demoCards: Card[] = (
  [
    ['take your time', '慢慢来；不用着急'],
    ['remarkable', '非凡的；引人注目的'],
    ['look forward to', '期待；盼望'],
    ['keep in mind', '记住；牢记'],
    ['curious', '好奇的；求知欲强的'],
    ['make a difference', '产生影响；起作用'],
    ['at your own pace', '按照自己的节奏'],
    ['consistent', '始终如一的；持续稳定的'],
    ['put up with', '忍受；容忍'],
    ['a little at a time', '一次一点；循序渐进'],
  ] as const
).map(([en, zh], i) => ({ id: `demo-${i}`, en, zh }));

export function createDemoDeck(): Deck {
  return {
    id: 'first',
    name: '从日常表达开始',
    cards: demoCards.map((c) => ({ ...c })),
    queue: demoCards.map((c) => c.id),
    rounds: 0,
    started: false,
  };
}
