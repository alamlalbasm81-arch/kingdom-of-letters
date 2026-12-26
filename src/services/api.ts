import type {
  AppSettings,
  AttemptRecord,
  LetterId,
  LetterOverride,
  QueuedAttemptPayload,
  StudentProfile,
  TeacherNotification,
} from '../types';
import {
  cloudFetchCurriculum,
  cloudFetchCurrentStudent,
  cloudFetchTeacherOverview,
  cloudLoginStudent,
  cloudRegisterStudent,
  cloudSaveStudentDraft,
  cloudSubmitStudentAttempt,
  cloudTeacherCreateStudent,
  cloudTeacherDeleteAudio,
  cloudTeacherDeleteStudent,
  cloudTeacherResetStudentAttempts,
  cloudTeacherSignInWithGoogle,
  cloudTeacherSignOut,
  cloudTeacherUpdateLetter,
  cloudTeacherUpdateSettings,
  cloudTeacherUpdateStudent,
  cloudTeacherUploadAudio,
  cloudUpdateStudentAvatar,
  isCurrentUserAdmin,
} from './cloudStore';
import { isFirebaseConfigured } from './firebase';
import {
  localClaimTeacherPasscode,
  localFetchCurrentStudent,
  localFetchCurriculum,
  localFetchTeacherOverview,
  localFetchTeacherStatus,
  localLoginStudent,
  localLoginTeacher,
  localRegisterStudent,
  localSaveStudentDraft,
  localSubmitStudentAttempt,
  localTeacherCreateStudent,
  localTeacherDeleteAudio,
  localTeacherDeleteStudent,
  localTeacherMarkNotificationsRead,
  localTeacherResetStudentAttempts,
  localTeacherUpdateLetter,
  localTeacherUpdateSettings,
  localTeacherUpdateStudent,
  localTeacherUploadAudio,
  localUpdateStudentAvatar,
} from './localStore';

// Session tokens are held strictly in JavaScript memory (never written to localStorage/sessionStorage).
let studentToken: string | null = null;
let teacherToken: string | null = null;
let activeLocalStudentId: string | null = null;
let activeCloudStudentKey: string | null = null;

// Automatically switched to true if /api/* is absent when Firebase is disabled.
let staticHostMode = false;

const OFFLINE_QUEUE_KEY = 'kingdom_offline_attempt_queue_v1';

class StaticApiUnavailableError extends Error {
  constructor() {
    super('STATIC_HOST_NO_API');
  }
}

export function isCloudSyncEnabled(): boolean {
  return isFirebaseConfigured;
}

export function isStaticHostMode(): boolean {
  return staticHostMode;
}

export function setStudentToken(token: string | null): void {
  studentToken = token;
  if (!token) {
    activeLocalStudentId = null;
    activeCloudStudentKey = null;
  } else if (token.startsWith('cloud_student:')) {
    activeCloudStudentKey = token.slice('cloud_student:'.length);
    activeLocalStudentId = null;
  } else if (token.startsWith('local_student:')) {
    activeLocalStudentId = token.slice('local_student:'.length);
    activeCloudStudentKey = null;
  }
}

export function getStudentToken(): string | null {
  return studentToken;
}

export function setTeacherToken(token: string | null): void {
  teacherToken = token;
}

export function getTeacherToken(): string | null {
  return teacherToken;
}

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  role?: 'student' | 'teacher',
): Promise<T> {
  if (staticHostMode) {
    throw new StaticApiUnavailableError();
  }

  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  const token = role === 'student' ? studentToken : role === 'teacher' ? teacherToken : null;
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(url, { ...options, headers });
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const isJson = contentType.includes('application/json');

  if (
    !isJson &&
    (res.status === 404 || res.status === 405 || res.status === 501 || contentType.includes('text/html'))
  ) {
    staticHostMode = true;
    throw new StaticApiUnavailableError();
  }

  const data = isJson ? await res.json().catch(() => ({})) : {};
  if (!res.ok) {
    if ((res.status === 404 || res.status === 405) && typeof data?.error !== 'string') {
      staticHostMode = true;
      throw new StaticApiUnavailableError();
    }
    throw new Error(typeof data?.error === 'string' ? data.error : 'تعذّر الاتصال بالخادم.');
  }
  return data as T;
}

export function readOfflineQueue(studentId?: string): QueuedAttemptPayload[] {
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
    const list = raw ? (JSON.parse(raw) as QueuedAttemptPayload[]) : [];
    if (!Array.isArray(list)) return [];
    return studentId ? list.filter((i) => i.studentId === studentId) : list;
  } catch {
    return [];
  }
}

