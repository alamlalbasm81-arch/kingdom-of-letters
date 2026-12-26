export const DEFAULT_CLASS_SECTIONS = [
  'أول/أول',
  'أول/ثاني',
  'أول/ثالث',
  'أول/رابع',
  'أول/خامس',
] as const;

export const UNASSIGNED_SECTION = 'غير مُسنَد';

const LEGACY_DEFAULT_SECTIONS = ['أول / ١', 'أول / ٢', 'أول / ٣', 'أول / ٤'];

/**
 * Ensures old default numbered sections migrate cleanly to the school's five named classes
 * while preserving any custom extra sections added by the teachers.
 */
export function migrateClassSections(existing?: string[]): string[] {
  if (!Array.isArray(existing) || existing.length === 0) {
    return [...DEFAULT_CLASS_SECTIONS];
  }
  const cleaned = existing.map((s) => String(s).trim()).filter(Boolean);
  if (cleaned.length === 0) {
    return [...DEFAULT_CLASS_SECTIONS];
  }
  const isOnlyLegacy = cleaned.every((s) => LEGACY_DEFAULT_SECTIONS.includes(s));
  if (isOnlyLegacy) {
    return [...DEFAULT_CLASS_SECTIONS];
  }
  return cleaned;
}

export function getSectionSortRank(section: string, configuredSections: string[] = []): number {
  const clean = (section || '').trim();
  if (!clean || clean === UNASSIGNED_SECTION) return 9999;

  const orderList =
    configuredSections.length > 0 ? configuredSections : [...DEFAULT_CLASS_SECTIONS];
  const configuredIdx = orderList.indexOf(clean);
  if (configuredIdx >= 0) return configuredIdx;

  const defaultIdx = (DEFAULT_CLASS_SECTIONS as readonly string[]).indexOf(clean);
  if (defaultIdx >= 0) return defaultIdx;

  return 500;
}

export function sortSections(sections: string[], configuredSections: string[] = []): string[] {
  return [...new Set(sections.filter(Boolean))].sort((a, b) => {
    const rankDiff = getSectionSortRank(a, configuredSections) - getSectionSortRank(b, configuredSections);
    if (rankDiff !== 0) return rankDiff;
    return a.localeCompare(b, 'ar');
  });
}

export function compareStudentsBySectionThenName(
  a: { section: string; name: string },
  b: { section: string; name: string },
  configuredSections: string[] = [],
): number {
  const rankDiff =
    getSectionSortRank(a.section, configuredSections) -
    getSectionSortRank(b.section, configuredSections);
  if (rankDiff !== 0) return rankDiff;

  const sectionCmp = (a.section || '').localeCompare(b.section || '', 'ar');
  if (sectionCmp !== 0) return sectionCmp;

  return a.name.localeCompare(b.name, 'ar');
}

export function compareAttemptsBySectionThenName(
  a: { section: string; studentName: string; completedAt: string },
  b: { section: string; studentName: string; completedAt: string },
  configuredSections: string[] = [],
): number {
  const rankDiff =
    getSectionSortRank(a.section, configuredSections) -
    getSectionSortRank(b.section, configuredSections);
  if (rankDiff !== 0) return rankDiff;

  const sectionCmp = (a.section || '').localeCompare(b.section || '', 'ar');
  if (sectionCmp !== 0) return sectionCmp;

  const nameCmp = a.studentName.localeCompare(b.studentName, 'ar');
  if (nameCmp !== 0) return nameCmp;

  return b.completedAt.localeCompare(a.completedAt);
}

export function makeSafeSectionFileSlug(section: string): string {
  if (!section || section === 'all') return 'all-classes';
  return section.replace(/[\\/:*?"<>|\s]+/g, '-');
}
