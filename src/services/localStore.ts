import { LETTER_IDS_ORDERED, LETTERS_MAP } from '../data/letters/index';
import { getCanonicalQuestions } from '../data/questionBuilder';
import { DEFAULT_APP_SETTINGS, UNITS } from '../data/units';
import type {
  AdaptiveLevel,
  AdventureId,
  AppSettings,
  AttemptAnswerSubmission,
  AttemptRecord,
  GameId,
  LetterId,
  LetterOverride,
  LetterProgressSummary,
  QueuedAttemptPayload,
  ReviewId,
  SkillKey,
  StudentProfile,
  TeacherNotification,
} from '../types';
import { normalizeArabicName } from '../utils/arabic';
import {
  getLetterLockReason,
  getLockedLetterMessage,
  isUnitReviewUnlockedForStudent,
} from '../utils/progression';
import {
  compareStudentsBySectionThenName,
  DEFAULT_CLASS_SECTIONS,
  migrateClassSections,
} from '../utils/sections';

const LOCAL_DB_KEY = 'kingdom_static_host_db_v1';

interface LocalStoredStudent {
  id: string;
  name: string;
  normalizedName: string;
  codeSalt: string;
  codeHash: string;
  grade: string;
  section: string;
  avatarId: string;
  createdAt: string;
  lastActiveAt: string;
  gameDrafts: Record<string, { stepIndex: number; savedAt: string; data?: Record<string, unknown> }>;
}

interface LocalStoredDatabase {
  version: number;
  settings: AppSettings;
  teacherCredential: { salt: string; hash: string; claimedAt: string } | null;
  students: LocalStoredStudent[];
  attempts: AttemptRecord[];
  overrides: Partial<Record<LetterId, LetterOverride>>;
  notifications: TeacherNotification[];
}

const ALL_SKILLS: SkillKey[] = [
  'visual_recognition',
  'letter_forms',
  'sound_discrimination',
  'syllable_synthesis',
  'word_reading',
];

const VALID_AVATARS = new Set(['salim', 'maryam', 'hamad', 'aisha', 'yusuf', 'fatima']);

function randomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function randomSalt(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint8Array(16);
    crypto.getRandomValues(arr);
    return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
}

async function sha256Hex(message: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(message);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Deterministic fallback hash if Web Crypto is unavailable in an insecure context
  let h1 = 0xdeadbeef ^ message.length;
  let h2 = 0x41c6ce57 ^ message.length;
  for (let i = 0; i < message.length; i += 1) {
    const ch = message.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}

async function hashSecretLocal(secret: string, salt?: string): Promise<{ salt: string; hash: string }> {
  const usedSalt = salt ?? randomSalt();
  const hash = await sha256Hex(`${usedSalt}:${secret}:kingdom_v1`);
  return { salt: usedSalt, hash };
}

async function verifySecretLocal(secret: string, salt: string, expectedHash: string): Promise<boolean> {
  const { hash } = await hashSecretLocal(secret, salt);
  if (hash.length !== expectedHash.length) return false;
  let diff = 0;
  for (let i = 0; i < hash.length; i += 1) {
    diff |= hash.charCodeAt(i) ^ expectedHash.charCodeAt(i);
  }
  return diff === 0;
}

function createInitialLocalDb(): LocalStoredDatabase {
  const overrides: Partial<Record<LetterId, LetterOverride>> = {};
  const now = new Date().toISOString();
  for (const id of LETTER_IDS_ORDERED) {
    overrides[id] = {
      letterId: id,
      unlocked: true,
      reviewStatus: 'needs_teacher_review',
      audioMap: {},
      updatedAt: now,
    };
  }
  return {
    version: 1,
    settings: { ...DEFAULT_APP_SETTINGS },
    teacherCredential: null,
    students: [],
    attempts: [],
    overrides,
    notifications: [],
  };
}

function loadLocalDb(): LocalStoredDatabase {
  const base = createInitialLocalDb();
  if (typeof window === 'undefined') return base;
  try {
    const raw = window.localStorage.getItem(LOCAL_DB_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<LocalStoredDatabase>;
    const mergedSettings = { ...base.settings, ...(parsed.settings ?? {}) };
    if (!mergedSettings.teacherName || mergedSettings.teacherName === 'أمل الشبلية') {
      mergedSettings.teacherName = DEFAULT_APP_SETTINGS.teacherName;
    }
    mergedSettings.sections = migrateClassSections(mergedSettings.sections);
    return {
      ...base,
      ...parsed,
      settings: mergedSettings,
      overrides: { ...base.overrides, ...(parsed.overrides ?? {}) },
      students: Array.isArray(parsed.students) ? parsed.students : [],
      attempts: Array.isArray(parsed.attempts) ? parsed.attempts : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      teacherCredential: parsed.teacherCredential ?? null,
    };
  } catch {
    return base;
  }
}

function saveLocalDb(db: LocalStoredDatabase): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(db));
  } catch {
    // Ignore storage quota errors
  }
}

