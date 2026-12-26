import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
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
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isFirebaseConfigured,
  OperationType,
} from './firebase';

const ADMIN_EMAIL = 'alamlalbasm81@gmail.com';
const ALL_SKILLS: SkillKey[] = [
  'visual_recognition',
  'letter_forms',
  'sound_discrimination',
  'syllable_synthesis',
  'word_reading',
];
const VALID_AVATARS = new Set(['salim', 'maryam', 'hamad', 'aisha', 'yusuf', 'fatima']);
const VALID_GAMES = new Set<GameId>([
  'bubbles',
  'gem_mine',
  'letter_train',
  'sound_island',
  'syllable_factory',
  'detective',
  'word_baskets',
  'missing_bridge',
  'word_rocket',
  'letter_maze',
  'word_garden',
  'word_shop',
  'magic_pen',
  'platformer',
  'mastery_gate',
]);

interface CloudStudentDoc {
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
  gameDrafts: Record<string, { stepIndex: number; savedAt: string }>;
}

function requireDb() {
  if (!db || !isFirebaseConfigured) {
    throw new Error('قاعدة بيانات Firebase غير مفعّلة بعد.');
  }
  return db;
}

function requireAuth() {
  if (!auth || !isFirebaseConfigured) {
    throw new Error('خدمة تسجيل الدخول غير مفعّلة بعد.');
  }
  return auth;
}

async function sha256Hex(message: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(message);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback deterministic 64-hex hash if Web Crypto is unavailable
  const words = new Uint32Array(8);
  words[0] = 0x6a09e667;
  words[1] = 0xbb67ae85;
  words[2] = 0x3c6ef372;
  words[3] = 0xa54ff53a;
  words[4] = 0x510e527f;
  words[5] = 0x9b05688c;
  words[6] = 0x1f83d9ab;
  words[7] = 0x5be0cd19;
  for (let i = 0; i < message.length; i += 1) {
    const code = message.charCodeAt(i);
    for (let j = 0; j < 8; j += 1) {
      words[j] = Math.imul(words[j] ^ (code + j * 31), 2654435761) >>> 0;
    }
  }
  return Array.from(words, (w) => w.toString(16).padStart(8, '0')).join('');
}

