// Arabic orthography helpers that strictly preserve diacritics (tashkeel) and cursive joining.

const DIACRITIC_RE = /[\u064B-\u065F\u0670\u06D6-\u06ED]/;
const NON_CONNECTING_LEFT = new Set([
  'ا', 'أ', 'إ', 'آ', 'ٱ', 'د', 'ذ', 'ر', 'ز', 'و', 'ؤ', 'ة', 'ء', 'ى',
]);
const NON_ARABIC_LETTER_RE = /[\s.,،؛؟!:«»()\-—/]/;
const ZWJ = '\u200D';

export interface ArabicCluster {
  base: string;
  text: string;
  isTarget: boolean;
  index: number;
}

/** Groups each Arabic base character together with all following combining diacritics (shadda, harakat, tanween). */
export function splitArabicClusters(word: string, matchChars: string[] = []): ArabicCluster[] {
  const targetSet = new Set(matchChars);
  const clusters: ArabicCluster[] = [];
  const chars = Array.from(word);

  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    if (DIACRITIC_RE.test(ch) && clusters.length > 0) {
      clusters[clusters.length - 1].text += ch;
    } else {
      clusters.push({
        base: ch,
        text: ch,
        isTarget: targetSet.has(ch),
        index: clusters.length,
      });
    }
  }
  return clusters;
}

/**
 * Splits a vocalized Arabic word into display runs with Zero-Width Joiners (ZWJ) inserted
 * across color-highlight span boundaries so connected Arabic letters NEVER disconnect visually.
 */
export function buildConnectedRuns(
  word: string,
  matchChars: string[],
): Array<{ text: string; isTarget: boolean; key: string }> {
  const clusters = splitArabicClusters(word, matchChars);
  if (clusters.length === 0) return [];

  const rawRuns: Array<{ start: number; end: number; isTarget: boolean }> = [];
  for (let i = 0; i < clusters.length; i += 1) {
    const prev = rawRuns[rawRuns.length - 1];
    if (prev && prev.isTarget === clusters[i].isTarget) {
      prev.end = i;
    } else {
      rawRuns.push({ start: i, end: i, isTarget: clusters[i].isTarget });
    }
  }

  return rawRuns.map((run, idx) => {
    let text = clusters
      .slice(run.start, run.end + 1)
      .map((c) => c.text)
      .join('');

    // Join to preceding cluster if preceding cluster connects leftward and current starts with an Arabic letter.
    if (run.start > 0) {
      const prevBase = clusters[run.start - 1].base;
      const currBase = clusters[run.start].base;
      if (
        !NON_ARABIC_LETTER_RE.test(prevBase) &&
        !NON_ARABIC_LETTER_RE.test(currBase) &&
        prevBase !== 'ء' &&
        currBase !== 'ء' &&
        !NON_CONNECTING_LEFT.has(prevBase)
      ) {
        text = ZWJ + text;
      }
    }

    // Join to following cluster if last cluster in this run connects leftward and next is an Arabic letter.
    if (run.end < clusters.length - 1) {
      const lastBase = clusters[run.end].base;
      const nextBase = clusters[run.end + 1].base;
      if (
        !NON_ARABIC_LETTER_RE.test(lastBase) &&
        !NON_ARABIC_LETTER_RE.test(nextBase) &&
        lastBase !== 'ء' &&
        nextBase !== 'ء' &&
        !NON_CONNECTING_LEFT.has(lastBase)
      ) {
        text = text + ZWJ;
      }
    }

    return { text, isTarget: run.isTarget, key: `${idx}-${run.start}` };
  });
}

/** Normalizes student name for consistent lookup without erasing Arabic letters. */
export function normalizeArabicName(input: string): string {
  return input
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .toLowerCase();
}

/** Formats Western digits cleanly to Arabic-Indic digits for child-facing labels when desired. */
export function toArabicDigits(value: number | string): string {
  const map = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(value).replace(/\d/g, (d) => map[Number(d)] ?? d);
}

/** Strips harakat strictly for loose diagnostic checks (never used to alter displayed content). */
export function stripDiacritics(text: string): string {
  return text.replace(/[\u064B-\u065F\u0670]/g, '');
}

/** Safe URL validator allowing root-relative/relative audio, generated image paths, or safe base64 audio data URLs. */
export function isSafeMediaUrl(url?: string): boolean {
  if (!url || typeof url !== 'string') return false;
  if (/^data:audio\/[a-zA-Z0-9.+-]+(?:;[^,]*)?;base64,[A-Za-z0-9+/=]+$/.test(url)) {
    return true;
  }
  return (
    url.startsWith('/api/audio/') ||
    url.startsWith('/src/assets/images/') ||
    url.startsWith('src/assets/images/') ||
    url.startsWith('./src/assets/images/') ||
    url.startsWith('/pwa-') ||
    url.startsWith('pwa-')
  );
}

/** Formats ISO date string cleanly in Arabic Oman locale. */
export function formatArabicDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('ar-OM', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(d);
  } catch {
    return iso.slice(0, 10);
  }
}

export function formatArabicDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('ar-OM', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return iso.slice(0, 16);
  }
}

/** Escapes CSV fields safely including spreadsheet formula-injection prefixes. */
export function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}