function buildLocalStudentProfile(student: LocalStoredStudent, db: LocalStoredDatabase): StudentProfile {
  const threshold = db.settings.masteryThreshold || 80;
  const studentAttempts = db.attempts.filter((a) => a.studentId === student.id);

  const gameBestStars = new Map<string, number>();
  const letterGamesSet = new Map<LetterId, Set<GameId>>();
  const letterAssessments = new Map<LetterId, AttemptRecord[]>();
  const letterLastActivity = new Map<LetterId, string>();
  const completedReviews = {} as Record<ReviewId, { bestMastery: number; stars: number; completedAt: string }>;

  const skillMasteredHits: Record<SkillKey, number> = {
    visual_recognition: 0,
    letter_forms: 0,
    sound_discrimination: 0,
    syllable_synthesis: 0,
    word_reading: 0,
  };
  const skillTotals: Record<SkillKey, number> = {
    visual_recognition: 0,
    letter_forms: 0,
    sound_discrimination: 0,
    syllable_synthesis: 0,
    word_reading: 0,
  };

  for (const att of studentAttempts) {
    if (att.adventureId.startsWith('review_')) {
      const rid = att.adventureId as ReviewId;
      const prev = completedReviews[rid];
      if (!prev || att.masteryPercent >= prev.bestMastery) {
        completedReviews[rid] = {
          bestMastery: Math.max(prev?.bestMastery ?? 0, att.masteryPercent),
          stars: Math.max(prev?.stars ?? 0, att.starsEarned),
          completedAt: att.completedAt,
        };
      }
      const reviewKey = `review:${rid}`;
      gameBestStars.set(reviewKey, Math.max(gameBestStars.get(reviewKey) ?? 0, att.starsEarned));
    } else {
      const lid = att.adventureId as LetterId;
      const prevLast = letterLastActivity.get(lid);
      if (!prevLast || att.completedAt > prevLast) {
        letterLastActivity.set(lid, att.completedAt);
      }
      if (att.mode === 'game' && att.gameId) {
        const key = `${lid}:${att.gameId}`;
        gameBestStars.set(key, Math.max(gameBestStars.get(key) ?? 0, att.starsEarned));
        if (!letterGamesSet.has(lid)) letterGamesSet.set(lid, new Set());
        letterGamesSet.get(lid)!.add(att.gameId);
      } else if (att.mode === 'assessment') {
        const key = `${lid}:assessment`;
        gameBestStars.set(key, Math.max(gameBestStars.get(key) ?? 0, att.starsEarned));
        if (!letterAssessments.has(lid)) letterAssessments.set(lid, []);
        letterAssessments.get(lid)!.push(att);
      }
    }

    for (const sk of att.masteredSkills) {
      skillMasteredHits[sk] += 1;
      skillTotals[sk] += 1;
    }
    for (const sk of att.supportSkills) {
      skillTotals[sk] += 1;
    }
  }

  let totalStars = 0;
  gameBestStars.forEach((v) => {
    totalStars += v;
  });

  const letterProgress = {} as Record<LetterId, LetterProgressSummary>;
  let masteredLettersCount = 0;
  let completionSum = 0;

  for (const lid of LETTER_IDS_ORDERED) {
    const gamesDone = Array.from(letterGamesSet.get(lid) ?? []);
    let letterStars = 0;
    for (const gid of gamesDone) {
      letterStars += gameBestStars.get(`${lid}:${gid}`) ?? 0;
    }
    letterStars += gameBestStars.get(`${lid}:assessment`) ?? 0;

    const assessments = (letterAssessments.get(lid) ?? []).sort((a, b) =>
      a.completedAt.localeCompare(b.completedAt),
    );
    const bestAssessmentMastery =
      assessments.length > 0 ? Math.max(...assessments.map((a) => a.masteryPercent)) : null;
    const latestAssessmentMastery =
      assessments.length > 0 ? assessments[assessments.length - 1].masteryPercent : null;

    const mastered = bestAssessmentMastery !== null && bestAssessmentMastery >= threshold;
    if (mastered) masteredLettersCount += 1;

    const gamesRatio = Math.min(gamesDone.length / 8, 1);
    const assessmentRatio = bestAssessmentMastery !== null ? Math.min(bestAssessmentMastery / 100, 1) : 0;
    const completionPercent = Math.round(gamesRatio * 60 + assessmentRatio * 40);
    completionSum += completionPercent;

    letterProgress[lid] = {
      letterId: lid,
      gameStars: letterStars,
      completedGames: gamesDone,
      bestAssessmentMastery,
      latestAssessmentMastery,
      assessmentAttempts: assessments.length,
      mastered,
      completionPercent,
      lastActivityAt: letterLastActivity.get(lid) ?? null,
    };
  }

  const skillScores: Record<SkillKey, number | null> = {
    visual_recognition: null,
    letter_forms: null,
    sound_discrimination: null,
    syllable_synthesis: null,
    word_reading: null,
  };
  const strongSkills: SkillKey[] = [];
  const weakSkills: SkillKey[] = [];

  for (const sk of ALL_SKILLS) {
    if (skillTotals[sk] > 0) {
      const pct = Math.round((skillMasteredHits[sk] / skillTotals[sk]) * 100);
      skillScores[sk] = pct;
      if (pct >= threshold) strongSkills.push(sk);
      else weakSkills.push(sk);
    }
  }

  const overallProgressPercent = Math.round(completionSum / LETTER_IDS_ORDERED.length);
  const assessedScores = Object.values(letterProgress)
    .map((lp) => lp.bestAssessmentMastery)
    .filter((v): v is number => v !== null);
  const avgMastery =
    assessedScores.length > 0
      ? assessedScores.reduce((a, b) => a + b, 0) / assessedScores.length
      : 0;

  let adaptiveLevel: AdaptiveLevel = 'explorer';
  if (masteredLettersCount >= 8 || (masteredLettersCount >= 4 && avgMastery >= 88)) {
    adaptiveLevel = 'creator';
  } else if (masteredLettersCount >= 2 || (assessedScores.length >= 2 && avgMastery >= 70)) {
    adaptiveLevel = 'adventurer';
  }

  const badges: string[] = [];
  if (masteredLettersCount >= 3 || (skillScores.visual_recognition ?? 0) >= 80) {
    badges.push('badge_explorer');
  }
  if ((skillScores.sound_discrimination ?? 0) >= 80) {
    badges.push('badge_sounds');
  }
  if ((skillScores.syllable_synthesis ?? 0) >= 80) {
    badges.push('badge_syllables');
  }
  if (masteredLettersCount >= 10 || (skillScores.word_reading ?? 0) >= 80) {
    badges.push('badge_reader');
  }
  if (masteredLettersCount >= 15 || (skillScores.letter_forms ?? 0) >= 80) {
    badges.push('badge_engineer');
  }
  if (masteredLettersCount === LETTER_IDS_ORDERED.length) {
    badges.push('crown_creator');
  }

  return {
    id: student.id,
    name: student.name,
    grade: student.grade,
    section: student.section,
    avatarId: student.avatarId,
    createdAt: student.createdAt,
    lastActiveAt: student.lastActiveAt,
    totalStars,
    masteredLettersCount,
    overallProgressPercent,
    adaptiveLevel,
    skillScores,
    weakSkills,
    strongSkills,
    letterProgress,
    completedReviews,
    badges,
    gameDrafts: student.gameDrafts ?? {},
  };
}