function randomHexSalt(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint8Array(12);
    crypto.getRandomValues(arr);
    return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 10)}`.padEnd(24, '0').slice(0, 24);
}

export async function computeStudentLookupKey(name: string, code: string): Promise<string> {
  const cleanName = normalizeArabicName(name.trim().replace(/\s+/g, ' '));
  const cleanCode = code.trim().toLowerCase();
  return sha256Hex(`${cleanName}::${cleanCode}::kingdom_lookup_v1`);
}

function sanitizeAttemptId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 76);
  return cleaned.length >= 6 ? cleaned : `att_${cleaned}_${Date.now().toString(36)}`;
}

function isValidAdventureId(id: string): id is AdventureId {
  if (['review_unit1', 'review_unit2', 'review_unit3', 'review_unit4'].includes(id)) {
    return true;
  }
  return Boolean(LETTERS_MAP[id as LetterId]);
}

function defaultOverridesMap(): Partial<Record<LetterId, LetterOverride>> {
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
  return overrides;
}

function mergeSettings(raw: Partial<AppSettings> | undefined): AppSettings {
  const merged: AppSettings = {
    ...DEFAULT_APP_SETTINGS,
    ...(raw ?? {}),
  };
  if (!merged.teacherName || merged.teacherName === 'أمل الشبلية') {
    merged.teacherName = DEFAULT_APP_SETTINGS.teacherName;
  }
  merged.sections = migrateClassSections(merged.sections);
  return merged;
}

function buildStudentProfile(
  student: CloudStudentDoc,
  attempts: AttemptRecord[],
  threshold: number,
): StudentProfile {
  const studentAttempts = attempts.filter((a) => a.studentId === student.id);
  const letterProgress = {} as Record<LetterId, LetterProgressSummary>;
  const completedReviews = {} as Record<
    ReviewId,
    { bestMastery: number; stars: number; completedAt: string }
  >;

  let totalStars = 0;
  let masteredLettersCount = 0;
  let totalCompletionSum = 0;

  const skillTotals: Record<SkillKey, { ok: number; total: number }> = {
    visual_recognition: { ok: 0, total: 0 },
    letter_forms: { ok: 0, total: 0 },
    sound_discrimination: { ok: 0, total: 0 },
    syllable_synthesis: { ok: 0, total: 0 },
    word_reading: { ok: 0, total: 0 },
  };

  for (const att of studentAttempts) {
    totalStars += att.starsEarned;
    if (att.mode === 'assessment' || att.mode === 'review') {
      att.masteredSkills.forEach((sk) => {
        skillTotals[sk].ok += 1;
        skillTotals[sk].total += 1;
      });
      att.supportSkills.forEach((sk) => {
        skillTotals[sk].total += 1;
      });
    }
    if (att.mode === 'review' && att.adventureId.startsWith('review_')) {
      const rId = att.adventureId as ReviewId;
      const prev = completedReviews[rId];
      if (!prev || att.masteryPercent >= prev.bestMastery) {
        completedReviews[rId] = {
          bestMastery: Math.max(prev?.bestMastery ?? 0, att.masteryPercent),
          stars: Math.max(prev?.stars ?? 0, att.starsEarned),
          completedAt: att.completedAt,
        };
      }
    }
  }

  for (const lid of LETTER_IDS_ORDERED) {
    const lAtts = studentAttempts.filter((a) => a.adventureId === lid);
    const gameAtts = lAtts.filter((a) => a.mode === 'game');
    const assessAtts = lAtts
      .filter((a) => a.mode === 'assessment')
      .sort((a, b) => a.completedAt.localeCompare(b.completedAt));

    const gameStars = gameAtts.reduce((acc, a) => acc + a.starsEarned, 0);
    const completedGames = Array.from(
      new Set(gameAtts.map((a) => a.gameId).filter((g): g is GameId => Boolean(g))),
    );
    const bestAssessmentMastery =
      assessAtts.length > 0 ? Math.max(...assessAtts.map((a) => a.masteryPercent)) : null;
    const latestAssessmentMastery =
      assessAtts.length > 0 ? assessAtts[assessAtts.length - 1].masteryPercent : null;
    const mastered = bestAssessmentMastery !== null && bestAssessmentMastery >= threshold;
    if (mastered) masteredLettersCount += 1;

    const gamesRatio = Math.min(1, completedGames.length / 4) * 40;
    const assessRatio = bestAssessmentMastery !== null ? (bestAssessmentMastery / 100) * 60 : 0;
    const completionPercent = mastered ? 100 : Math.round(gamesRatio + assessRatio);
    totalCompletionSum += completionPercent;

    const lastActivityAt =
      lAtts.length > 0 ? lAtts.map((a) => a.completedAt).sort().slice(-1)[0] : null;

    letterProgress[lid] = {
      letterId: lid,
      gameStars,
      completedGames,
      bestAssessmentMastery,
      latestAssessmentMastery,
      assessmentAttempts: assessAtts.length,
      mastered,
      completionPercent,
      lastActivityAt,
    };
  }

  const skillScores: Record<SkillKey, number | null> = {
    visual_recognition: null,
    letter_forms: null,
    sound_discrimination: null,
    syllable_synthesis: null,
    word_reading: null,
  };
  const weakSkills: SkillKey[] = [];
  const strongSkills: SkillKey[] = [];

  for (const sk of ALL_SKILLS) {
    const stat = skillTotals[sk];
    if (stat.total > 0) {
      const pct = Math.round((stat.ok / stat.total) * 100);
      skillScores[sk] = pct;
      if (pct < threshold) weakSkills.push(sk);
      else strongSkills.push(sk);
    }
  }

  const allAssess = studentAttempts.filter((a) => a.mode === 'assessment' || a.mode === 'review');
  const recentScores = allAssess.slice(-4).map((a) => a.masteryPercent);
  const recentAvg =
    recentScores.length > 0
      ? recentScores.reduce((a, b) => a + b, 0) / recentScores.length
      : null;

  let adaptiveLevel: AdaptiveLevel = 'explorer';
  if (recentAvg === null) {
    adaptiveLevel = 'explorer';
  } else if (recentAvg >= 88 && masteredLettersCount >= 6) {
    adaptiveLevel = 'creator';
  } else if (recentAvg >= threshold && weakSkills.length <= 1) {
    adaptiveLevel = 'adventurer';
  } else {
    adaptiveLevel = 'explorer';
  }

  const badges: string[] = [];
  if (masteredLettersCount >= 1) badges.push('first_gem');
  if (UNITS[0].letterIds.every((id) => letterProgress[id]?.mastered)) badges.push('unit1_hero');
  if (UNITS[1].letterIds.every((id) => letterProgress[id]?.mastered)) badges.push('unit2_hero');
  if (UNITS[2].letterIds.every((id) => letterProgress[id]?.mastered)) badges.push('unit3_hero');
  if (UNITS[3].letterIds.every((id) => letterProgress[id]?.mastered)) badges.push('unit4_hero');
  if (masteredLettersCount >= 10) badges.push('half_kingdom');
  if (masteredLettersCount >= 20) badges.push('creative_reader_crown');
  if (totalStars >= 25) badges.push('star_collector');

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
    overallProgressPercent: Math.round(totalCompletionSum / LETTER_IDS_ORDERED.length),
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

function buildNotificationsFromAttempts(attempts: AttemptRecord[]): TeacherNotification[] {
  return attempts
    .filter((a) => a.mode === 'assessment' || a.mode === 'review')
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt))
    .slice(0, 30)
    .map((a) => ({
      id: `notif_${a.attemptId}`,
      studentId: a.studentId,
      studentName: a.studentName,
      section: a.section,
      adventureId: a.adventureId,
      challengeName: a.challengeName,
      mode: a.mode,
      masteryPercent: a.masteryPercent,
      starsEarned: a.starsEarned,
      createdAt: a.completedAt,
      read: false,
    }));
}

// ======================== AUTH HELPERS ========================

export function waitForAuthReady(): Promise<User | null> {
  const firebaseAuth = auth;
  if (!firebaseAuth || !isFirebaseConfigured) return Promise.resolve(null);
  return new Promise((resolve) => {
    const unsub = onAuthStateChanged(firebaseAuth, (user) => {
      unsub();
      resolve(user);
    });
  });
}

export async function isCurrentUserAdmin(): Promise<boolean> {
  const user = await waitForAuthReady();
  if (!user || !user.emailVerified) return false;
  if (user.email?.toLowerCase() === ADMIN_EMAIL) return true;
  if (!db) return false;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function cloudTeacherSignInWithGoogle(): Promise<User> {
  const firebaseAuth = requireAuth();
  let res;
  try {
    res = await signInWithPopup(firebaseAuth, googleProvider);
  } catch (err) {
    const code = (err as { code?: string } | null)?.code ?? '';
    const msg = err instanceof Error ? err.message : String(err);
    if (code === 'auth/unauthorized-domain' || msg.includes('auth/unauthorized-domain')) {
      const host =
        typeof window !== 'undefined' ? window.location.hostname : 'your-site.netlify.app';
      throw new Error(
        `هذا النطاق (${host}) غير مضاف بعد في قائمة النطاقات المصرح بها في Firebase. أضيفي «${host}» من لوحة Firebase: Authentication ← Settings ← Authorized domains ثم أعيدي المحاولة.`,
      );
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('قام المتصفح بحظر نافذة تسجيل الدخول. اسمحي بالنوافذ المنبثقة لهذا الموقع ثم أعيدي المحاولة.');
    }
    if (code === 'auth/popup-closed-by-user') {
      throw new Error('تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.');
    }
    throw err;
  }
  const user = res.user;
  const ok = await isCurrentUserAdmin();
  if (!ok) {
    await signOut(firebaseAuth);
    throw new Error(
      `هذا الحساب (${user.email ?? 'غير معروف'}) غير مخوّل لإدارة لوحة المعلمة. يرجى الدخول بحساب المعلمة المعتمد (${ADMIN_EMAIL}).`,
    );
  }
  return user;
}

export async function cloudTeacherSignOut(): Promise<void> {
  if (auth) {
    await signOut(auth);
  }
}

// ======================== CURRICULUM ========================

export async function cloudFetchCurriculum(): Promise<{
  settings: AppSettings;
  overrides: Partial<Record<LetterId, LetterOverride>>;
  storageMode: string;
  firebaseConnected: boolean;
}> {
  const firestore = requireDb();
  let settings: AppSettings = { ...DEFAULT_APP_SETTINGS };
  const overrides = defaultOverridesMap();

  try {
    const settingsSnap = await getDoc(doc(firestore, 'settings', 'app'));
    if (settingsSnap.exists()) {
      settings = mergeSettings(settingsSnap.data() as Partial<AppSettings>);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'settings/app');
  }

  try {
    const overridesSnap = await getDocs(query(collection(firestore, 'overrides'), limit(40)));
    overridesSnap.forEach((docSnap) => {
      const ov = docSnap.data() as LetterOverride;
      if (ov && LETTERS_MAP[ov.letterId]) {
        overrides[ov.letterId] = ov;
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'overrides');
  }

  return {
    settings,
    overrides,
    storageMode: 'firebase_firestore',
    firebaseConnected: true,
  };
}

// ======================== STUDENT OPERATIONS ========================

async function fetchStudentAttempts(lookupKey: string): Promise<AttemptRecord[]> {
  const firestore = requireDb();
  const path = `students/${lookupKey}/attempts`;
  try {
    const snap = await getDocs(query(collection(firestore, path), limit(250)));
    const list: AttemptRecord[] = [];
    snap.forEach((d) => {
      list.push(d.data() as AttemptRecord);
    });
    return list.sort((a, b) => a.completedAt.localeCompare(b.completedAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function cloudRegisterStudent(
  name: string,
  code: string,
  avatarId = 'salim',
  section = '',
) {
  const firestore = requireDb();
  const rawName = name.trim().replace(/\s+/g, ' ');
  const rawCode = code.trim();
  const rawSection = section.trim();

  if (rawName.length < 2 || rawName.length > 48) {
    throw new Error('اكْتُبِ اسْمَكَ الصَّحِيحَ (حَرْفَيْنِ عَلَى الْأَقَلِّ).');
  }
  if (rawCode.length < 2 || rawCode.length > 32) {
    throw new Error('اخْتَرْ رَمْزًا تُحِبُّهُ (حَرْفَيْنِ أَوْ رَقْمَيْنِ عَلَى الْأَقَلِّ).');
  }

  const curr = await cloudFetchCurriculum();
  const allowedSections =
    curr.settings.sections.length > 0 ? curr.settings.sections : [...DEFAULT_CLASS_SECTIONS];
  if (!rawSection || !allowedSections.includes(rawSection)) {
    throw new Error('اخْتَرْ صَفَّكَ أَوَّلًا.');
  }

  const lookupKey = await computeStudentLookupKey(rawName, rawCode);
  const studentPath = `students/${lookupKey}`;

  try {
    const existingSnap = await getDoc(doc(firestore, 'students', lookupKey));
    if (existingSnap.exists()) {
      throw new Error(
        'هَذَا الِاسْمُ وَالرَّمْزُ مُسْتَخْدَمَانِ مَعًا، اخْتَرْ رَمْزًا آخَرَ أَوْ اضْغَطْ «أُتَابِعُ مُغَامَرَتِي».',
      );
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('مُسْتَخْدَمَانِ')) throw err;
    handleFirestoreError(err, OperationType.GET, studentPath);
  }

  const salt = randomHexSalt();
  const codeHash = await sha256Hex(`${salt}:${rawCode.toLowerCase()}:kingdom_v1`);
  const now = new Date().toISOString();
  const studentDoc: CloudStudentDoc = {
    id: lookupKey,
    name: rawName.slice(0, 48),
    normalizedName: normalizeArabicName(rawName).slice(0, 64),
    codeSalt: salt,
    codeHash,
    grade: curr.settings.gradeLabel,
    section: rawSection.slice(0, 32),
    avatarId: VALID_AVATARS.has(avatarId) ? avatarId : 'salim',
    createdAt: now,
    lastActiveAt: now,
    gameDrafts: {},
  };

  try {
    await setDoc(doc(firestore, 'students', lookupKey), studentDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, studentPath);
  }

  return {
    token: `cloud_student:${lookupKey}`,
    isNew: true,
    student: buildStudentProfile(studentDoc, [], curr.settings.masteryThreshold || 80),
    settings: curr.settings,
  };
}

export async function cloudLoginStudent(name: string, code: string) {
  const firestore = requireDb();
  const rawName = name.trim().replace(/\s+/g, ' ');
  const rawCode = code.trim();
  if (!rawName || !rawCode) {
    throw new Error('اكْتُبِ اسْمَكَ وَرَمْزَكَ لِمُتَابَعَةِ مُغَامَرَتِكَ.');
  }

  const lookupKey = await computeStudentLookupKey(rawName, rawCode);
  const studentPath = `students/${lookupKey}`;

  let studentDoc: CloudStudentDoc;
  try {
    const snap = await getDoc(doc(firestore, 'students', lookupKey));
    if (!snap.exists()) {
      throw new Error(
        'لَمْ نَجِدْ مَلَفًّا بِهَذَا الِاسْمِ وَالرَّمْزِ. تَأَكَّدْ مِنْهُمَا أَوْ اخْتَرْ «أَبْدَأُ مُغَامَرَتِي».',
      );
    }
    studentDoc = snap.data() as CloudStudentDoc;
  } catch (err) {
    if (err instanceof Error && err.message.includes('لَمْ نَجِدْ')) throw err;
    handleFirestoreError(err, OperationType.GET, studentPath);
  }

  const now = new Date().toISOString();
  try {
    await updateDoc(doc(firestore, 'students', lookupKey), { lastActiveAt: now });
    studentDoc.lastActiveAt = now;
  } catch {
    // Non-fatal if offline update skipped
  }

  const [curr, attempts] = await Promise.all([
    cloudFetchCurriculum(),
    fetchStudentAttempts(lookupKey),
  ]);

  return {
    token: `cloud_student:${lookupKey}`,
    isNew: false,
    student: buildStudentProfile(studentDoc, attempts, curr.settings.masteryThreshold || 80),
    settings: curr.settings,
  };
}

export async function cloudFetchCurrentStudent(lookupKey: string) {
  const firestore = requireDb();
  const studentPath = `students/${lookupKey}`;
  let studentDoc: CloudStudentDoc;
  try {
    const snap = await getDoc(doc(firestore, 'students', lookupKey));
    if (!snap.exists()) {
      throw new Error('حِسَابُ الطَّالِبِ غَيْرُ مَوْجُودٍ.');
    }
    studentDoc = snap.data() as CloudStudentDoc;
  } catch (err) {
    if (err instanceof Error && err.message.includes('غَيْرُ مَوْجُودٍ')) throw err;
    handleFirestoreError(err, OperationType.GET, studentPath);
  }

  const [curr, attempts] = await Promise.all([
    cloudFetchCurriculum(),
    fetchStudentAttempts(lookupKey),
  ]);

  return {
    student: buildStudentProfile(studentDoc, attempts, curr.settings.masteryThreshold || 80),
    settings: curr.settings,
  };
}

export async function cloudUpdateStudentAvatar(lookupKey: string, avatarId: string) {
  if (!VALID_AVATARS.has(avatarId)) {
    throw new Error('الشَّخْصِيَّةُ غَيْرُ صَالِحَةٍ.');
  }
  const firestore = requireDb();
  const studentPath = `students/${lookupKey}`;
  try {
    await updateDoc(doc(firestore, 'students', lookupKey), {
      avatarId,
      lastActiveAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, studentPath);
  }
  return cloudFetchCurrentStudent(lookupKey);
}

export async function cloudSaveStudentDraft(
  lookupKey: string,
  key: string,
  stepIndex: number,
  clear = false,
): Promise<void> {
  const firestore = requireDb();
  const safeKey = key.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
  const studentRef = doc(firestore, 'students', lookupKey);
  try {
    const snap = await getDoc(studentRef);
    if (!snap.exists()) return;
    const data = snap.data() as CloudStudentDoc;
    const nextDrafts = { ...(data.gameDrafts ?? {}) };
    if (clear) {
      delete nextDrafts[safeKey];
    } else {
      if (Object.keys(nextDrafts).length >= 38 && !(safeKey in nextDrafts)) {
        const oldestKey = Object.keys(nextDrafts)[0];
        if (oldestKey) delete nextDrafts[oldestKey];
      }
      nextDrafts[safeKey] = {
        stepIndex: Math.max(0, Math.min(50, Math.floor(stepIndex))),
        savedAt: new Date().toISOString(),
      };
    }
    await updateDoc(studentRef, {
      gameDrafts: nextDrafts,
      lastActiveAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `students/${lookupKey}`);
  }
}

export async function cloudSubmitStudentAttempt(payload: QueuedAttemptPayload): Promise<{
  saved: boolean;
  duplicate: boolean;
  record: AttemptRecord;
  student: StudentProfile;
}> {
  const firestore = requireDb();
  const lookupKey = payload.studentId;
  const attemptId = sanitizeAttemptId(payload.attemptId);

  if (!isValidAdventureId(payload.adventureId)) {
    throw new Error('الْمُغَامَرَةُ غَيْرُ مَوْجُودَةٍ.');
  }

  const studentSnap = await getDoc(doc(firestore, 'students', lookupKey));
  if (!studentSnap.exists()) {
    throw new Error('حِسَابُ الطَّالِبِ غَيْرُ مَوْجُودٍ.');
  }
  const studentDoc = studentSnap.data() as CloudStudentDoc;

  const [curr, existingAttempts] = await Promise.all([
    cloudFetchCurriculum(),
    fetchStudentAttempts(lookupKey),
  ]);
  const threshold = curr.settings.masteryThreshold || 80;

  // Idempotent duplicate check
  const existing = existingAttempts.find((a) => a.attemptId === attemptId);
  if (existing) {
    return {
      saved: true,
      duplicate: true,
      record: existing,
      student: buildStudentProfile(studentDoc, existingAttempts, threshold),
    };
  }

  // Enforce sequential letter & unit review locks matching server rules
  const currentProfile = buildStudentProfile(studentDoc, existingAttempts, threshold);
  if (payload.adventureId.startsWith('review_')) {
    const unit = UNITS.find((u) => u.reviewId === payload.adventureId);
    if (unit && !isUnitReviewUnlockedForStudent(unit.letterIds, currentProfile.letterProgress)) {
      throw new Error('تُفْتَحُ الْمُرَاجَعَةُ بَعْدَ إِتْقَانِ جَمِيعِ حُرُوفِ الْمِحْوَرِ.');
    }
  } else {
    const lockReason = getLetterLockReason(
      payload.adventureId as LetterId,
      currentProfile.letterProgress,
      curr.overrides,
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
    const canonical = getCanonicalQuestions(payload.adventureId, curr.overrides);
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
      seenQ.add(q.id);

      const qAttempts = Math.max(1, Math.min(20, Math.floor(Number(ans.attemptsCount) || 1)));
      const qHints = Math.max(0, Math.min(10, Math.floor(Number(ans.hintsUsed) || 0)));
      const firstOk = ans.firstAnswer === q.correctAnswer;
      const finalOk = ans.finalAnswer === q.correctAnswer;

      attemptsTotal += qAttempts;
      hintsUsed += qHints;
      perSkill[q.skill].total += 1;

      if (finalOk) correctCount += 1;
      else wrongCount += 1;

      if (firstOk && qAttempts === 1 && qHints === 0) {
        firstTryNoHintCorrect += 1;
        perSkill[q.skill].ok += 1;
      }
    }

    totalQuestions = canonical.length;
    wrongCount = Math.max(wrongCount, totalQuestions - correctCount);
    attemptsTotal = Math.max(attemptsTotal, totalQuestions);
    masteryPercent =
      totalQuestions > 0 ? Math.round((firstTryNoHintCorrect / totalQuestions) * 100) : 0;

    for (const sk of ALL_SKILLS) {
      const stat = perSkill[sk];
      if (stat.total === 0) continue;
      if (stat.ok / stat.total >= 0.75) masteredSkillsSet.add(sk);
      else supportSkillsSet.add(sk);
    }

    starsEarned = masteryPercent >= 88 ? 3 : masteryPercent >= threshold ? 2 : masteryPercent >= 50 ? 1 : 0;
  } else {
    const safeCorrect = Math.max(0, Math.min(50, Math.floor(Number(payload.correctCount) || 0)));
    const safeWrong = Math.max(0, Math.min(50, Math.floor(Number(payload.wrongCount) || 0)));
    const safeHints = Math.max(0, Math.min(20, Math.floor(Number(payload.hintsUsed) || 0)));
    totalQuestions = Math.max(1, safeCorrect + safeWrong);
    correctCount = safeCorrect;
    wrongCount = safeWrong;
    attemptsTotal = totalQuestions + safeWrong;
    hintsUsed = safeHints;
    firstTryNoHintCorrect = Math.max(0, safeCorrect - safeHints);
    masteryPercent = Math.round((correctCount / totalQuestions) * 100);
    starsEarned = Math.max(
      1,
      Math.min(3, Math.floor(Number(payload.starsRequested) || (masteryPercent >= 85 ? 3 : 2))),
    );
  }

  const record: AttemptRecord = {
    attemptId,
    studentId: lookupKey,
    studentName: studentDoc.name,
    grade: studentDoc.grade,
    section: studentDoc.section,
    adventureId: payload.adventureId,
    mode: payload.mode,
    ...(payload.gameId && VALID_GAMES.has(payload.gameId) ? { gameId: payload.gameId } : {}),
    challengeName: (payload.challengeName || 'تحدي مملكة الحروف').slice(0, 120),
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
    serverVerified: false,
  };

  const attPath = `students/${lookupKey}/attempts/${attemptId}`;
  try {
    await setDoc(doc(firestore, 'students', lookupKey, 'attempts', attemptId), record);
    await updateDoc(doc(firestore, 'students', lookupKey), { lastActiveAt: now });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, attPath);
  }

  const nextAttempts = [...existingAttempts, record];
  studentDoc.lastActiveAt = now;

  return {
    saved: true,
    duplicate: false,
    record,
    student: buildStudentProfile(studentDoc, nextAttempts, threshold),
  };
}

// ======================== TEACHER OPERATIONS ========================

export async function cloudFetchTeacherOverview() {
  const firestore = requireDb();
  const curr = await cloudFetchCurriculum();

  const studentDocs: CloudStudentDoc[] = [];
  try {
    const snap = await getDocs(query(collection(firestore, 'students'), limit(300)));
    snap.forEach((d) => studentDocs.push(d.data() as CloudStudentDoc));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'students');
  }

  const allAttempts: AttemptRecord[] = [];
  try {
    const attSnap = await getDocs(query(collectionGroup(firestore, 'attempts'), limit(1500)));
    attSnap.forEach((d) => allAttempts.push(d.data() as AttemptRecord));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'attempts');
  }

  const threshold = curr.settings.masteryThreshold || 80;
  const students = studentDocs
    .map((s) => buildStudentProfile(s, allAttempts, threshold))
    .sort((a, b) => compareStudentsBySectionThenName(a, b, curr.settings.sections));

  const sortedAttempts = [...allAttempts].sort((a, b) => b.completedAt.localeCompare(a.completedAt));

  return {
    settings: curr.settings,
    students,
    attempts: sortedAttempts,
    overrides: curr.overrides,
    notifications: buildNotificationsFromAttempts(sortedAttempts),
    storageMode: 'firebase_firestore',
    firebaseConnected: true,
  };
}

export async function cloudTeacherCreateStudent(input: {
  name: string;
  code: string;
  section: string;
  avatarId: string;
}): Promise<{ student: StudentProfile }> {
  const res = await cloudRegisterStudent(input.name, input.code, input.avatarId, input.section);
  return { student: res.student };
}

export async function cloudTeacherUpdateStudent(
  id: string,
  input: { name?: string; section?: string; newCode?: string },
): Promise<{ student: StudentProfile }> {
  const firestore = requireDb();
  const ref = doc(firestore, 'students', id);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    throw new Error('الطالب غير موجود.');
  }
  const current = snap.data() as CloudStudentDoc;
  const updates: Partial<CloudStudentDoc> = {
    lastActiveAt: new Date().toISOString(),
  };

  if (typeof input.name === 'string') {
    const clean = input.name.trim().replace(/\s+/g, ' ');
    if (clean.length < 2 || clean.length > 48) {
      throw new Error('الاسم غير صالح.');
    }
    updates.name = clean;
    updates.normalizedName = normalizeArabicName(clean).slice(0, 64);
  }
  if (typeof input.section === 'string' && input.section.trim()) {
    updates.section = input.section.trim().slice(0, 32);
  }
  if (typeof input.newCode === 'string' && input.newCode.trim()) {
    const cleanCode = input.newCode.trim();
    if (cleanCode.length < 2 || cleanCode.length > 32) {
      throw new Error('الرمز الجديد يجب أن يكون حرفين أو رقمين على الأقل.');
    }
    const salt = randomHexSalt();
    updates.codeSalt = salt;
    updates.codeHash = await sha256Hex(`${salt}:${cleanCode.toLowerCase()}:kingdom_v1`);
  }

  try {
    await updateDoc(ref, updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `students/${id}`);
  }

  const updatedDoc: CloudStudentDoc = { ...current, ...updates };
  const [curr, attempts] = await Promise.all([
    cloudFetchCurriculum(),
    fetchStudentAttempts(id),
  ]);
  return {
    student: buildStudentProfile(updatedDoc, attempts, curr.settings.masteryThreshold || 80),
  };
}

export async function cloudTeacherResetStudentAttempts(id: string): Promise<{ student: StudentProfile }> {
  const firestore = requireDb();
  const path = `students/${id}/attempts`;
  try {
    const snap = await getDocs(query(collection(firestore, path), limit(400)));
    const batch = writeBatch(firestore);
    snap.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }

  const res = await cloudFetchCurrentStudent(id);
  return { student: res.student };
}

export async function cloudTeacherDeleteStudent(id: string): Promise<void> {
  const firestore = requireDb();
  const path = `students/${id}/attempts`;
  try {
    const snap = await getDocs(query(collection(firestore, path), limit(400)));
    const batch = writeBatch(firestore);
    snap.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(firestore, 'students', id));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `students/${id}`);
  }
}

export async function cloudTeacherUpdateSettings(input: {
  masteryThreshold?: number;
  sections?: string[];
}): Promise<{ settings: AppSettings }> {
  const firestore = requireDb();
  const curr = await cloudFetchCurriculum();
  const next: AppSettings = { ...curr.settings };

  if (typeof input.masteryThreshold === 'number' && Number.isFinite(input.masteryThreshold)) {
    next.masteryThreshold = Math.max(50, Math.min(100, Math.round(input.masteryThreshold)));
  }
  if (Array.isArray(input.sections)) {
    const cleaned = Array.from(
      new Set(input.sections.map((s) => String(s).trim().slice(0, 32)).filter(Boolean)),
    ).slice(0, 20);
    if (cleaned.length > 0) next.sections = cleaned;
  }

  try {
    await setDoc(doc(firestore, 'settings', 'app'), next);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/app');
  }

  return { settings: next };
}

export async function cloudTeacherUpdateLetter(
  letterId: LetterId,
  patch: Partial<LetterOverride>,
): Promise<{ override: LetterOverride }> {
  if (!LETTERS_MAP[letterId]) {
    throw new Error('الحرف غير موجود.');
  }
  const firestore = requireDb();
  const curr = await cloudFetchCurriculum();
  const base = curr.overrides[letterId] ?? {
    letterId,
    unlocked: true,
    reviewStatus: 'needs_teacher_review' as const,
    audioMap: {},
    updatedAt: new Date().toISOString(),
  };

  const next: LetterOverride = {
    letterId,
    unlocked: typeof patch.unlocked === 'boolean' ? patch.unlocked : base.unlocked,
    reviewStatus:
      patch.reviewStatus === 'approved' || patch.reviewStatus === 'needs_teacher_review'
        ? patch.reviewStatus
        : base.reviewStatus,
    ...(typeof (patch.reviewNote ?? base.reviewNote) === 'string'
      ? { reviewNote: String(patch.reviewNote ?? base.reviewNote).slice(0, 600) }
      : {}),
    ...(typeof (patch.sourceDoc ?? base.sourceDoc) === 'string'
      ? { sourceDoc: String(patch.sourceDoc ?? base.sourceDoc).slice(0, 120) }
      : {}),
    ...(typeof (patch.sourcePage ?? base.sourcePage) === 'number'
      ? { sourcePage: Math.max(1, Math.min(500, Math.round(Number(patch.sourcePage ?? base.sourcePage)))) }
      : {}),
    ...(Array.isArray(patch.words ?? base.words) ? { words: patch.words ?? base.words } : {}),
    ...(Array.isArray(patch.sentences ?? base.sentences)
      ? { sentences: patch.sentences ?? base.sentences }
      : {}),
    ...(Array.isArray(patch.customQuestions ?? base.customQuestions)
      ? { customQuestions: patch.customQuestions ?? base.customQuestions }
      : {}),
    audioMap: patch.audioMap && typeof patch.audioMap === 'object' ? patch.audioMap : base.audioMap,
    updatedAt: new Date().toISOString(),
  };

  try {
    await setDoc(doc(firestore, 'overrides', letterId), next);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `overrides/${letterId}`);
  }

  return { override: next };
}

export async function cloudTeacherUploadAudio(
  letterId: LetterId,
  audioKey: string,
  dataUrl: string,
): Promise<{ url: string; audioMap: Record<string, string> }> {
  if (!/^data:audio\/(mpeg|mp3|wav|wave|x-wav|webm|ogg|mp4|x-m4a);base64,/i.test(dataUrl)) {
    throw new Error('صيغة الملف الصوتي غير مدعومة.');
  }
  if (dataUrl.length > 350_000) {
    throw new Error('حجم التسجيل كبير للمزامنة السحابية — يرجى تسجيل مقطع أقصر (أقل من ٢٥٠ كيلوبايت).');
  }
  const curr = await cloudFetchCurriculum();
  const existingMap = { ...(curr.overrides[letterId]?.audioMap ?? {}) };
  existingMap[audioKey] = dataUrl;
  await cloudTeacherUpdateLetter(letterId, { audioMap: existingMap });
  return { url: dataUrl, audioMap: existingMap };
}

export async function cloudTeacherDeleteAudio(
  letterId: LetterId,
  audioKey: string,
): Promise<{ audioMap: Record<string, string> }> {
  const curr = await cloudFetchCurriculum();
  const existingMap = { ...(curr.overrides[letterId]?.audioMap ?? {}) };
  delete existingMap[audioKey];
  await cloudTeacherUpdateLetter(letterId, { audioMap: existingMap });
  return { audioMap: existingMap };
}