export function enqueueOfflineAttempt(item: QueuedAttemptPayload): void {
  try {
    const list = readOfflineQueue();
    if (list.some((x) => x.attemptId === item.attemptId && x.studentId === item.studentId)) return;
    list.push(item);
    window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(list));
  } catch {
    // ignore quota issues
  }
}

function removeOfflineAttempt(studentId: string, attemptId: string): void {
  try {
    const list = readOfflineQueue().filter(
      (x) => !(x.studentId === studentId && x.attemptId === attemptId),
    );
    window.localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export async function fetchCurriculum(): Promise<{
  settings: AppSettings;
  overrides: Partial<Record<LetterId, LetterOverride>>;
  storageMode: string;
  firebaseConnected: boolean;
}> {
  if (isFirebaseConfigured) {
    try {
      return await cloudFetchCurriculum();
    } catch {
      return localFetchCurriculum();
    }
  }
  try {
    return await requestJson('/api/curriculum');
  } catch (err) {
    if (err instanceof StaticApiUnavailableError || staticHostMode) {
      return localFetchCurriculum();
    }
    throw err;
  }
}

export async function registerStudent(
  name: string,
  code: string,
  avatarId = 'salim',
  section = '',
): Promise<{
  token: string;
  isNew: boolean;
  student: StudentProfile;
  settings: AppSettings;
}> {
  if (isFirebaseConfigured) {
    const res = await cloudRegisterStudent(name, code, avatarId, section);
    setStudentToken(res.token);
    return res;
  }
  try {
    const result = await requestJson<{
      token: string;
      isNew: boolean;
      student: StudentProfile;
      settings: AppSettings;
    }>('/api/student/register', {
      method: 'POST',
      body: JSON.stringify({ name, code, avatarId, section }),
    });
    setStudentToken(result.token);
    return result;
  } catch (err) {
    if (err instanceof StaticApiUnavailableError || staticHostMode) {
      const localRes = await localRegisterStudent(name, code, avatarId, section);
      setStudentToken(localRes.token);
      return localRes;
    }
    throw err;
  }
}

export async function loginStudent(name: string, code: string): Promise<{
  token: string;
  isNew: boolean;
  student: StudentProfile;
  settings: AppSettings;
}> {
  if (isFirebaseConfigured) {
    const res = await cloudLoginStudent(name, code);
    setStudentToken(res.token);
    return res;
  }
  try {
    const result = await requestJson<{
      token: string;
      isNew: boolean;
      student: StudentProfile;
      settings: AppSettings;
    }>('/api/student/login', {
      method: 'POST',
      body: JSON.stringify({ name, code }),
    });
    setStudentToken(result.token);
    return result;
  } catch (err) {
    if (err instanceof StaticApiUnavailableError || staticHostMode) {
      const localRes = await localLoginStudent(name, code);
      setStudentToken(localRes.token);
      return localRes;
    }
    throw err;
  }
}

export async function fetchCurrentStudent(): Promise<{
  student: StudentProfile;
  settings: AppSettings;
}> {
  if (isFirebaseConfigured && activeCloudStudentKey) {
    return cloudFetchCurrentStudent(activeCloudStudentKey);
  }
  try {
    return await requestJson('/api/student/me', {}, 'student');
  } catch (err) {
    if ((err instanceof StaticApiUnavailableError || staticHostMode) && activeLocalStudentId) {
      return localFetchCurrentStudent(activeLocalStudentId);
    }
    throw err;
  }
}

export async function updateStudentAvatar(avatarId: string): Promise<{ student: StudentProfile }> {
  if (isFirebaseConfigured && activeCloudStudentKey) {
    return cloudUpdateStudentAvatar(activeCloudStudentKey, avatarId);
  }
  try {
    return await requestJson(
      '/api/student/avatar',
      {
        method: 'PATCH',
        body: JSON.stringify({ avatarId }),
      },
      'student',
    );
  } catch (err) {
    if ((err instanceof StaticApiUnavailableError || staticHostMode) && activeLocalStudentId) {
      return localUpdateStudentAvatar(activeLocalStudentId, avatarId);
    }
    throw err;
  }
}

export async function saveStudentDraft(key: string, stepIndex: number, clear = false): Promise<void> {
  if (!studentToken) return;
  if (isFirebaseConfigured && activeCloudStudentKey) {
    try {
      await cloudSaveStudentDraft(activeCloudStudentKey, key, stepIndex, clear);
    } catch {
      // Non-fatal draft save error
    }
    return;
  }
  if (staticHostMode && activeLocalStudentId) {
    localSaveStudentDraft(activeLocalStudentId, key, stepIndex, clear);
    return;
  }
  try {
    await requestJson(
      '/api/student/draft',
      {
        method: 'PUT',
        body: JSON.stringify({ key, stepIndex, clear }),
      },
      'student',
    );
  } catch (err) {
    if ((err instanceof StaticApiUnavailableError || staticHostMode) && activeLocalStudentId) {
      localSaveStudentDraft(activeLocalStudentId, key, stepIndex, clear);
    }
  }
}

export interface SubmitAttemptOutcome {
  savedToServer: boolean;
  queuedOffline: boolean;
  duplicate?: boolean;
  record?: AttemptRecord;
  student?: StudentProfile;
  error?: string;
}

export async function submitStudentAttempt(
  payload: QueuedAttemptPayload,
): Promise<SubmitAttemptOutcome> {
  if (isFirebaseConfigured) {
    if (!activeCloudStudentKey || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      enqueueOfflineAttempt(payload);
      return { savedToServer: false, queuedOffline: true };
    }
    try {
      const res = await cloudSubmitStudentAttempt(payload);
      removeOfflineAttempt(payload.studentId, payload.attemptId);
      return {
        savedToServer: true,
        queuedOffline: false,
        duplicate: res.duplicate,
        record: res.record,
        student: res.student,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذّر الحفظ السحابي حاليًا.';
      // Do not queue lock/validation errors; surface them directly
      if (msg.includes('يُفْتَحُ') || msg.includes('تُفْتَحُ') || msg.includes('مُغْلَقٌ')) {
        return { savedToServer: false, queuedOffline: false, error: msg };
      }
      enqueueOfflineAttempt(payload);
      return { savedToServer: false, queuedOffline: true, error: msg };
    }
  }

  if (staticHostMode) {
    const res = localSubmitStudentAttempt(payload);
    removeOfflineAttempt(payload.studentId, payload.attemptId);
    return {
      savedToServer: true,
      queuedOffline: false,
      duplicate: res.duplicate,
      record: res.record,
      student: res.student,
    };
  }

  if (!studentToken || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    enqueueOfflineAttempt(payload);
    return { savedToServer: false, queuedOffline: true };
  }

  try {
    const res = await requestJson<{
      saved: boolean;
      duplicate: boolean;
      record: AttemptRecord;
      student: StudentProfile;
    }>(
      '/api/student/attempts',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      'student',
    );
    if (res.saved) {
      removeOfflineAttempt(payload.studentId, payload.attemptId);
      return {
        savedToServer: true,
        queuedOffline: false,
        duplicate: res.duplicate,
        record: res.record,
        student: res.student,
      };
    }
    enqueueOfflineAttempt(payload);
    return { savedToServer: false, queuedOffline: true };
  } catch (err) {
    if (err instanceof StaticApiUnavailableError || staticHostMode) {
      const localRes = localSubmitStudentAttempt(payload);
      removeOfflineAttempt(payload.studentId, payload.attemptId);
      return {
        savedToServer: true,
        queuedOffline: false,
        duplicate: localRes.duplicate,
        record: localRes.record,
        student: localRes.student,
      };
    }
    enqueueOfflineAttempt(payload);
    return {
      savedToServer: false,
      queuedOffline: true,
      error: err instanceof Error ? err.message : 'تعذّر الحفظ السحابي حاليًا.',
    };
  }
}

export async function flushOfflineAttempts(
  studentId: string,
): Promise<{ syncedCount: number; latestStudent?: StudentProfile; remainingCount: number }> {
  const pending = readOfflineQueue(studentId);
  if (!studentToken || pending.length === 0) {
    return { syncedCount: 0, remainingCount: pending.length };
  }
  let syncedCount = 0;
  let latestStudent: StudentProfile | undefined;

  for (const item of pending) {
    if (isFirebaseConfigured && activeCloudStudentKey) {
      try {
        const res = await cloudSubmitStudentAttempt(item);
        removeOfflineAttempt(studentId, item.attemptId);
        syncedCount += 1;
        latestStudent = res.student;
        continue;
      } catch {
        break;
      }
    }
    if (staticHostMode) {
      const res = localSubmitStudentAttempt(item);
      removeOfflineAttempt(studentId, item.attemptId);
      syncedCount += 1;
      latestStudent = res.student;
      continue;
    }
    try {
      const res = await requestJson<{
        saved: boolean;
        student: StudentProfile;
      }>(
        '/api/student/attempts',
        {
          method: 'POST',
          body: JSON.stringify(item),
        },
        'student',
      );
      if (res.saved) {
        removeOfflineAttempt(studentId, item.attemptId);
        syncedCount += 1;
        latestStudent = res.student;
      }
    } catch (err) {
      if (err instanceof StaticApiUnavailableError || staticHostMode) {
        const res = localSubmitStudentAttempt(item);
        removeOfflineAttempt(studentId, item.attemptId);
        syncedCount += 1;
        latestStudent = res.student;
      } else {
        break;
      }
    }
  }

  return {
    syncedCount,
    latestStudent,
    remainingCount: readOfflineQueue(studentId).length,
  };
}

// ======================== TEACHER API ========================

export async function fetchTeacherStatus(): Promise<{
  configured: boolean;
  viaEnv: boolean;
  needsClaim: boolean;
  authenticated: boolean;
  cloudAuth?: boolean;
}> {
  if (isFirebaseConfigured) {
    const isAdmin = await isCurrentUserAdmin();
    return {
      configured: true,
      viaEnv: false,
      needsClaim: false,
      authenticated: isAdmin,
      cloudAuth: true,
    };
  }
  try {
    return await requestJson('/api/teacher/status', {}, 'teacher');
  } catch (err) {
    if (err instanceof StaticApiUnavailableError || staticHostMode) {
      return localFetchTeacherStatus(Boolean(teacherToken));
    }
    throw err;
  }
}

export async function loginTeacherWithGoogle(): Promise<void> {
  await cloudTeacherSignInWithGoogle();
  teacherToken = 'cloud_teacher_session';
}

export async function logoutTeacher(): Promise<void> {
  teacherToken = null;
  if (isFirebaseConfigured) {
    await cloudTeacherSignOut();
  }
}

export async function claimTeacherPasscode(passcode: string): Promise<void> {
  try {
    const res = await requestJson<{ token: string }>('/api/teacher/claim', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    });
    teacherToken = res.token;
  } catch (err) {
    if (err instanceof StaticApiUnavailableError || staticHostMode) {
      const res = await localClaimTeacherPasscode(passcode);
      teacherToken = res.token;
      return;
    }
    throw err;
  }
}

export async function loginTeacher(passcode: string): Promise<void> {
  try {
    const res = await requestJson<{ token: string }>('/api/teacher/login', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    });
    teacherToken = res.token;
  } catch (err) {
    if (err instanceof StaticApiUnavailableError || staticHostMode) {
      const res = await localLoginTeacher(passcode);
      teacherToken = res.token;
      return;
    }
    throw err;
  }
}

export interface TeacherOverviewData {
  settings: AppSettings;
  students: StudentProfile[];
  attempts: AttemptRecord[];
  overrides: Partial<Record<LetterId, LetterOverride>>;
  notifications: TeacherNotification[];
  storageMode: string;
  firebaseConnected: boolean;
}

export async function fetchTeacherOverview(): Promise<TeacherOverviewData> {
  if (isFirebaseConfigured) {
    return cloudFetchTeacherOverview();
  }
  try {
    return await requestJson('/api/teacher/overview', {}, 'teacher');
  } catch (err) {
    if (err instanceof StaticApiUnavailableError || staticHostMode) {
      return localFetchTeacherOverview();
    }
    throw err;
  }
}

export async function teacherCreateStudent(input: {
  name: string;
  code: string;
  section: string;
  avatarId: string;
}): Promise<{ student: StudentProfile }> {
  if (isFirebaseConfigured) {
    return cloudTeacherCreateStudent(input);
  }
  try {
    return await requestJson(
      '/api/teacher/students',
      { method: 'POST', body: JSON.stringify(input) },
      'teacher',
    );
  } catch (err) {
    if (err instanceof StaticApiUnavailableError || staticHostMode) {
      return localTeacherCreateStudent(input);
    }
    throw err;
  }
}

export async function teacherUpdateStudent(
  id: string,
  input: { name?: string; section?: string; newCode?: string },
): Promise<{ student: StudentProfile }> {
  if (isFirebaseConfigured) {
    return cloudTeacherUpdateStudent(id, input);
  }
  try {
    return await requestJson(
      `/api/teacher/students/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(input) },
      'teacher',
    );
  } catch (err) {
    if (err instanceof StaticApiUnavailableError || staticHostMode) {
      return localTeacherUpdateStudent(id, input);
    }
    throw err;
  }
}

export async function teacherDeleteStudent(id: string): Promise<void> {
  if (isFirebaseConfigured) {
    await cloudTeacherDeleteStudent(id);
    return;
  }
  try {
    await requestJson(`/api/teacher/students/${encodeURIComponent(id)}`, { method: 'DELETE' }, 'teacher');
  } catch (err) {
    if (err instanceof StaticApiUnavailableError || staticHostMode) {
      localTeacherDeleteStudent(id);
      return;
    }
    throw err;
  }
}

export async function teacherResetStudentAttempts(id: string): Promise<{ student: StudentProfile }> {
  if (isFirebaseConfigured) {
    return cloudTeacherResetStudentAttempts(id);
  }
  try {
    return await requestJson(
      `/api/teacher/students/${encodeURIComponent(id)}/attempts`,
      { method: 'DELETE' },
      'teacher',
    );
  } catch (err) {
    if (err instanceof StaticApiUnavailableError || staticHostMode) {
      return localTeacherResetStudentAttempts(id);
    }
    throw err;
  }
}

export async function teacherMarkNotificationsRead(): Promise<void> {
  if (isFirebaseConfigured) {
    return;
  }
  try {
    await requestJson('/api/teacher/notifications/read', { method: 'POST' }, 'teacher');
  } catch (err) {
    if (err instanceof StaticApiUnavailableError || staticHostMode) {
      localTeacherMarkNotificationsRead();
      return;
    }
    throw err;
  }
}

export async function teacherUpdateSettings(input: {
  masteryThreshold?: number;
  sections?: string[];
}): Promise<{ settings: AppSettings }> {
  if (isFirebaseConfigured) {
    return cloudTeacherUpdateSettings(input);
  }
  try {
    return await requestJson(
      '/api/teacher/settings',
      { method: 'PATCH', body: JSON.stringify(input) },
      'teacher',
    );
  } catch (err) {
    if (err instanceof StaticApiUnavailableError || staticHostMode) {
      return localTeacherUpdateSettings(input);
    }
    throw err;
  }
}

export async function teacherUpdateLetter(
  letterId: LetterId,
  patch: Partial<LetterOverride>,
): Promise<{ override: LetterOverride }> {
  if (isFirebaseConfigured) {
    return cloudTeacherUpdateLetter(letterId, patch);
  }
  try {
    return await requestJson(
      `/api/teacher/curriculum/${encodeURIComponent(letterId)}`,
      { method: 'PATCH', body: JSON.stringify(patch) },
      'teacher',
    );
  } catch (err) {
    if (err instanceof StaticApiUnavailableError || staticHostMode) {
      return localTeacherUpdateLetter(letterId, patch);
    }
    throw err;
  }
}

export async function teacherUploadAudio(
  letterId: LetterId,
  audioKey: string,
  dataUrl: string,
): Promise<{ url: string; audioMap: Record<string, string> }> {
  if (isFirebaseConfigured) {
    return cloudTeacherUploadAudio(letterId, audioKey, dataUrl);
  }
  try {
    return await requestJson(
      `/api/teacher/curriculum/${encodeURIComponent(letterId)}/audio`,
      { method: 'POST', body: JSON.stringify({ audioKey, dataUrl }) },
      'teacher',
    );
  } catch (err) {
    if (err instanceof StaticApiUnavailableError || staticHostMode) {
      return localTeacherUploadAudio(letterId, audioKey, dataUrl);
    }
    throw err;
  }
}

export async function teacherDeleteAudio(
  letterId: LetterId,
  audioKey: string,
): Promise<{ audioMap: Record<string, string> }> {
  if (isFirebaseConfigured) {
    return cloudTeacherDeleteAudio(letterId, audioKey);
  }
  try {
    return await requestJson(
      `/api/teacher/curriculum/${encodeURIComponent(letterId)}/audio/${encodeURIComponent(audioKey)}`,
      { method: 'DELETE' },
      'teacher',
    );
  } catch (err) {
    if (err instanceof StaticApiUnavailableError || staticHostMode) {
      return localTeacherDeleteAudio(letterId, audioKey);
    }
    throw err;
  }
}