async function findLocalStudent(
  db: LocalStoredDatabase,
  rawName: string,
  code: string,
): Promise<LocalStoredStudent | null> {
  const norm = normalizeArabicName(rawName);
  const candidates = db.students.filter((s) => s.normalizedName === norm);
  for (const candidate of candidates) {
    if (await verifySecretLocal(code, candidate.codeSalt, candidate.codeHash)) {
      return candidate;
    }
  }
  return null;
}

function isValidLocalAdventureId(id: string): id is AdventureId {
  if (id in LETTERS_MAP) return true;
  return UNITS.some((u) => u.reviewId === id);
}

// ======================== EXPORTED STATIC-HOST HANDLERS ========================

export function localFetchCurriculum() {
  const db = loadLocalDb();
  return {
    settings: db.settings,
    overrides: db.overrides,
    storageMode: 'browser_local_storage',
    firebaseConnected: false,
  };
}

export async function localRegisterStudent(
  name: string,
  code: string,
  avatarId = 'salim',
  section = '',
) {
  const rawName = name.trim();
  const rawCode = code.trim();
  const rawSection = section.trim();
  if (rawName.length < 2 || rawName.length > 48) {
    throw new Error('اكْتُبِ اسْمَكَ الصَّحِيحَ (حَرْفَيْنِ عَلَى الْأَقَلِّ).');
  }
  if (rawCode.length < 2 || rawCode.length > 32) {
    throw new Error('اخْتَرْ رَمْزًا تُحِبُّهُ (حَرْفَيْنِ أَوْ رَقْمَيْنِ عَلَى الْأَقَلِّ).');
  }

  const db = loadLocalDb();
  const allowedSections =
    db.settings.sections.length > 0 ? db.settings.sections : [...DEFAULT_CLASS_SECTIONS];
  if (!rawSection || !allowedSections.includes(rawSection)) {
    throw new Error('اخْتَرْ صَفَّكَ أَوَّلًا.');
  }

  const collision = await findLocalStudent(db, rawName, rawCode);
  if (collision) {
    throw new Error(
      'هَذَا الِاسْمُ وَالرَّمْزُ مُسْتَخْدَمَانِ مَعًا، اخْتَرْ رَمْزًا آخَرَ أَوْ اضْغَطْ «أُتَابِعُ مُغَامَرَتِي».',
    );
  }

  const { salt, hash } = await hashSecretLocal(rawCode);
  const now = new Date().toISOString();
  const cleanName = rawName.replace(/\s+/g, ' ');
  const student: LocalStoredStudent = {
    id: randomId(),
    name: cleanName,
    normalizedName: normalizeArabicName(cleanName),
    codeSalt: salt,
    codeHash: hash,
    grade: DEFAULT_APP_SETTINGS.gradeLabel,
    section: rawSection,
    avatarId: VALID_AVATARS.has(avatarId) ? avatarId : 'salim',
    createdAt: now,
    lastActiveAt: now,
    gameDrafts: {},
  };

  db.students.push(student);
  saveLocalDb(db);

  return {
    token: `local_student:${student.id}`,
    isNew: true,
    student: buildLocalStudentProfile(student, db),
    settings: db.settings,
  };
}

