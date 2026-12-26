import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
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
  ReviewId,
  SkillKey,
  StudentProfile,
  TeacherNotification,
} from '../src/types';
import { LETTER_IDS_ORDERED, LETTERS_MAP } from '../src/data/letters/index';
import { getCanonicalQuestions } from '../src/data/questionBuilder';
import { DEFAULT_APP_SETTINGS, UNITS } from '../src/data/units';
import { normalizeArabicName } from '../src/utils/arabic';
import { migrateClassSections } from '../src/utils/sections';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const AUDIO_DIR = path.resolve(DATA_DIR, 'audio');
const DB_PATH = path.resolve(DATA_DIR, 'kingdom-db.json');

interface StoredStudent {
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

interface StoredDatabase {
  version: number;
  settings: AppSettings;
  teacherCredential: { salt: string; hash: string; claimedAt: string } | null;
  students: StoredStudent[];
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

function ensureDirs(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(AUDIO_DIR)) {
    fs.mkdirSync(AUDIO_DIR, { recursive: true });
  }
}

export function hashSecret(secret: string, salt?: string): { salt: string; hash: string } {
  const usedSalt = salt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, usedSalt, 64).toString('hex');
  return { salt: usedSalt, hash: derived };
}

export function verifySecret(secret: string, salt: string, expectedHex: string): boolean {
  try {
    const derived = crypto.scryptSync(secret, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  const maxLen = Math.max(bufA.length, bufB.length, 1);
  const padA = Buffer.alloc(maxLen);
  const padB = Buffer.alloc(maxLen);
  bufA.copy(padA);
  bufB.copy(padB);
  const eq = crypto.timingSafeEqual(padA, padB);
  return eq && bufA.length === bufB.length;
}

function createInitialDb(): StoredDatabase {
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

let dbCache: StoredDatabase | null = null;
let writeChain: Promise<void> = Promise.resolve();

export function loadDb(): StoredDatabase {
  if (dbCache) return dbCache;
  ensureDirs();
  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw) as StoredDatabase;
      const base = createInitialDb();
      const mergedSettings = { ...base.settings, ...(parsed.settings ?? {}) };
      if (!mergedSettings.teacherName || mergedSettings.teacherName === 'أمل الشبلية') {
        mergedSettings.teacherName = DEFAULT_APP_SETTINGS.teacherName;
      }
      mergedSettings.sections = migrateClassSections(mergedSettings.sections);
      dbCache = {
        ...base,
        ...parsed,
        settings: mergedSettings,
        overrides: { ...base.overrides, ...(parsed.overrides ?? {}) },
        students: Array.isArray(parsed.students) ? parsed.students : [],
        attempts: Array.isArray(parsed.attempts) ? parsed.attempts : [],
        notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      };
      return dbCache;
    } catch {
      dbCache = createInitialDb();
      persistDbSync(dbCache);
      return dbCache;
    }
  }
  dbCache = createInitialDb();
  persistDbSync(dbCache);
  return dbCache;
}

function persistDbSync(db: StoredDatabase): void {
  ensureDirs();
  const tmpPath = `${DB_PATH}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

export async function saveDb(db: StoredDatabase): Promise<void> {
  dbCache = db;
  writeChain = writeChain.then(async () => {
    persistDbSync(db);
  });
  await writeChain;
}

export function buildStudentProfile(student: StoredStudent, db: StoredDatabase): StudentProfile {
  const threshold = db.settings.masteryThreshold || 80;
  const studentAttempts = db.attempts.filter((a) => a.studentId === student.id);

  // Per-letter game best stars (keep max per gameId so replaying doesn't inflate stars infinitely)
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

    // Strictly separate game completion from mastery: mastery requires summative assessment >= threshold.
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

  // Adaptive level calculated genuinely from mastered letters & assessment average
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

  // Earnable milestone badges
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

export function isValidAdventureId(id: string): id is AdventureId {
  if (id in LETTERS_MAP) return true;
  return UNITS.some((u) => u.reviewId === id);
}

export function gradeAndCreateAttempt(
  student: StoredStudent,
  db: StoredDatabase,
  payload: {
    attemptId: string;
    adventureId: AdventureId;
    mode: 'game' | 'assessment' | 'review';
    gameId?: GameId;
    challengeName: string;
    completedAt?: string;
    answers?: AttemptAnswerSubmission[];
    correctCount?: number;
    wrongCount?: number;
    hintsUsed?: number;
    starsRequested?: number;
  },
): { record: AttemptRecord; duplicate: boolean } {
  const existing = db.attempts.find(
    (a) => a.studentId === student.id && a.attemptId === payload.attemptId,
  );
  if (existing) {
    return { record: existing, duplicate: true };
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
    const answers = Array.isArray(payload.answers) ? payload.answers : [];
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

      // Strict pedagogical rule: mastery counts ONLY first-try correct answers BEFORE any hint.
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
    // Motivational mini-game attempt — stars recorded without granting formal mastery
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
    const reqStars = Math.max(1, Math.min(3, Math.floor(Number(payload.starsRequested) || 2)));
    starsEarned = reqStars;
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

  // Clear finished draft if present
  const draftKey = `${payload.adventureId}:${payload.gameId ?? payload.mode}`;
  if (student.gameDrafts && draftKey in student.gameDrafts) {
    delete student.gameDrafts[draftKey];
  }

  // Emit live in-dashboard notification for teacher
  const notification: TeacherNotification = {
    id: crypto.randomUUID(),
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
  };
  db.notifications.unshift(notification);
  if (db.notifications.length > 200) {
    db.notifications = db.notifications.slice(0, 200);
  }

  return { record, duplicate: false };
}

export function findStudentByNameAndCode(
  db: StoredDatabase,
  rawName: string,
  code: string,
): StoredStudent | null {
  const norm = normalizeArabicName(rawName);
  const candidates = db.students.filter((s) => s.normalizedName === norm);
  for (const candidate of candidates) {
    if (verifySecret(code, candidate.codeSalt, candidate.codeHash)) {
      return candidate;
    }
  }
  return null;
}

export function createStoredStudent(
  rawName: string,
  code: string,
  avatarId = 'salim',
  section = 'غير مُسنَد',
): StoredStudent {
  const { salt, hash } = hashSecret(code);
  const now = new Date().toISOString();
  const cleanName = rawName.trim().replace(/\s+/g, ' ');
  return {
    id: crypto.randomUUID(),
    name: cleanName,
    normalizedName: normalizeArabicName(cleanName),
    codeSalt: salt,
    codeHash: hash,
    grade: DEFAULT_APP_SETTINGS.gradeLabel,
    section: section.trim() || 'غير مُسنَد',
    avatarId,
    createdAt: now,
    lastActiveAt: now,
    gameDrafts: {},
  };
}
