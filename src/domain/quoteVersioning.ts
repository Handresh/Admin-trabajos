import { compareDescDate } from './sorting';
import type { Quote } from './types';

export interface ParsedQuoteNumber {
  baseNumber: string;
  year: number | null;
  sequence: number | null;
  version: number;
  hasVersionSuffix: boolean;
}

const VERSION_SUFFIX_PATTERN = /^(.*?)-V(\d+)$/i;
const BASE_SEQ_PATTERN = /^(?:COT|PRES)-(\d{4})-(\d+)$/i;

export function formatQuoteVersionTag(versionNumber: number): string {
  const safe = Number.isFinite(versionNumber) && versionNumber >= 1 ? Math.floor(versionNumber) : 1;
  return `V${String(safe).padStart(2, '0')}`;
}

export function parseQuoteNumber(quoteNumber: string): ParsedQuoteNumber {
  const clean = (quoteNumber || '').trim().replace(/^PRES-/i, 'COT-');
  const vMatch = VERSION_SUFFIX_PATTERN.exec(clean);
  const baseNumber = vMatch ? vMatch[1] : clean;
  const parsedVersion = vMatch ? Number.parseInt(vMatch[2], 10) : 1;
  const version = Number.isFinite(parsedVersion) && parsedVersion >= 1 ? parsedVersion : 1;

  const seqMatch = BASE_SEQ_PATTERN.exec(baseNumber);
  const year = seqMatch ? Number.parseInt(seqMatch[1], 10) : null;
  const sequence = seqMatch ? Number.parseInt(seqMatch[2], 10) : null;

  return {
    baseNumber,
    year: year && Number.isFinite(year) ? year : null,
    sequence: sequence && Number.isFinite(sequence) ? sequence : null,
    version,
    hasVersionSuffix: Boolean(vMatch),
  };
}

export function formatQuoteVersionNumber(baseNumber: string, versionNumber: number): string {
  const parsed = parseQuoteNumber(baseNumber);
  return `${parsed.baseNumber}-${formatQuoteVersionTag(versionNumber)}`;
}

export function normalizeQuoteNumberWithVersion(
  quoteNumber: string,
  versionNumber?: number,
): string {
  const parsed = parseQuoteNumber(quoteNumber);
  const effectiveVersion =
    versionNumber && Number.isFinite(versionNumber) && versionNumber >= 1
      ? Math.floor(versionNumber)
      : parsed.version;
  return `${parsed.baseNumber}-${formatQuoteVersionTag(effectiveVersion)}`;
}

export function generateNextNewQuoteNumber(
  existingNumbers: string[],
  year = new Date().getFullYear(),
): string {
  let maxSeq = 0;
  for (const code of existingNumbers) {
    const parsed = parseQuoteNumber(code);
    if (parsed.year === year && parsed.sequence !== null && parsed.sequence > maxSeq) {
      maxSeq = parsed.sequence;
    }
  }
  const next = String(maxSeq + 1).padStart(3, '0');
  return `COT-${year}-${next}-V01`;
}

export function getQuoteFamilyKey(quote: Pick<Quote, 'id' | 'versionGroupId'>): string {
  return quote.versionGroupId?.trim() || quote.id;
}

export function getQuoteVersions(target: Quote, allQuotes: Quote[]): Quote[] {
  const familyKey = getQuoteFamilyKey(target);
  const targetBase = parseQuoteNumber(target.quoteNumber).baseNumber.toLowerCase();

  return allQuotes
    .filter((q) => {
      if (getQuoteFamilyKey(q) === familyKey) return true;
      return parseQuoteNumber(q.quoteNumber).baseNumber.toLowerCase() === targetBase;
    })
    .sort((a, b) => {
      const va = a.versionNumber || parseQuoteNumber(a.quoteNumber).version;
      const vb = b.versionNumber || parseQuoteNumber(b.quoteNumber).version;
      if (va !== vb) return va - vb;
      return a.createdAt.localeCompare(b.createdAt);
    });
}

export function generateNextQuoteVersion(
  sourceQuote: Quote,
  allQuotes: Quote[],
): { versionGroupId: string; versionNumber: number; quoteNumber: string } {
  const familyKey = getQuoteFamilyKey(sourceQuote);
  const baseNumber = parseQuoteNumber(sourceQuote.quoteNumber).baseNumber;
  const family = getQuoteVersions(sourceQuote, allQuotes);
  const existingNumbers = new Set(allQuotes.map((q) => q.quoteNumber.toUpperCase()));

  let maxVersion = sourceQuote.versionNumber || parseQuoteNumber(sourceQuote.quoteNumber).version;
  for (const q of family) {
    const v = q.versionNumber || parseQuoteNumber(q.quoteNumber).version;
    if (v > maxVersion) maxVersion = v;
  }

  let nextVersion = maxVersion + 1;
  let candidate = formatQuoteVersionNumber(baseNumber, nextVersion);
  while (existingNumbers.has(candidate.toUpperCase())) {
    nextVersion += 1;
    candidate = formatQuoteVersionNumber(baseNumber, nextVersion);
  }

  return {
    versionGroupId: familyKey,
    versionNumber: nextVersion,
    quoteNumber: candidate,
  };
}

export interface QuoteFamilyGroup {
  familyKey: string;
  latest: Quote;
  versions: Quote[];
  versionCount: number;
}

export function groupQuotesByLatestVersion(quotes: Quote[]): QuoteFamilyGroup[] {
  const map = new Map<string, Quote[]>();

  for (const quote of quotes) {
    const key = getQuoteFamilyKey(quote);
    const list = map.get(key) ?? [];
    list.push(quote);
    map.set(key, list);
  }

  const groups: QuoteFamilyGroup[] = [];
  for (const [familyKey, list] of map.entries()) {
    const versions = [...list].sort((a, b) => {
      const va = a.versionNumber || parseQuoteNumber(a.quoteNumber).version;
      const vb = b.versionNumber || parseQuoteNumber(b.quoteNumber).version;
      if (va !== vb) return va - vb;
      return a.createdAt.localeCompare(b.createdAt);
    });
    const latest = versions[versions.length - 1];
    groups.push({
      familyKey,
      latest,
      versions,
      versionCount: versions.length,
    });
  }

  return groups.sort((a, b) => {
    const createdCmp = compareDescDate(a.latest.createdAt, b.latest.createdAt);
    if (createdCmp !== 0) return createdCmp;
    return compareDescDate(a.latest.updatedAt, b.latest.updatedAt);
  });
}