export async function localLoginStudent(name: string, code: string) {
  const rawName = name.trim();
  const rawCode = code.trim();
  if (!rawName || !rawCode) {
    throw new Error('اكْتُبِ اسْمَكَ وَرَمْزَكَ لِمُتَابَعَةِ مُغَامَرَتِكَ.');
  }

  const db = loadLocalDb();
  const student = await findLocalStudent(db, rawName, rawCode);
  if (!student) {
    throw new Error(
      'لَمْ نَجِدْ مَلَفًّا بِهَذَا الِاسْمِ وَالرَّمْزِ عَلَى هَذَا الْجِهَازِ. تَأَكَّدْ مِنْهُمَا أَوْ اخْتَرْ «أَبْدَأُ مُغَامَرَتِي».',
    );
  }

  student.lastActiveAt = new Date().toISOString();
  saveLocalDb(db);

  return {
    token: `local_student:${student.id}`,
    isNew: false,
    student: buildLocalStudentProfile(student, db),
    settings: db.settings,
  };
}

export function localFetchCurrentStudent(studentId: string) {
  const db = loadLocalDb();
  const student = db.students.find((s) => s.id === studentId);
  if (!student) {
    throw new Error('حِسَابُ الطَّالِبِ غَيْرُ مَوْجُودٍ.');
  }
  return {
    student: buildLocalStudentProfile(student, db),
    settings: db.settings,
  };
}

export function localUpdateStudentAvatar(studentId: string, avatarId: string) {
  if (!VALID_AVATARS.has(avatarId)) {
    throw new Error('الشَّخْصِيَّةُ غَيْرُ صَالِحَةٍ.');
  }
  const db = loadLocalDb();
  const student = db.students.find((s) => s.id === studentId);
  if (!student) {
    throw new Error('حِسَابُ الطَّالِبِ غَيْرُ مَوْجُودٍ.');
  }
  student.avatarId = avatarId;
  student.lastActiveAt = new Date().toISOString();
  saveLocalDb(db);
  return { student: buildLocalStudentProfile(student, db) };
}

