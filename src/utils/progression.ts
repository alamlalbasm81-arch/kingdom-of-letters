import { LETTER_IDS_ORDERED, LETTERS_MAP } from '../data/letters/index';
import type { LetterId, LetterOverride, LetterProgressSummary } from '../types';

export type LetterLockReason = 'teacher' | 'sequence' | null;

/** Returns the letter immediately preceding `letterId` in the curriculum sequence, or null for the first letter (الباء). */
export function getPreviousLetterId(letterId: LetterId): LetterId | null {
  const idx = LETTER_IDS_ORDERED.indexOf(letterId);
  if (idx <= 0) return null;
  return LETTER_IDS_ORDERED[idx - 1];
}

/** Returns the next letter after `letterId` in the curriculum sequence, or null for the last letter (الظاء). */
export function getNextLetterId(letterId: LetterId): LetterId | null {
  const idx = LETTER_IDS_ORDERED.indexOf(letterId);
  if (idx < 0 || idx + 1 >= LETTER_IDS_ORDERED.length) return null;
  return LETTER_IDS_ORDERED[idx + 1];
}

/**
 * Determines whether a letter is locked for a specific student.
 * - All letters except the first (الباء) are locked until the previous letter is mastered.
 * - Teachers can additionally close any letter class-wide via overrides[letterId].unlocked === false.
 */
export function getLetterLockReason(
  letterId: LetterId,
  letterProgress: Partial<Record<LetterId, Pick<LetterProgressSummary, 'mastered'>>>,
  overrides: Partial<Record<LetterId, Pick<LetterOverride, 'unlocked'>>> = {},
): LetterLockReason {
  if (overrides[letterId]?.unlocked === false) {
    return 'teacher';
  }
  const prevId = getPreviousLetterId(letterId);
  if (prevId && !letterProgress[prevId]?.mastered) {
    return 'sequence';
  }
  return null;
}

export function isLetterUnlockedForStudent(
  letterId: LetterId,
  letterProgress: Partial<Record<LetterId, Pick<LetterProgressSummary, 'mastered'>>>,
  overrides: Partial<Record<LetterId, Pick<LetterOverride, 'unlocked'>>> = {},
): boolean {
  return getLetterLockReason(letterId, letterProgress, overrides) === null;
}

/** A unit review adventure unlocks once the student has mastered every letter in that unit. */
export function isUnitReviewUnlockedForStudent(
  unitLetterIds: LetterId[],
  letterProgress: Partial<Record<LetterId, Pick<LetterProgressSummary, 'mastered'>>>,
): boolean {
  return unitLetterIds.every((lid) => Boolean(letterProgress[lid]?.mastered));
}

export function getLockedLetterMessage(letterId: LetterId, reason: Exclude<LetterLockReason, null>): string {
  if (reason === 'teacher') {
    return 'مُغْلَقٌ مِنَ الْمُعَلِّمَةِ';
  }
  const prevId = getPreviousLetterId(letterId);
  const prevName = prevId ? LETTERS_MAP[prevId].name.replace(/\u064F$/, '\u0650') : '';
  return prevName
    ? `يُفْتَحُ بَعْدَ إِتْقَانِ حَرْفِ ${prevName}`
    : 'مُغْلَقٌ حَتَّى إِنْهَاءِ الْحَرْفِ السَّابِقِ';
}
