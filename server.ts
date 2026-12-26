import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  AUDIO_DIR,
  buildStudentProfile,
  createStoredStudent,
  findStudentByNameAndCode,
  gradeAndCreateAttempt,
  hashSecret,
  isValidAdventureId,
  loadDb,
  safeCompareStrings,
  saveDb,
  verifySecret,
} from './server/store.ts';
import { LETTERS_MAP } from './src/data/letters/index.ts';
import { UNITS } from './src/data/units.ts';
import type { GameId, LetterId } from './src/types.ts';
import {
  getLetterLockReason,
  getLockedLetterMessage,
  isUnitReviewUnlockedForStudent,
} from './src/utils/progression.ts';
import { compareStudentsBySectionThenName, DEFAULT_CLASS_SECTIONS } from './src/utils/sections.ts';

const PORT = 3000;
const SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

interface SessionPayload {
  role: 'student' | 'teacher';
  sub: string;
  exp: number;
}

function signToken(payload: Omit<SessionPayload, 'exp'>): string {
  const full: SessionPayload = { ...payload, exp: Date.now() + TOKEN_TTL_MS };
  const encoded = Buffer.from(JSON.stringify(full), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  if (!safeCompareStrings(sig, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return null;
    if (parsed.role !== 'student' && parsed.role !== 'teacher') return null;
    if (typeof parsed.sub !== 'string' || !parsed.sub) return null;
    return parsed;
  } catch {
    return null;
  }
}

function readBearer(req: Request): SessionPayload | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  return verifyToken(auth.slice(7).trim());
}

// Simple sliding-window in-memory rate limiter for auth endpoints
const rateBuckets = new Map<string, number[]>();
function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.path}:${req.ip || 'unknown'}`;
    const now = Date.now();
    const history = (rateBuckets.get(key) ?? []).filter((t) => now - t < windowMs);
    if (history.length >= maxRequests) {
      res.status(429).json({ error: 'عَدَدُ الْمُحَاوَلَاتِ كَبِيرٌ، يُرْجَى الِانْتِظَارُ قَلِيلًا ثُمَّ الْمُحَاوَلَةُ.' });
      return;
    }
    history.push(now);
    rateBuckets.set(key, history);
    next();
  };
}

const VALID_AVATARS = new Set(['salim', 'maryam', 'hamad', 'aisha', 'yusuf', 'fatima']);
const VALID_GAMES = new Set<GameId>([
  'bubbles', 'gem_mine', 'letter_train', 'sound_island', 'syllable_factory',
  'detective', 'word_baskets', 'missing_bridge', 'word_rocket', 'letter_maze',
  'word_garden', 'word_shop', 'magic_pen', 'platformer', 'mastery_gate',
]);
const ALLOWED_AUDIO_MIME: Record<string, string> = {
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/wav': '.wav',
  'audio/wave': '.wav',
  'audio/x-wav': '.wav',
  'audio/webm': '.webm',
  'audio/ogg': '.ogg',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/aac': '.aac',
};
const MAX_AUDIO_BYTES = 2 * 1024 * 1024; // 2 MB

function getEnvTeacherPasscode(): string {
  return (process.env.TEACHER_PASSCODE ?? '').trim();
}

function requireStudent(req: Request, res: Response): { studentId: string } | null {
  const session = readBearer(req);
  if (!session || session.role !== 'student') {
    res.status(401).json({ error: 'يُرْجَى تَسْجِيلُ الدُّخُولِ أَوَّلًا.' });
    return null;
  }
  return { studentId: session.sub };
}

function requireTeacher(req: Request, res: Response): boolean {
  const session = readBearer(req);
  if (!session || session.role !== 'teacher') {
    res.status(401).json({ error: 'هَذَا الْإِجْرَاءُ مُخَصَّصٌ لِلْمُعَلِّمَةِ بَعْدَ تَسْجِيلِ الدُّخُولِ.' });
    return false;
  }
  return true;
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '4mb' }));

// Security headers compatible with iframe preview (no X-Frame-Options)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Public curriculum metadata & overrides (contains NO student data)
app.get('/api/curriculum', (_req, res) => {
  const db = loadDb();
  res.json({
    settings: db.settings,
    overrides: db.overrides,
    storageMode: 'server_local_json',
    firebaseConnected: false,
  });
});

// Safe teacher-uploaded audio file download
app.get('/api/audio/:filename', (req, res) => {
  const filename = String(req.params.filename || '');
  if (!/^[a-f0-9-]{36}\.(mp3|wav|webm|ogg|m4a|aac)$/.test(filename)) {
    res.status(400).json({ error: 'اسم ملف صوتي غير صالح.' });
    return;
  }
  const resolved = path.resolve(AUDIO_DIR, filename);
  if (!resolved.startsWith(AUDIO_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'الملف الصوتي غير موجود.' });
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(resolved);
});

// ======================== STUDENT ROUTES ========================

app.post('/api/student/register', rateLimit(30, 60_000), async (req, res) => {
  const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  const rawAvatar = typeof req.body?.avatarId === 'string' ? req.body.avatarId : 'salim';
  const rawSection = typeof req.body?.section === 'string' ? req.body.section.trim() : '';

  if (rawName.length < 2 || rawName.length > 48) {
    res.status(400).json({ error: 'اكْتُبِ اسْمَكَ الصَّحِيحَ (حَرْفَيْنِ عَلَى الْأَقَلِّ).' });
    return;
  }
  if (rawCode.length < 2 || rawCode.length > 32) {
    res.status(400).json({ error: 'اخْتَرْ رَمْزًا تُحِبُّهُ (حَرْفَيْنِ أَوْ رَقْمَيْنِ عَلَى الْأَقَلِّ).' });
    return;
  }

  const db = loadDb();
  const allowedSections = db.settings.sections.length > 0 ? db.settings.sections : [...DEFAULT_CLASS_SECTIONS];
  if (!rawSection || !allowedSections.includes(rawSection)) {
    res.status(400).json({ error: 'اخْتَرْ صَفَّكَ أَوَّلًا.' });
    return;
  }

  // Reject ONLY when BOTH normalized name AND code match an existing student together.
  const collision = findStudentByNameAndCode(db, rawName, rawCode);
  if (collision) {
    res.status(409).json({
      error: 'هَذَا الِاسْمُ وَالرَّمْزُ مُسْتَخْدَمَانِ مَعًا، اخْتَرْ رَمْزًا آخَرَ أَوْ اضْغَطْ «أُتَابِعُ مُغَامَرَتِي».',
    });
    return;
  }

  const avatarId = VALID_AVATARS.has(rawAvatar) ? rawAvatar : 'salim';
  const student = createStoredStudent(rawName, rawCode, avatarId, rawSection);
  db.students.push(student);
  await saveDb(db);

  const token = signToken({ role: 'student', sub: student.id });
  res.status(201).json({
    token,
    isNew: true,
    student: buildStudentProfile(student, db),
    settings: db.settings,
  });
});

app.post('/api/student/login', rateLimit(40, 60_000), async (req, res) => {
  const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';

  if (!rawName || !rawCode) {
    res.status(400).json({ error: 'اكْتُبِ اسْمَكَ وَرَمْزَكَ لِمُتَابَعَةِ مُغَامَرَتِكَ.' });
    return;
  }

  const db = loadDb();
  const student = findStudentByNameAndCode(db, rawName, rawCode);
  if (!student) {
    res.status(401).json({
      error: 'لَمْ نَجِدْ مَلَفًّا بِهَذَا الِاسْمِ وَالرَّمْزِ. تَأَكَّدْ مِنْهُمَا أَوْ اخْتَرْ «أَبْدَأُ مُغَامَرَتِي».',
    });
    return;
  }

  student.lastActiveAt = new Date().toISOString();
  await saveDb(db);

  const token = signToken({ role: 'student', sub: student.id });
  res.json({
    token,
    isNew: false,
    student: buildStudentProfile(student, db),
    settings: db.settings,
  });
});

app.get('/api/student/me', (req, res) => {
  const auth = requireStudent(req, res);
  if (!auth) return;
  const db = loadDb();
  const student = db.students.find((s) => s.id === auth.studentId);
  if (!student) {
    res.status(404).json({ error: 'حِسَابُ الطَّالِبِ غَيْرُ مَوْجُودٍ.' });
    return;
  }
  res.json({
    student: buildStudentProfile(student, db),
    settings: db.settings,
  });
});

app.patch('/api/student/avatar', async (req, res) => {
  const auth = requireStudent(req, res);
  if (!auth) return;
  const avatarId = typeof req.body?.avatarId === 'string' ? req.body.avatarId : '';
  if (!VALID_AVATARS.has(avatarId)) {
    res.status(400).json({ error: 'الشَّخْصِيَّةُ غَيْرُ صَالِحَةٍ.' });
    return;
  }
  const db = loadDb();
  const student = db.students.find((s) => s.id === auth.studentId);
  if (!student) {
    res.status(404).json({ error: 'حِسَابُ الطَّالِبِ غَيْرُ مَوْجُودٍ.' });
    return;
  }
  student.avatarId = avatarId;
  student.lastActiveAt = new Date().toISOString();
  await saveDb(db);
  res.json({ student: buildStudentProfile(student, db) });
});

app.put('/api/student/draft', async (req, res) => {
  const auth = requireStudent(req, res);
  if (!auth) return;
  const key = typeof req.body?.key === 'string' ? req.body.key.slice(0, 64) : '';
  const stepIndex = Math.max(0, Math.min(50, Math.floor(Number(req.body?.stepIndex) || 0)));
  if (!key || !/^[a-z0-9_:]+$/.test(key)) {
    res.status(400).json({ error: 'مُعَرِّفُ الْحِفْظِ الْمُؤَقَّتِ غَيْرُ صَالِحٍ.' });
    return;
  }
  const db = loadDb();
  const student = db.students.find((s) => s.id === auth.studentId);
  if (!student) {
    res.status(404).json({ error: 'حِسَابُ الطَّالِبِ غَيْرُ مَوْجُودٍ.' });
    return;
  }
  student.gameDrafts = student.gameDrafts ?? {};
  if (req.body?.clear) {
    delete student.gameDrafts[key];
  } else {
    student.gameDrafts[key] = {
      stepIndex,
      savedAt: new Date().toISOString(),
    };
  }
  await saveDb(db);
  res.json({ saved: true, gameDrafts: student.gameDrafts });
});

app.post('/api/student/attempts', async (req, res) => {
  const auth = requireStudent(req, res);
  if (!auth) return;

  const db = loadDb();
  const student = db.students.find((s) => s.id === auth.studentId);
  if (!student) {
    res.status(404).json({ error: 'حِسَابُ الطَّالِبِ غَيْرُ مَوْجُودٍ.' });
    return;
  }

  const attemptId = typeof req.body?.attemptId === 'string' ? req.body.attemptId.trim() : '';
  const adventureId = typeof req.body?.adventureId === 'string' ? req.body.adventureId.trim() : '';
  const mode = req.body?.mode;

  if (!attemptId || attemptId.length < 6 || attemptId.length > 80) {
    res.status(400).json({ error: 'مُعَرِّفُ الْمُحَاوَلَةِ غَيْرُ صَالِحٍ.' });
    return;
  }
  if (!isValidAdventureId(adventureId)) {
    res.status(400).json({ error: 'الْمُغَامَرَةُ غَيْرُ مَوْجُودَةٍ.' });
    return;
  }
  if (mode !== 'game' && mode !== 'assessment' && mode !== 'review') {
    res.status(400).json({ error: 'نَوْعُ التَّحَدِّي غَيْرُ صَالِحٍ.' });
    return;
  }
  const gameId = typeof req.body?.gameId === 'string' && VALID_GAMES.has(req.body.gameId as GameId)
    ? (req.body.gameId as GameId)
    : undefined;

  // Enforce sequential & teacher unlock checks for new attempts
  const alreadySaved = db.attempts.some(
    (a) => a.studentId === student.id && a.attemptId === attemptId,
  );
  if (!alreadySaved) {
    const currentProfile = buildStudentProfile(student, db);
    if (adventureId.startsWith('review_')) {
      const unit = UNITS.find((u) => u.reviewId === adventureId);
      if (unit && !isUnitReviewUnlockedForStudent(unit.letterIds, currentProfile.letterProgress)) {
        res.status(403).json({ error: 'تُفْتَحُ الْمُرَاجَعَةُ بَعْدَ إِتْقَانِ جَمِيعِ حُرُوفِ الْمِحْوَرِ.' });
        return;
      }
    } else {
      const lockReason = getLetterLockReason(
        adventureId as LetterId,
        currentProfile.letterProgress,
        db.overrides,
      );
      if (lockReason) {
        res.status(403).json({ error: getLockedLetterMessage(adventureId as LetterId, lockReason) });
        return;
      }
    }
  }

  const { record, duplicate } = gradeAndCreateAttempt(student, db, {
    attemptId,
    adventureId,
    mode,
    gameId,
    challengeName: String(req.body?.challengeName ?? ''),
    completedAt: typeof req.body?.completedAt === 'string' ? req.body.completedAt : undefined,
    answers: Array.isArray(req.body?.answers) ? req.body.answers : undefined,
    correctCount: req.body?.correctCount,
    wrongCount: req.body?.wrongCount,
    hintsUsed: req.body?.hintsUsed,
    starsRequested: req.body?.starsRequested,
  });

  if (!duplicate) {
    await saveDb(db);
  }

  res.json({
    saved: true,
    duplicate,
    record,
    student: buildStudentProfile(student, db),
  });
});

// ======================== TEACHER ROUTES ========================

app.get('/api/teacher/status', (req, res) => {
  const db = loadDb();
  const envSet = getEnvTeacherPasscode().length > 0;
  const claimed = Boolean(db.teacherCredential);
  const session = readBearer(req);
  res.json({
    configured: envSet || claimed,
    viaEnv: envSet,
    needsClaim: !envSet && !claimed,
    authenticated: session?.role === 'teacher',
  });
});

let claimInFlight = false;
app.post('/api/teacher/claim', rateLimit(15, 60_000), async (req, res) => {
  if (claimInFlight) {
    res.status(409).json({ error: 'يُجرى إعداد كلمة المرور الآن، حاولي بعد لحظة.' });
    return;
  }
  claimInFlight = true;
  try {
    const db = loadDb();
    if (getEnvTeacherPasscode().length > 0 || db.teacherCredential) {
      res.status(403).json({ error: 'تم إعداد كلمة مرور المعلمة مسبقًا.' });
      return;
    }
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 6 || passcode.length > 64) {
      res.status(400).json({ error: 'يجب أن تتكوّن كلمة المرور من ٦ أحرف أو أرقام على الأقل.' });
      return;
    }
    const { salt, hash } = hashSecret(passcode);
    db.teacherCredential = { salt, hash, claimedAt: new Date().toISOString() };
    await saveDb(db);
    const token = signToken({ role: 'teacher', sub: 'teacher_admin' });
    res.status(201).json({ token, authenticated: true });
  } finally {
    claimInFlight = false;
  }
});

app.post('/api/teacher/login', rateLimit(25, 60_000), (req, res) => {
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  const db = loadDb();
  const envCode = getEnvTeacherPasscode();

  let valid = false;
  if (envCode.length > 0) {
    valid = safeCompareStrings(passcode, envCode);
  } else if (db.teacherCredential) {
    valid = verifySecret(passcode, db.teacherCredential.salt, db.teacherCredential.hash);
  } else {
    res.status(400).json({ error: 'يرجى إعداد كلمة مرور المعلمة أولًا.' });
    return;
  }

  if (!valid) {
    res.status(401).json({ error: 'كلمة المرور غير صحيحة.' });
    return;
  }

  const token = signToken({ role: 'teacher', sub: 'teacher_admin' });
  res.json({ token, authenticated: true });
});

app.get('/api/teacher/overview', (req, res) => {
  if (!requireTeacher(req, res)) return;
  const db = loadDb();
  const students = db.students
    .map((s) => buildStudentProfile(s, db))
    .sort((a, b) => compareStudentsBySectionThenName(a, b, db.settings.sections));
  res.json({
    settings: db.settings,
    students,
    attempts: db.attempts.slice().sort((a, b) => b.completedAt.localeCompare(a.completedAt)),
    overrides: db.overrides,
    notifications: db.notifications,
    storageMode: 'server_local_json',
    firebaseConnected: false,
  });
});

app.post('/api/teacher/students', async (req, res) => {
  if (!requireTeacher(req, res)) return;
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  const section =
    typeof req.body?.section === 'string' && req.body.section.trim()
      ? req.body.section.trim()
      : DEFAULT_CLASS_SECTIONS[0];
  const avatarId = typeof req.body?.avatarId === 'string' && VALID_AVATARS.has(req.body.avatarId)
    ? req.body.avatarId
    : 'salim';

  if (name.length < 2 || name.length > 48) {
    res.status(400).json({ error: 'يرجى إدخال اسم الطالب (حرفين على الأقل).' });
    return;
  }
  if (code.length < 2 || code.length > 32) {
    res.status(400).json({ error: 'يرجى إدخال رمز دخول للطالب (حرفين أو رقمين على الأقل).' });
    return;
  }

  const db = loadDb();
  if (findStudentByNameAndCode(db, name, code)) {
    res.status(409).json({ error: 'يوجد طالب مسجل بالاسم والرمز نفسيهما. يرجى اختيار رمز مختلف.' });
    return;
  }

  const student = createStoredStudent(name, code, avatarId, section);
  db.students.push(student);
  if (section && section !== 'غير مُسنَد' && !db.settings.sections.includes(section)) {
    db.settings.sections.push(section);
  }
  await saveDb(db);
  res.status(201).json({ student: buildStudentProfile(student, db) });
});

app.patch('/api/teacher/students/:id', async (req, res) => {
  if (!requireTeacher(req, res)) return;
  const db = loadDb();
  const student = db.students.find((s) => s.id === req.params.id);
  if (!student) {
    res.status(404).json({ error: 'الطالب غير موجود.' });
    return;
  }
  if (typeof req.body?.name === 'string') {
    const clean = req.body.name.trim().replace(/\s+/g, ' ');
    if (clean.length < 2 || clean.length > 48) {
      res.status(400).json({ error: 'الاسم غير صالح.' });
      return;
    }
    student.name = clean;
    student.normalizedName = clean
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
      .toLowerCase();
    for (const att of db.attempts) {
      if (att.studentId === student.id) att.studentName = clean;
    }
    for (const notif of db.notifications) {
      if (notif.studentId === student.id) notif.studentName = clean;
    }
  }
  if (typeof req.body?.section === 'string') {
    const sec = req.body.section.trim().slice(0, 32) || 'غير مُسنَد';
    student.section = sec;
    for (const att of db.attempts) {
      if (att.studentId === student.id) att.section = sec;
    }
    for (const notif of db.notifications) {
      if (notif.studentId === student.id) notif.section = sec;
    }
  }
  if (typeof req.body?.newCode === 'string' && req.body.newCode.trim().length >= 2) {
    const newCode = req.body.newCode.trim().slice(0, 32);
    const conflict = findStudentByNameAndCode(db, student.name, newCode);
    if (conflict && conflict.id !== student.id) {
      res.status(409).json({ error: 'هذا الرمز مستخدم لطالب آخر بنفس الاسم.' });
      return;
    }
    const { salt, hash } = hashSecret(newCode);
    student.codeSalt = salt;
    student.codeHash = hash;
  }
  await saveDb(db);
  res.json({ student: buildStudentProfile(student, db) });
});

app.delete('/api/teacher/students/:id', async (req, res) => {
  if (!requireTeacher(req, res)) return;
  const db = loadDb();
  const idx = db.students.findIndex((s) => s.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'الطالب غير موجود.' });
    return;
  }
  const [removed] = db.students.splice(idx, 1);
  db.attempts = db.attempts.filter((a) => a.studentId !== removed.id);
  db.notifications = db.notifications.filter((n) => n.studentId !== removed.id);
  await saveDb(db);
  res.json({ deleted: true });
});

app.delete('/api/teacher/students/:id/attempts', async (req, res) => {
  if (!requireTeacher(req, res)) return;
  const db = loadDb();
  const student = db.students.find((s) => s.id === req.params.id);
  if (!student) {
    res.status(404).json({ error: 'الطالب غير موجود.' });
    return;
  }
  db.attempts = db.attempts.filter((a) => a.studentId !== student.id);
  db.notifications = db.notifications.filter((n) => n.studentId !== student.id);
  student.gameDrafts = {};
  await saveDb(db);
  res.json({ reset: true, student: buildStudentProfile(student, db) });
});

app.post('/api/teacher/notifications/read', async (req, res) => {
  if (!requireTeacher(req, res)) return;
  const db = loadDb();
  for (const n of db.notifications) {
    n.read = true;
  }
  await saveDb(db);
  res.json({ ok: true });
});

app.patch('/api/teacher/settings', async (req, res) => {
  if (!requireTeacher(req, res)) return;
  const db = loadDb();
  if (typeof req.body?.masteryThreshold === 'number') {
    const clamped = Math.max(50, Math.min(100, Math.round(req.body.masteryThreshold)));
    db.settings.masteryThreshold = clamped;
  }
  if (Array.isArray(req.body?.sections)) {
    const cleaned: string[] = Array.from(
      new Set<string>(
        (req.body.sections as unknown[])
          .filter((s): s is string => typeof s === 'string')
          .map((s) => s.trim().slice(0, 32))
          .filter((s) => s.length > 0),
      ),
    );
    if (cleaned.length > 0) db.settings.sections = cleaned;
  }
  await saveDb(db);
  res.json({ settings: db.settings });
});

app.patch('/api/teacher/curriculum/:letterId', async (req, res) => {
  if (!requireTeacher(req, res)) return;
  const letterId = req.params.letterId as LetterId;
  if (!(letterId in LETTERS_MAP)) {
    res.status(404).json({ error: 'الحرف غير موجود.' });
    return;
  }
  const db = loadDb();
  const current = db.overrides[letterId] ?? {
    letterId,
    unlocked: true,
    reviewStatus: 'needs_teacher_review' as const,
    audioMap: {},
    updatedAt: new Date().toISOString(),
  };

  if (typeof req.body?.unlocked === 'boolean') current.unlocked = req.body.unlocked;
  if (req.body?.reviewStatus === 'approved' || req.body?.reviewStatus === 'needs_teacher_review') {
    current.reviewStatus = req.body.reviewStatus;
  }
  if (typeof req.body?.reviewNote === 'string') current.reviewNote = req.body.reviewNote.slice(0, 500);
  if (typeof req.body?.sourceDoc === 'string') current.sourceDoc = req.body.sourceDoc.trim().slice(0, 140);
  if (typeof req.body?.sourcePage === 'number' && req.body.sourcePage > 0 && req.body.sourcePage < 1000) {
    current.sourcePage = Math.floor(req.body.sourcePage);
  }
  if (Array.isArray(req.body?.words)) {
    current.words = req.body.words.slice(0, 20);
  }
  if (Array.isArray(req.body?.sentences)) {
    current.sentences = req.body.sentences.slice(0, 12);
  }
  if (Array.isArray(req.body?.customQuestions)) {
    current.customQuestions = req.body.customQuestions.slice(0, 15);
  }
  current.updatedAt = new Date().toISOString();
  db.overrides[letterId] = current;
  await saveDb(db);
  res.json({ override: current });
});

app.post('/api/teacher/curriculum/:letterId/audio', async (req, res) => {
  if (!requireTeacher(req, res)) return;
  const letterId = req.params.letterId as LetterId;
  if (!(letterId in LETTERS_MAP)) {
    res.status(404).json({ error: 'الحرف غير موجود.' });
    return;
  }
  const audioKey = typeof req.body?.audioKey === 'string' ? req.body.audioKey.trim() : '';
  const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';

  if (!/^[a-zA-Z0-9_-]{1,48}$/.test(audioKey)) {
    res.status(400).json({ error: 'مفتاح الصوت غير صالح.' });
    return;
  }
  const match = dataUrl.match(/^data:(audio\/[a-zA-Z0-9.+-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    res.status(400).json({ error: 'صيغة الملف الصوتي غير مدعومة.' });
    return;
  }
  const mime = match[1].toLowerCase();
  const ext = ALLOWED_AUDIO_MIME[mime];
  if (!ext) {
    res.status(400).json({ error: 'يرجى رفع ملف بصيغة MP3 أو WAV أو WEBM أو OGG أو M4A.' });
    return;
  }
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > MAX_AUDIO_BYTES) {
    res.status(400).json({ error: 'يجب ألا يتجاوز حجم التسجيل الصوتي ٢ ميجابايت.' });
    return;
  }

  loadDb(); // guarantees AUDIO_DIR exists
  const filename = `${crypto.randomUUID()}${ext}`;
  const targetPath = path.resolve(AUDIO_DIR, filename);
  if (!targetPath.startsWith(AUDIO_DIR + path.sep)) {
    res.status(400).json({ error: 'مسار غير مسموح.' });
    return;
  }

  fs.writeFileSync(targetPath, buffer);
  const db = loadDb();
  const current = db.overrides[letterId] ?? {
    letterId,
    unlocked: true,
    reviewStatus: 'needs_teacher_review' as const,
    audioMap: {},
    updatedAt: new Date().toISOString(),
  };

  // Clean up previous replaced audio file if any
  const oldUrl = current.audioMap[audioKey];
  if (oldUrl && oldUrl.startsWith('/api/audio/')) {
    const oldPath = path.resolve(AUDIO_DIR, path.basename(oldUrl));
    if (oldPath.startsWith(AUDIO_DIR + path.sep) && fs.existsSync(oldPath)) {
      fs.unlinkSync(oldPath);
    }
  }

  const publicUrl = `/api/audio/${filename}`;
  current.audioMap[audioKey] = publicUrl;
  current.updatedAt = new Date().toISOString();
  db.overrides[letterId] = current;
  await saveDb(db);

  res.status(201).json({ url: publicUrl, audioMap: current.audioMap });
});

app.delete('/api/teacher/curriculum/:letterId/audio/:audioKey', async (req, res) => {
  if (!requireTeacher(req, res)) return;
  const letterId = req.params.letterId as LetterId;
  const audioKey = String(req.params.audioKey || '');
  if (!(letterId in LETTERS_MAP)) {
    res.status(404).json({ error: 'الحرف غير موجود.' });
    return;
  }
  const db = loadDb();
  const current = db.overrides[letterId];
  if (current?.audioMap?.[audioKey]) {
    const oldUrl = current.audioMap[audioKey];
    if (oldUrl.startsWith('/api/audio/')) {
      const oldPath = path.resolve(AUDIO_DIR, path.basename(oldUrl));
      if (oldPath.startsWith(AUDIO_DIR + path.sep) && fs.existsSync(oldPath)) {
        fs.unlinkSync(oldPath);
      }
    }
    delete current.audioMap[audioKey];
    current.updatedAt = new Date().toISOString();
    await saveDb(db);
  }
  res.json({ ok: true, audioMap: current?.audioMap ?? {} });
});

async function startServer(): Promise<void> {
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kingdom of Letters server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