export function localSaveStudentDraft(studentId: string, key: string, stepIndex: number, clear = false): void {
  const db = loadLocalDb();
  const student = db.students.find((s) => s.id === studentId);
  if (!student) return;
  student.gameDrafts = student.gameDrafts ?? {};
  if (clear) {
    delete student.gameDrafts[key];
  } else {
    student.gameDrafts[key] = {
      stepIndex: Math.max(0, Math.min(50, Math.floor(stepIndex))),
      savedAt: new Date().toISOString(),
    };
  }
  saveLocalDb(db);
}

export function localSubmitStudentAttempt(payload: QueuedAttemptPayload): {
  saved: boolean;
  duplicate: boolean;
  record: AttemptRecord;
  student: StudentProfile;
} {
  const db = loadLocalDb();
  const student = db.students.find((s) => s.id === payload.studentId);
  if (!student) {
    throw new Error('حِسَابُ الطَّالِبِ غَيْرُ مَوْجُودٍ.');
  }
  if (!isValidLocalAdventureId(payload.adventureId)) {
    throw new Error('الْمُغَامَرَةُ غَيْرُ مَوْجُودَةٍ.');
  }

  const existing = db.attempts.find(
    (a) => a.studentId === student.id && a.attemptId === payload.attemptId,
  );
  if (existing) {
    return {
      saved: true,
      duplicate: true,
      record: existing,
      student: buildLocalStudentProfile(student, db),
    };
  }

  // Enforce sequential & teacher unlock checks matching server rules
  const currentProfile = buildLocalStudentProfile(student, db);
  if (payload.adventureId.startsWith('review_')) {
    const unit = UNITS.find((u) => u.reviewId === payload.adventureId);
    if (unit && !isUnitReviewUnlockedForStudent(unit.letterIds, currentProfile.letterProgress)) {
      throw new Error('تُفْتَحُ الْمُرَاجَعَةُ بَعْدَ إِتْقَانِ جَمِيعِ حُرُوفِ الْمِحْوَرِ.');
    }
  } else {
    const lockReason = getLetterLockReason(
      payload.adventureId as LetterId,
      currentProfile.letterProgress,
      db.overrides,
    );
    if (lockReason) {
      throw new Error(getLockedLetterMessage(payload.adventureId as LetterId, lockReason));
    }
  }

  const now = new Date().toISOString();
  const safeCompletedAt =
    payload.completedAt && !Number.isNaN(Date.parse(payload.completedAt))
      ? new Date(payload.completedAt).toISOString()
      : now;

  let totalQuestions = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let firstTryNoHintCorrect = 0;
  let attemptsTotal = 0;
  let hintsUsed = 0;
  let masteryPercent = 0;
  let starsEarned = 1;
  const masteredSkillsSet = new Set<SkillKey>();
  const supportSkillsSet = new Set<SkillKey>();

  if (payload.mode === 'assessment' || payload.mode === 'review') {
    const canonical = getCanonicalQuestions(payload.adventureId, db.overrides);
    const byId = new Map(canonical.map((q) => [q.id, q]));
    const answers: AttemptAnswerSubmission[] = Array.isArray(payload.answers) ? payload.answers : [];
    const seenQ = new Set<string>();
    const perSkill: Record<SkillKey, { ok: number; total: number }> = {
      visual_recognition: { ok: 0, total: 0 },
      letter_forms: { ok: 0, total: 0 },
      sound_discrimination: { ok: 0, total: 0 },
      syllable_synthesis: { ok: 0, total: 0 },
      word_reading: { ok: 0, total: 0 },
    };

    for (const ans of answers) {
      if (!ans || typeof ans.questionId !== 'string' || seenQ.has(ans.questionId)) continue;
      const q = byId.get(ans.questionId);
      if (!q) continue;
      seenQ.add(ans.questionId);

      const attCount = Math.max(1, Math.min(20, Math.floor(Number(ans.attemptsCount) || 1)));
      const hUsed = Math.max(0, Math.min(10, Math.floor(Number(ans.hintsUsed) || 0)));
      const firstIsRight = String(ans.firstAnswer ?? '').trim() === q.correctAnswer.trim();
      const finalIsRight = String(ans.finalAnswer ?? '').trim() === q.correctAnswer.trim();

      attemptsTotal += attCount;
      hintsUsed += hUsed;
      perSkill[q.skill].total += 1;

      if (finalIsRight) correctCount += 1;
      wrongCount += Math.max(0, attCount - (finalIsRight ? 1 : 0));

      if (firstIsRight && hUsed === 0) {
        firstTryNoHintCorrect += 1;
        perSkill[q.skill].ok += 1;
      }
    }

    totalQuestions = canonical.length;
    masteryPercent =
      totalQuestions > 0 ? Math.round((firstTryNoHintCorrect / totalQuestions) * 100) : 0;

    const threshold = db.settings.masteryThreshold || 80;
    for (const sk of ALL_SKILLS) {
      if (perSkill[sk].total > 0) {
        const pct = (perSkill[sk].ok / perSkill[sk].total) * 100;
        if (pct >= threshold) masteredSkillsSet.add(sk);
        else supportSkillsSet.add(sk);
      }
    }

    if (masteryPercent >= 90) starsEarned = 3;
    else if (masteryPercent >= threshold) starsEarned = 2;
    else if (correctCount > 0) starsEarned = 1;
    else starsEarned = 0;
  } else {
    const c = Math.max(0, Math.min(50, Math.floor(Number(payload.correctCount) || 0)));
    const w = Math.max(0, Math.min(100, Math.floor(Number(payload.wrongCount) || 0)));
    const h = Math.max(0, Math.min(50, Math.floor(Number(payload.hintsUsed) || 0)));
    correctCount = c;
    wrongCount = w;
    hintsUsed = h;
    totalQuestions = Math.max(1, c);
    attemptsTotal = Math.max(c, c + w);
    firstTryNoHintCorrect = Math.max(0, c - Math.min(c, w + h));
    masteryPercent = Math.round((firstTryNoHintCorrect / totalQuestions) * 100);
    starsEarned = Math.max(1, Math.min(3, Math.floor(Number(payload.starsRequested) || 2)));
  }

  const record: AttemptRecord = {
    attemptId: payload.attemptId.slice(0, 80),
    studentId: student.id,
    studentName: student.name,
    grade: student.grade,
    section: student.section,
    adventureId: payload.adventureId,
    mode: payload.mode,
    gameId: payload.gameId,
    challengeName: String(payload.challengeName || 'تحدٍّ تعليمي').trim().slice(0, 100),
    completedAt: safeCompletedAt,
    correctCount,
    wrongCount,
    totalQuestions,
    firstTryNoHintCorrect,
    attemptsTotal,
    hintsUsed,
    masteryPercent,
    starsEarned,
    masteredSkills: Array.from(masteredSkillsSet),
    supportSkills: Array.from(supportSkillsSet),
    serverVerified: true,
  };

  db.attempts.push(record);
  student.lastActiveAt = now;

  const draftKey = `${payload.adventureId}:${payload.gameId ?? payload.mode}`;
  if (student.gameDrafts && draftKey in student.gameDrafts) {
    delete student.gameDrafts[draftKey];
  }

  db.notifications.unshift({
    id: randomId(),
    studentId: student.id,
    studentName: student.name,
    section: student.section,
    adventureId: payload.adventureId,
    challengeName: record.challengeName,
    mode: payload.mode,
    masteryPercent: record.masteryPercent,
    starsEarned: record.starsEarned,
    createdAt: now,
    read: false,
  });
  if (db.notifications.length > 200) {
    db.notifications = db.notifications.slice(0, 200);
  }

  saveLocalDb(db);
  return {
    saved: true,
    duplicate: false,
    record,
    student: buildLocalStudentProfile(student, db),
  };
}

// ======================== TEACHER HANDLERS ========================

export function localFetchTeacherStatus(hasSessionToken: boolean) {
  const db = loadLocalDb();
  const claimed = Boolean(db.teacherCredential);
  return {
    configured: claimed,
    viaEnv: false,
    needsClaim: !claimed,
    authenticated: hasSessionToken && claimed,
  };
}

export async function localClaimTeacherPasscode(passcode: string): Promise<{ token: string }> {
  const db = loadLocalDb();
  if (db.teacherCredential) {
    throw new Error('تم إعداد كلمة مرور المعلمة مسبقًا.');
  }
  const clean = passcode.trim();
  if (clean.length < 6 || clean.length > 64) {
    throw new Error('يجب أن تتكوّن كلمة المرور من ٦ أحرف أو أرقام على الأقل.');
  }
  const { salt, hash } = await hashSecretLocal(clean);
  db.teacherCredential = { salt, hash, claimedAt: new Date().toISOString() };
  saveLocalDb(db);
  return { token: 'local_teacher_session' };
}

export async function localLoginTeacher(passcode: string): Promise<{ token: string }> {
  const db = loadLocalDb();
  if (!db.teacherCredential) {
    throw new Error('يرجى إعداد كلمة مرور المعلمة أولًا.');
  }
  const valid = await verifySecretLocal(
    passcode.trim(),
    db.teacherCredential.salt,
    db.teacherCredential.hash,
  );
  if (!valid) {
    throw new Error('كلمة المرور غير صحيحة.');
  }
  return { token: 'local_teacher_session' };
}

export function localFetchTeacherOverview() {
  const db = loadLocalDb();
  return {
    settings: db.settings,
    students: db.students
      .map((s) => buildLocalStudentProfile(s, db))
      .sort((a, b) => compareStudentsBySectionThenName(a, b, db.settings.sections)),
    attempts: db.attempts.slice().sort((a, b) => b.completedAt.localeCompare(a.completedAt)),
    overrides: db.overrides,
    notifications: db.notifications,
    storageMode: 'browser_local_storage',
    firebaseConnected: false,
  };
}

export async function localTeacherCreateStudent(input: {
  name: string;
  code: string;
  section: string;
  avatarId: string;
}): Promise<{ student: StudentProfile }> {
  const name = input.name.trim();
  const code = input.code.trim();
  const section = input.section.trim() || DEFAULT_CLASS_SECTIONS[0];
  if (name.length < 2 || name.length > 48) {
    throw new Error('يرجى إدخال اسم الطالب (حرفين على الأقل).');
  }
  if (code.length < 2 || code.length > 32) {
    throw new Error('يرجى إدخال رمز دخول للطالب (حرفين أو رقمين على الأقل).');
  }
  const db = loadLocalDb();
  if (await findLocalStudent(db, name, code)) {
    throw new Error('يوجد طالب مسجل بالاسم والرمز نفسيهما. يرجى اختيار رمز مختلف.');
  }
  const { salt, hash } = await hashSecretLocal(code);
  const now = new Date().toISOString();
  const cleanName = name.replace(/\s+/g, ' ');
  const student: LocalStoredStudent = {
    id: randomId(),
    name: cleanName,
    normalizedName: normalizeArabicName(cleanName),
    codeSalt: salt,
    codeHash: hash,
    grade: DEFAULT_APP_SETTINGS.gradeLabel,
    section,
    avatarId: VALID_AVATARS.has(input.avatarId) ? input.avatarId : 'salim',
    createdAt: now,
    lastActiveAt: now,
    gameDrafts: {},
  };
  db.students.push(student);
  if (section !== 'غير مُسنَد' && !db.settings.sections.includes(section)) {
    db.settings.sections.push(section);
  }
  saveLocalDb(db);
  return { student: buildLocalStudentProfile(student, db) };
}

export async function localTeacherUpdateStudent(
  id: string,
  input: { name?: string; section?: string; newCode?: string },
): Promise<{ student: StudentProfile }> {
  const db = loadLocalDb();
  const student = db.students.find((s) => s.id === id);
  if (!student) {
    throw new Error('الطالب غير موجود.');
  }
  if (typeof input.name === 'string') {
    const clean = input.name.trim().replace(/\s+/g, ' ');
    if (clean.length < 2 || clean.length > 48) {
      throw new Error('الاسم غير صالح.');
    }
    student.name = clean;
    student.normalizedName = normalizeArabicName(clean);
    for (const att of db.attempts) {
      if (att.studentId === student.id) att.studentName = clean;
    }
    for (const notif of db.notifications) {
      if (notif.studentId === student.id) notif.studentName = clean;
    }
  }
  if (typeof input.section === 'string') {
    const sec = input.section.trim().slice(0, 32) || 'غير مُسنَد';
    student.section = sec;
    for (const att of db.attempts) {
      if (att.studentId === student.id) att.section = sec;
    }
    for (const notif of db.notifications) {
      if (notif.studentId === student.id) notif.section = sec;
    }
  }
  if (typeof input.newCode === 'string' && input.newCode.trim().length >= 2) {
    const newCode = input.newCode.trim().slice(0, 32);
    const conflict = await findLocalStudent(db, student.name, newCode);
    if (conflict && conflict.id !== student.id) {
      throw new Error('هذا الرمز مستخدم لطالب آخر بنفس الاسم.');
    }
    const { salt, hash } = await hashSecretLocal(newCode);
    student.codeSalt = salt;
    student.codeHash = hash;
  }
  saveLocalDb(db);
  return { student: buildLocalStudentProfile(student, db) };
}

export function localTeacherDeleteStudent(id: string): void {
  const db = loadLocalDb();
  const idx = db.students.findIndex((s) => s.id === id);
  if (idx === -1) return;
  const [removed] = db.students.splice(idx, 1);
  db.attempts = db.attempts.filter((a) => a.studentId !== removed.id);
  db.notifications = db.notifications.filter((n) => n.studentId !== removed.id);
  saveLocalDb(db);
}

export function localTeacherResetStudentAttempts(id: string): { student: StudentProfile } {
  const db = loadLocalDb();
  const student = db.students.find((s) => s.id === id);
  if (!student) {
    throw new Error('الطالب غير موجود.');
  }
  db.attempts = db.attempts.filter((a) => a.studentId !== student.id);
  db.notifications = db.notifications.filter((n) => n.studentId !== student.id);
  student.gameDrafts = {};
  saveLocalDb(db);
  return { student: buildLocalStudentProfile(student, db) };
}

export function localTeacherMarkNotificationsRead(): void {
  const db = loadLocalDb();
  for (const n of db.notifications) {
    n.read = true;
  }
  saveLocalDb(db);
}

export function localTeacherUpdateSettings(input: {
  masteryThreshold?: number;
  sections?: string[];
}): { settings: AppSettings } {
  const db = loadLocalDb();
  if (typeof input.masteryThreshold === 'number') {
    db.settings.masteryThreshold = Math.max(50, Math.min(100, Math.round(input.masteryThreshold)));
  }
  if (Array.isArray(input.sections)) {
    const cleaned = Array.from(
      new Set(
        input.sections
          .map((s) => s.trim().slice(0, 32))
          .filter((s) => s.length > 0),
      ),
    );
    if (cleaned.length > 0) db.settings.sections = cleaned;
  }
  saveLocalDb(db);
  return { settings: db.settings };
}

export function localTeacherUpdateLetter(
  letterId: LetterId,
  patch: Partial<LetterOverride>,
): { override: LetterOverride } {
  const db = loadLocalDb();
  const current: LetterOverride = db.overrides[letterId] ?? {
    letterId,
    unlocked: true,
    reviewStatus: 'needs_teacher_review',
    audioMap: {},
    updatedAt: new Date().toISOString(),
  };
  if (typeof patch.unlocked === 'boolean') current.unlocked = patch.unlocked;
  if (patch.reviewStatus === 'approved' || patch.reviewStatus === 'needs_teacher_review') {
    current.reviewStatus = patch.reviewStatus;
  }
  if (typeof patch.reviewNote === 'string') current.reviewNote = patch.reviewNote.slice(0, 500);
  if (typeof patch.sourceDoc === 'string') current.sourceDoc = patch.sourceDoc.trim().slice(0, 140);
  if (typeof patch.sourcePage === 'number' && patch.sourcePage > 0) {
    current.sourcePage = Math.floor(patch.sourcePage);
  }
  if (Array.isArray(patch.words)) current.words = patch.words.slice(0, 20);
  if (Array.isArray(patch.sentences)) current.sentences = patch.sentences.slice(0, 12);
  if (Array.isArray(patch.customQuestions)) current.customQuestions = patch.customQuestions.slice(0, 15);
  current.updatedAt = new Date().toISOString();
  db.overrides[letterId] = current;
  saveLocalDb(db);
  return { override: current };
}

export function localTeacherUploadAudio(
  letterId: LetterId,
  audioKey: string,
  dataUrl: string,
): { url: string; audioMap: Record<string, string> } {
  if (!/^data:audio\/[a-zA-Z0-9.+-]+(?:;[^,]*)?;base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) {
    throw new Error('صيغة الملف الصوتي غير مدعومة.');
  }
  const db = loadLocalDb();
  const current: LetterOverride = db.overrides[letterId] ?? {
    letterId,
    unlocked: true,
    reviewStatus: 'needs_teacher_review',
    audioMap: {},
    updatedAt: new Date().toISOString(),
  };
  current.audioMap[audioKey] = dataUrl;
  current.updatedAt = new Date().toISOString();
  db.overrides[letterId] = current;
  saveLocalDb(db);
  return { url: dataUrl, audioMap: current.audioMap };
}

export function localTeacherDeleteAudio(
  letterId: LetterId,
  audioKey: string,
): { audioMap: Record<string, string> } {
  const db = loadLocalDb();
  const current = db.overrides[letterId];
  if (current?.audioMap?.[audioKey]) {
    delete current.audioMap[audioKey];
    current.updatedAt = new Date().toISOString();
    saveLocalDb(db);
  }
  return { audioMap: current?.audioMap ?? {} };
}
