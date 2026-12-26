import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Bell,
  BookOpenCheck,
  Check,
  CheckCheck,
  Download,
  FileSpreadsheet,
  FileText,
  Grid3x3,
  KeyRound,
  LayoutDashboard,
  Loader2,
  LogOut,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { LETTERS_LIST, LETTERS_MAP } from '../data/letters/index';
import { ADAPTIVE_LEVEL_INFO, ALL_GAMES, SKILL_LABELS } from '../data/units';
import {
  claimTeacherPasscode,
  fetchTeacherOverview,
  fetchTeacherStatus,
  isCloudSyncEnabled,
  loginTeacher,
  loginTeacherWithGoogle,
  logoutTeacher,
  setTeacherToken,
  teacherCreateStudent,
  teacherDeleteStudent,
  teacherMarkNotificationsRead,
  teacherResetStudentAttempts,
  teacherUpdateSettings,
  teacherUpdateStudent,
  type TeacherOverviewData,
} from '../services/api';
import type { AppSettings, LetterId, LetterOverride, SkillKey, StudentProfile } from '../types';
import {
  escapeCsvCell,
  formatArabicDate,
  formatArabicDateTime,
  toArabicDigits,
} from '../utils/arabic';
import {
  compareAttemptsBySectionThenName,
  compareStudentsBySectionThenName,
  DEFAULT_CLASS_SECTIONS,
  makeSafeSectionFileSlug,
  sortSections,
} from '../utils/sections';
import { OMANI_AVATARS, OmaniAvatar } from './OmaniAvatar';
import { TeacherContentEditor } from './TeacherContentEditor';

type DashboardTab = 'overview' | 'students' | 'matrix' | 'analytics' | 'curriculum' | 'reports';

interface TeacherDashboardProps {
  initialSettings: AppSettings;
  onExit: () => void;
}

const SKILL_KEYS: SkillKey[] = [
  'visual_recognition',
  'letter_forms',
  'sound_discrimination',
  'syllable_synthesis',
  'word_reading',
];

function downloadUtf8Csv(filename: string, rows: Array<Array<string | number | null | undefined>>) {
  const csvBody = rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  const blob = new Blob([`\uFEFF${csvBody}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function getMasteryTier(score: number | null | undefined, threshold: number) {
  if (score === null || score === undefined) {
    return {
      label: 'لم يبدأ',
      short: '—',
      cellClass: 'bg-slate-100 text-slate-500 border-slate-200',
    };
  }
  if (score >= threshold) {
    return {
      label: 'متقن',
      short: 'متقن',
      cellClass: 'bg-emerald-100 text-emerald-950 border-emerald-300',
    };
  }
  if (score >= 60) {
    return {
      label: 'تعزيز',
      short: 'تعزيز',
      cellClass: 'bg-amber-100 text-amber-950 border-amber-300',
    };
  }
  return {
    label: 'دعم',
    short: 'دعم',
    cellClass: 'bg-orange-100 text-orange-950 border-orange-300',
  };
}

function formatAdventureName(adventureId: string): string {
  if (adventureId.startsWith('review_unit')) {
    const num = adventureId.replace('review_unit', '');
    return `مراجعة المحور ${toArabicDigits(num)}`;
  }
  const letter = LETTERS_MAP[adventureId as LetterId];
  return letter ? `حرف ${letter.name}` : adventureId;
}

export const TeacherDashboard: React.FC<TeacherDashboardProps> = ({
  initialSettings,
  onExit,
}) => {
  const [authState, setAuthState] = useState<'loading' | 'claim' | 'login' | 'ready'>('loading');
  const [viaEnv, setViaEnv] = useState(false);
  const [cloudAuth, setCloudAuth] = useState(isCloudSyncEnabled());
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [data, setData] = useState<TeacherOverviewData | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<DashboardTab>('overview');
  const [statusMessage, setStatusMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Student management state
  const [studentSearch, setStudentSearch] = useState('');
  const [sectionFilter, setSectionFilter] = useState('all');
  const [showAddStudent, setShowAddStudent] = useState(false);
  const [newStudentName, setNewStudentName] = useState('');
  const [newStudentCode, setNewStudentCode] = useState('');
  const [newStudentSection, setNewStudentSection] = useState(
    initialSettings.sections[0] ?? DEFAULT_CLASS_SECTIONS[0],
  );
  const [newStudentAvatar, setNewStudentAvatar] = useState('salim');
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editSection, setEditSection] = useState('');
  const [editNewCode, setEditNewCode] = useState('');
  const [confirmAction, setConfirmAction] = useState<{ id: string; type: 'delete' | 'reset' } | null>(null);
  const [newSectionInput, setNewSectionInput] = useState('');

  // Matrix & threshold state
  const [thresholdDraft, setThresholdDraft] = useState(initialSettings.masteryThreshold);
  const [matrixSection, setMatrixSection] = useState('all');

  // Individual analytics
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');

  // Reports
  const [reportMode, setReportMode] = useState<'section' | 'individual'>('section');
  const [reportSection, setReportSection] = useState('all');
  const [reportStudentId, setReportStudentId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const loadOverview = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const overview = await fetchTeacherOverview();
      setData(overview);
      setThresholdDraft(overview.settings.masteryThreshold);
      setNewStudentSection(
        (prev) => prev || overview.settings.sections[0] || DEFAULT_CLASS_SECTIONS[0],
      );
      setSelectedStudentId((prev) =>
        prev && overview.students.some((s) => s.id === prev)
          ? prev
          : overview.students[0]?.id ?? '',
      );
      setReportStudentId((prev) =>
        prev && overview.students.some((s) => s.id === prev)
          ? prev
          : overview.students[0]?.id ?? '',
      );
      setAuthState('ready');
    } catch (err) {
      setTeacherToken(null);
      setAuthError(err instanceof Error ? err.message : 'يرجى تسجيل الدخول مجددًا.');
      setAuthState('login');
    } finally {
      if (!silent) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchTeacherStatus()
      .then((status) => {
        if (!active) return;
        setViaEnv(status.viaEnv);
        setCloudAuth(Boolean(status.cloudAuth ?? isCloudSyncEnabled()));
        if (status.authenticated) {
          void loadOverview();
        } else if (status.needsClaim) {
          setAuthState('claim');
        } else {
          setAuthState('login');
        }
      })
      .catch(() => {
        if (!active) return;
        setAuthError('تعذّر التحقق من حالة الخادم.');
        setAuthState('login');
      });
    return () => {
      active = false;
    };
  }, [loadOverview]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authBusy) return;
    setAuthError('');
    const trimmed = passcode.trim();

    if (authState === 'claim') {
      if (trimmed.length < 6) {
        setAuthError('يرجى اختيار كلمة مرور مكوّنة من ٦ أحرف أو أرقام على الأقل.');
        return;
      }
      if (trimmed !== confirmPasscode.trim()) {
        setAuthError('كلمتا المرور غير متطابقتين.');
        return;
      }
    } else if (trimmed.length < 4) {
      setAuthError('أدخلي كلمة مرور لوحة المعلمة.');
      return;
    }

    setAuthBusy(true);
    try {
      if (authState === 'claim') {
        await claimTeacherPasscode(trimmed);
      } else {
        await loginTeacher(trimmed);
      }
      setPasscode('');
      setConfirmPasscode('');
      await loadOverview();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'تعذّر تسجيل الدخول.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (authBusy) return;
    setAuthError('');
    setAuthBusy(true);
    try {
      await loginTeacherWithGoogle();
      await loadOverview();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'تعذّر تسجيل الدخول بحساب Google.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = () => {
    void logoutTeacher();
    setData(null);
    onExit();
  };

  const settings = data?.settings ?? initialSettings;
  const students = useMemo(
    () =>
      [...(data?.students ?? [])].sort((a, b) =>
        compareStudentsBySectionThenName(a, b, settings.sections),
      ),
    [data?.students, settings.sections],
  );
  const attempts = data?.attempts ?? [];
  const overrides = data?.overrides ?? {};
  const notifications = data?.notifications ?? [];
  const unreadCount = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);

  // Overview aggregates (strictly computed from real server records)
  const overviewStats = useMemo(() => {
    const summative = attempts.filter((a) => a.mode === 'assessment' || a.mode === 'review');
    const avgMastery =
      summative.length > 0
        ? Math.round(summative.reduce((sum, a) => sum + a.masteryPercent, 0) / summative.length)
        : null;
    const approvedCount = LETTERS_LIST.filter(
      (l) => (overrides[l.id]?.reviewStatus ?? l.reviewStatus) === 'approved',
    ).length;

    const perLetter = LETTERS_LIST.map((l) => {
      const scores = students
        .map((s) => s.letterProgress[l.id]?.bestAssessmentMastery)
        .filter((v): v is number => v !== null && v !== undefined);
      const masteredBy = students.filter((s) => s.letterProgress[l.id]?.mastered).length;
      const avg = scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;
      return { letter: l, avg, count: scores.length, masteredBy };
    }).filter((x) => x.count > 0);

    const topLetters = [...perLetter].sort((a, b) => (b.avg ?? 0) - (a.avg ?? 0)).slice(0, 4);
    const supportLetters = [...perLetter]
      .filter((x) => (x.avg ?? 100) < settings.masteryThreshold)
      .sort((a, b) => (a.avg ?? 0) - (b.avg ?? 0))
      .slice(0, 4);

    return { avgMastery, approvedCount, summativeCount: summative.length, topLetters, supportLetters };
  }, [attempts, overrides, settings.masteryThreshold, students]);

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return students.filter((s) => {
      if (sectionFilter !== 'all' && s.section !== sectionFilter) return false;
      if (q && !s.name.toLowerCase().includes(q) && !s.section.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [sectionFilter, studentSearch, students]);

  const matrixStudents = useMemo(() => {
    if (matrixSection === 'all') return students;
    return students.filter((s) => s.section === matrixSection);
  }, [matrixSection, students]);

  const selectedStudent = useMemo(
    () => students.find((s) => s.id === selectedStudentId) ?? null,
    [selectedStudentId, students],
  );

  const selectedStudentAttempts = useMemo(
    () => attempts.filter((a) => a.studentId === selectedStudentId),
    [attempts, selectedStudentId],
  );

  const allSectionChoices = useMemo(() => {
    const set = new Set(settings.sections);
    students.forEach((s) => {
      if (s.section) set.add(s.section);
    });
    return sortSections(Array.from(set), settings.sections);
  }, [settings.sections, students]);

  // Filtered reports data + earliest vs latest self-progress comparison
  const reportData = useMemo(() => {
    const startTs = fromDate ? new Date(`${fromDate}T00:00:00`).getTime() : null;
    const endTs = toDate ? new Date(`${toDate}T23:59:59`).getTime() : null;

    const targetStudents =
      reportMode === 'individual' && reportStudentId
        ? students.filter((s) => s.id === reportStudentId)
        : reportSection === 'all'
          ? students
          : students.filter((s) => s.section === reportSection);

    const sortedTargetStudents = [...targetStudents].sort((a, b) =>
      compareStudentsBySectionThenName(a, b, settings.sections),
    );

    const studentIdSet = new Set(sortedTargetStudents.map((s) => s.id));
    const filteredAttempts = attempts
      .filter((a) => {
        if (!studentIdSet.has(a.studentId)) return false;
        const ts = new Date(a.completedAt).getTime();
        if (startTs !== null && ts < startTs) return false;
        if (endTs !== null && ts > endTs) return false;
        return true;
      })
      .sort((a, b) => compareAttemptsBySectionThenName(a, b, settings.sections));

    const growthRows = sortedTargetStudents.map((st) => {
      const stSummative = filteredAttempts
        .filter((a) => a.studentId === st.id && (a.mode === 'assessment' || a.mode === 'review'))
        .sort((a, b) => a.completedAt.localeCompare(b.completedAt));
      const earliest = stSummative[0] ?? null;
      const latest = stSummative.length > 0 ? stSummative[stSummative.length - 1] : null;
      const delta = earliest && latest && stSummative.length >= 2 ? latest.masteryPercent - earliest.masteryPercent : null;
      return { student: st, count: stSummative.length, earliest, latest, delta };
    });

    const sectionGroups = new Map<string, typeof growthRows>();
    for (const row of growthRows) {
      const key = row.student.section || 'غير مُسنَد';
      const arr = sectionGroups.get(key) ?? [];
      arr.push(row);
      sectionGroups.set(key, arr);
    }
    const groupedGrowthRows = sortSections(Array.from(sectionGroups.keys()), settings.sections).map(
      (section) => ({ section, rows: sectionGroups.get(section) ?? [] }),
    );

    return {
      targetStudents: sortedTargetStudents,
      filteredAttempts,
      growthRows,
      groupedGrowthRows,
    };
  }, [attempts, fromDate, reportMode, reportSection, reportStudentId, settings.sections, students, toDate]);

  // Mutations
  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    if (newStudentName.trim().length < 2 || newStudentCode.trim().length < 2) {
      setStatusMessage({ kind: 'err', text: 'يرجى إدخال اسم الطالب ورمزه (حرفان على الأقل لكل منهما).' });
      return;
    }
    try {
      const res = await teacherCreateStudent({
        name: newStudentName.trim(),
        code: newStudentCode.trim(),
        section: newStudentSection,
        avatarId: newStudentAvatar,
      });
      setData((prev) => (prev ? { ...prev, students: [...prev.students, res.student] } : prev));
      setNewStudentName('');
      setNewStudentCode('');
      setShowAddStudent(false);
      setStatusMessage({ kind: 'ok', text: `تمت إضافة الطالب «${res.student.name}» بنجاح.` });
    } catch (err) {
      setStatusMessage({ kind: 'err', text: err instanceof Error ? err.message : 'تعذرت إضافة الطالب.' });
    }
  };

  const beginEditStudent = (st: StudentProfile) => {
    setEditingStudentId(st.id);
    setEditName(st.name);
    setEditSection(st.section);
    setEditNewCode('');
    setConfirmAction(null);
  };

  const handleSaveEditStudent = async (id: string) => {
    setStatusMessage(null);
    try {
      const res = await teacherUpdateStudent(id, {
        name: editName.trim() || undefined,
        section: editSection.trim() || undefined,
        newCode: editNewCode.trim() ? editNewCode.trim() : undefined,
      });
      setData((prev) =>
        prev
          ? { ...prev, students: prev.students.map((s) => (s.id === id ? res.student : s)) }
          : prev,
      );
      setEditingStudentId(null);
      setStatusMessage({ kind: 'ok', text: `تم تحديث بيانات «${res.student.name}».` });
    } catch (err) {
      setStatusMessage({ kind: 'err', text: err instanceof Error ? err.message : 'تعذر تحديث البيانات.' });
    }
  };

  const handleDeleteOrReset = async (id: string, type: 'delete' | 'reset') => {
    setStatusMessage(null);
    try {
      if (type === 'delete') {
        await teacherDeleteStudent(id);
        setData((prev) =>
          prev
            ? {
                ...prev,
                students: prev.students.filter((s) => s.id !== id),
                attempts: prev.attempts.filter((a) => a.studentId !== id),
                notifications: prev.notifications.filter((n) => n.studentId !== id),
              }
            : prev,
        );
        setStatusMessage({ kind: 'ok', text: 'تم حذف ملف الطالب ومحاولاته بنجاح.' });
      } else {
        const res = await teacherResetStudentAttempts(id);
        setData((prev) =>
          prev
            ? {
                ...prev,
                students: prev.students.map((s) => (s.id === id ? res.student : s)),
                attempts: prev.attempts.filter((a) => a.studentId !== id),
              }
            : prev,
        );
        setStatusMessage({ kind: 'ok', text: `تم تصفير محاولات «${res.student.name}».` });
      }
      setConfirmAction(null);
    } catch (err) {
      setStatusMessage({ kind: 'err', text: err instanceof Error ? err.message : 'تعذّر تنفيذ الإجراء.' });
    }
  };

  const handleAddSection = async () => {
    const label = newSectionInput.trim();
    if (!label || settings.sections.includes(label)) return;
    try {
      const res = await teacherUpdateSettings({ sections: [...settings.sections, label] });
      setData((prev) => (prev ? { ...prev, settings: res.settings } : prev));
      setNewSectionInput('');
      setStatusMessage({ kind: 'ok', text: `تمت إضافة الشعبة «${label}».` });
    } catch (err) {
      setStatusMessage({ kind: 'err', text: err instanceof Error ? err.message : 'تعذرت إضافة الشعبة.' });
    }
  };

  const handleSaveThreshold = async () => {
    const val = Math.max(50, Math.min(100, Math.round(Number(thresholdDraft) || 80)));
    setStatusMessage(null);
    try {
      await teacherUpdateSettings({ masteryThreshold: val });
      await loadOverview(true);
      setStatusMessage({ kind: 'ok', text: `تم اعتماد معيار الإتقان الجديد (${val}%) وإعادة احتساب المصفوفة.` });
    } catch (err) {
      setStatusMessage({ kind: 'err', text: err instanceof Error ? err.message : 'تعذر تحديث المعيار.' });
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await teacherMarkNotificationsRead();
      setData((prev) =>
        prev
          ? { ...prev, notifications: prev.notifications.map((n) => ({ ...n, read: true })) }
          : prev,
      );
    } catch {
      // ignore
    }
  };

  const handleOverrideUpdated = (letterId: LetterId, override: LetterOverride) => {
    setData((prev) =>
      prev ? { ...prev, overrides: { ...prev.overrides, [letterId]: override } } : prev,
    );
  };

  const handleExportSummaryCsv = () => {
    const header = [
      'الشعبة / الصف',
      'اسم الطالب',
      'المرحلة',
      'المستوى التكيفي',
      'الحروف المتقنة',
      'النجوم التحفيزية',
      'التقدم العام (%)',
      ...LETTERS_LIST.map((l) => `${l.name} (%)`),
    ];
    const rows = reportData.targetStudents.map((s) => [
      s.section,
      s.name,
      s.grade,
      ADAPTIVE_LEVEL_INFO[s.adaptiveLevel].title,
      s.masteredLettersCount,
      s.totalStars,
      s.overallProgressPercent,
      ...LETTERS_LIST.map((l) => s.letterProgress[l.id]?.bestAssessmentMastery ?? ''),
    ]);
    const slug =
      reportMode === 'individual' && reportData.targetStudents[0]
        ? makeSafeSectionFileSlug(reportData.targetStudents[0].section)
        : makeSafeSectionFileSlug(reportSection);
    downloadUtf8Csv(`kingdom-of-letters-mastery-${slug}.csv`, [header, ...rows]);
  };

  const handleExportAttemptsCsv = () => {
    const header = [
      'الشعبة / الصف',
      'اسم الطالب',
      'التاريخ والوقت',
      'المحطة',
      'التحدي',
      'النوع',
      'صحيح من أول محاولة بدون تلميح',
      'إجمالي الأسئلة',
      'التلميحات',
      'نسبة الإتقان (%)',
      'النجوم',
    ];
    const rows = reportData.filteredAttempts.map((a) => [
      a.section,
      a.studentName,
      formatArabicDateTime(a.completedAt),
      formatAdventureName(a.adventureId),
      a.challengeName,
      a.mode === 'assessment' ? 'تقويم' : a.mode === 'review' ? 'مراجعة شاملة' : 'لعبة تدريبية',
      a.firstTryNoHintCorrect,
      a.totalQuestions,
      a.hintsUsed,
      a.masteryPercent,
      a.starsEarned,
    ]);
    const slug =
      reportMode === 'individual' && reportData.targetStudents[0]
        ? makeSafeSectionFileSlug(reportData.targetStudents[0].section)
        : makeSafeSectionFileSlug(reportSection);
    downloadUtf8Csv(`kingdom-of-letters-attempts-${slug}.csv`, [header, ...rows]);
  };

  // ======================== AUTH GATE ========================
  if (authState !== 'ready') {
    return (
      <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-7 sm:p-8 shadow-sm space-y-5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onExit}
              className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
              <span>العودة للرئيسية</span>
            </button>
            <span className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-200 text-teal-800 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </span>
          </div>

          {authState === 'loading' ? (
            <div className="py-10 text-center text-slate-600 flex flex-col items-center gap-3">
              <Loader2 className="w-7 h-7 animate-spin text-teal-700" />
              <p className="text-sm font-semibold">جاري التحقق من حالة اللوحة...</p>
            </div>
          ) : (
            <>
              <div>
                <p className="text-xs font-bold text-teal-800">{initialSettings.schoolName}</p>
                <h1 className="mt-1 font-display text-2xl font-extrabold text-slate-900">
                  {cloudAuth
                    ? 'دخول لوحة المعلمة السحابية'
                    : authState === 'claim'
                      ? 'إعداد كلمة مرور لوحة المعلمة'
                      : 'دخول لوحة المعلمة'}
                </h1>
                <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                  {cloudAuth
                    ? `سجّلي الدخول بحساب Google المعتمد للمعلمة لمتابعة جميع الطلاب عبر كافة الأجهزة (${initialSettings.teacherName}).`
                    : authState === 'claim'
                      ? `مرحبًا (${initialSettings.teacherName}). عند أول استخدام، أنشئي كلمة مرور خاصة لحماية سجلات الطلاب (تُحفظ مشفّرة على الخادم).`
                      : viaEnv
                        ? 'أدخلي رمز الدخول المعتمد في إعدادات البيئة.'
                        : `أدخلي كلمة مرور لوحة المعلمة (${initialSettings.teacherName}).`}
                </p>
              </div>

              {cloudAuth ? (
                <div className="space-y-4">
                  {authError && (
                    <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-900 leading-relaxed">
                      {authError}
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void handleGoogleLogin()}
                    className="btn-3d w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-800 hover:bg-teal-700 py-3.5 font-display text-base font-extrabold text-white shadow-[0_3px_0_#134e4a] cursor-pointer disabled:opacity-60"
                  >
                    {authBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-5 h-5" />}
                    <span>{authBusy ? 'جاري تسجيل الدخول...' : 'الدخول بحساب المعلمة (Google)'}</span>
                  </button>
                  <p className="text-xs text-slate-500 text-center leading-relaxed">
                    ملاحظة: الطلاب لا يحتاجون إلى حساب Google مطلقًا؛ يدخلون فقط بالاسم والرمز والصف، وتصل إنجازاتهم فورًا إلى هنا.
                  </p>
                </div>
              ) : (
                <form onSubmit={(e) => void handleAuthSubmit(e)} className="space-y-4">
                  <div>
                    <label htmlFor="teacher-pass" className="block text-sm font-bold text-slate-800 mb-1.5">
                      كلمة المرور
                    </label>
                    <input
                      id="teacher-pass"
                      type="password"
                      autoFocus
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      placeholder={authState === 'claim' ? '٦ أحرف أو أرقام على الأقل' : 'أدخلي كلمة المرور'}
                      className="w-full rounded-xl border-2 border-slate-200 bg-slate-50 px-4 py-3 text-base text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
                    />
                  </div>

                  {authState === 'claim' && (
                    <div>
                      <label htmlFor="teacher-pass-confirm" className="block text-sm font-bold text-slate-800 mb-1.5">
                        تأكيد كلمة المرور
                      </label>
                      <input
                        id="teacher-pass-confirm"
                        type="password"
                        value={confirmPasscode}
                        onChange={(e) => setConfirmPasscode(e.target.value)}
                        placeholder="أعيدي إدخال كلمة المرور"
                        className="w-full rounded-xl border-2 border-slate-200 bg-slate-50 px-4 py-3 text-base text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
                      />
                    </div>
                  )}

                  {authError && (
                    <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-900">
                      {authError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={authBusy}
                    className="btn-3d w-full inline-flex items-center justify-center gap-2 rounded-xl bg-teal-800 hover:bg-teal-700 py-3 font-display text-base font-extrabold text-white shadow-[0_3px_0_#134e4a] cursor-pointer disabled:opacity-60"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>
                      {authBusy
                        ? 'جاري التحقق...'
                        : authState === 'claim'
                          ? 'حفظ كلمة المرور والدخول'
                          : 'دخول اللوحة'}
                    </span>
                  </button>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  // ======================== AUTHENTICATED SHELL ========================
  const navItems: Array<{ id: DashboardTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'لوحة المؤشرات', icon: LayoutDashboard },
    { id: 'students', label: 'إدارة الطلاب', icon: Users },
    { id: 'matrix', label: 'مصفوفة الإتقان', icon: Grid3x3 },
    { id: 'analytics', label: 'التحليل الفردي', icon: BarChart3 },
    { id: 'curriculum', label: 'الحروف والمحتوى', icon: BookOpenCheck },
    { id: 'reports', label: 'التقارير والتصدير', icon: FileText },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white no-print">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-lg sm:text-xl font-extrabold text-teal-900 truncate">
              لوحة المعلمة — {settings.appTitle}
            </h1>
            <p className="text-xs text-slate-500 truncate hidden sm:block">
              {settings.schoolName} · إعداد المعلمتين: {settings.teacherName}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadOverview()}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">تحديث</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              <span>خروج</span>
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-[1440px] flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 px-4 sm:px-6 py-6">
        {/* Sidebar navigation */}
        <aside className="lg:col-span-2 no-print">
          <nav className="flex lg:flex-col gap-1.5 overflow-x-auto pb-1 lg:sticky lg:top-22">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setStatusMessage(null);
                  }}
                  className={`flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-teal-800 text-white'
                      : 'text-slate-700 hover:bg-slate-200/70'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.id === 'overview' && unreadCount > 0 && (
                    <span className="rounded-md bg-amber-400 px-1.5 py-0.5 text-[11px] font-extrabold text-slate-950 tabular-nums">
                      {unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Workspace main panel */}
        <main className="lg:col-span-10 space-y-6 min-w-0">
          {statusMessage && (
            <div
              role="status"
              className={`rounded-xl border px-4 py-3 text-sm font-bold flex items-center justify-between gap-3 no-print ${
                statusMessage.kind === 'ok'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-rose-200 bg-rose-50 text-rose-900'
              }`}
            >
              <span>{statusMessage.text}</span>
              <button
                type="button"
                onClick={() => setStatusMessage(null)}
                aria-label="إخفاء الرسالة"
                className="p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* ==================== 1. OVERVIEW ==================== */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-semibold text-slate-500">إجمالي الطلاب المسجلين</p>
                  <p className="mt-2 font-display text-3xl font-extrabold text-slate-900 tabular-nums">
                    {students.length}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-semibold text-slate-500">المحاولات الموثّقة</p>
                  <p className="mt-2 font-display text-3xl font-extrabold text-slate-900 tabular-nums">
                    {attempts.length}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                    منها {overviewStats.summativeCount} تقويمًا ومراجعة
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-semibold text-slate-500">متوسط الإتقان التقويمي</p>
                  <p className="mt-2 font-display text-3xl font-extrabold text-teal-800 tabular-nums">
                    {overviewStats.avgMastery !== null ? `${overviewStats.avgMastery}%` : '—'}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                    المعيار المعتمد: {settings.masteryThreshold}%
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <p className="text-xs font-semibold text-slate-500">الدروس المعتمدة</p>
                  <p className="mt-2 font-display text-3xl font-extrabold text-slate-900 tabular-nums">
                    {overviewStats.approvedCount} / 20
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('curriculum')}
                    className="mt-1 text-[11px] font-bold text-teal-800 hover:underline cursor-pointer"
                  >
                    مراجعة الحروف واعتمادها
                  </button>
                </div>
              </div>

              {data?.firebaseConnected ? (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-3.5 text-sm font-semibold text-emerald-950 leading-relaxed">
                  المزامنة السحابية مفعّلة عبر Firebase — تُحفَظ سجلات الطلاب ونتائجهم وصفوفهم تلقائيًا وتتزامن بين جميع الأجهزة (الهاتف، اللوحي، الحاسوب، وNetlify).
                </div>
              ) : (
                <div className="rounded-2xl border border-sky-200 bg-sky-50 px-5 py-3.5 text-sm text-sky-950 leading-relaxed">
                  {data?.storageMode === 'browser_local_storage'
                    ? 'يعمل التطبيق حاليًا على استضافة ثابتة (مثل Netlify)؛ تُحفَظ سجلات الطلاب والتعديلات داخل متصفح هذا الجهاز تلقائيًا.'
                    : 'تُحفَظ سجلات الطلاب والتعديلات الصوتية والمنهجية حاليًا في قاعدة ملفات الخادم المدمجة.'}
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                  <h2 className="font-display text-lg font-extrabold text-slate-900">
                    الحروف الأعلى إتقانًا
                  </h2>
                  {overviewStats.topLetters.length === 0 ? (
                    <p className="text-sm text-slate-500 py-4">
                      ستظهر البيانات هنا تلقائيًا فور إكمال الطلاب أول تحدّي إتقان.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {overviewStats.topLetters.map((row) => (
                        <div key={row.letter.id} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3.5 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <span
                              className="w-9 h-9 rounded-lg flex items-center justify-center font-display text-xl font-extrabold text-white"
                              style={{ backgroundColor: row.letter.accentHex }}
                            >
                              {row.letter.isolated}
                            </span>
                            <div>
                              <p className="text-sm font-bold text-slate-900">{row.letter.name}</p>
                              <p className="text-[11px] text-slate-500 tabular-nums">
                                أتقنه {row.masteredBy} من {row.count}
                              </p>
                            </div>
                          </div>
                          <span className="font-display text-lg font-extrabold text-emerald-700 tabular-nums">
                            {row.avg}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                  <h2 className="font-display text-lg font-extrabold text-slate-900">
                    حروف تحتاج إلى تعزيز إضافي
                  </h2>
                  {overviewStats.supportLetters.length === 0 ? (
                    <p className="text-sm text-slate-500 py-4">
                      لا توجد حروف دون معيار الإتقان ({settings.masteryThreshold}%) حاليًا.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {overviewStats.supportLetters.map((row) => (
                        <div key={row.letter.id} className="flex items-center justify-between gap-3 rounded-xl bg-orange-50/60 px-3.5 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <span
                              className="w-9 h-9 rounded-lg flex items-center justify-center font-display text-xl font-extrabold text-white"
                              style={{ backgroundColor: row.letter.accentHex }}
                            >
                              {row.letter.isolated}
                            </span>
                            <div>
                              <p className="text-sm font-bold text-slate-900">{row.letter.name}</p>
                              <p className="text-[11px] text-slate-600 tabular-nums">
                                عدد المتقدمين: {row.count}
                              </p>
                            </div>
                          </div>
                          <span className="font-display text-lg font-extrabold text-orange-700 tabular-nums">
                            {row.avg}%
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>

              {/* Recent teacher notifications */}
              <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Bell className="w-5 h-5 text-teal-800" />
                    <h2 className="font-display text-lg font-extrabold text-slate-900">
                      إشعارات إنجازات الطلاب
                    </h2>
                  </div>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleMarkAllRead()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700 cursor-pointer"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      <span>تحديد الكل كمقروء</span>
                    </button>
                  )}
                </div>

                {notifications.length === 0 ? (
                  <p className="text-sm text-slate-500 py-4 text-center">
                    لا توجد إشعارات بعد. تبدأ القائمة فارغة دون بيانات وهمية وتُحدَّث فور إنهاء أي طالب لنشاط أو تقويم.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {notifications.slice(0, 12).map((n) => (
                      <div
                        key={n.id}
                        className={`py-3 px-2 flex flex-wrap items-center justify-between gap-3 ${
                          n.read ? '' : 'bg-amber-50/50 rounded-xl px-3'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900">
                            {n.studentName}{' '}
                            <span className="text-xs font-normal text-slate-500">({n.section})</span>{' '}
                            — {n.challengeName}
                          </p>
                          <p className="text-xs text-slate-500">{formatArabicDateTime(n.createdAt)}</p>
                        </div>
                        <div className="text-xs font-bold tabular-nums text-slate-700">
                          {n.mode === 'game'
                            ? `${n.starsEarned} / 3 نجوم`
                            : `إتقان ${n.masteryPercent}% · ${n.starsEarned} / 3 نجوم`}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* ==================== 2. STUDENTS ==================== */}
          {activeTab === 'students' && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-xl font-extrabold text-slate-900">إدارة الطلاب والشعب</h2>
                    <p className="text-sm text-slate-600 tabular-nums">
                      إجمالي الملفات المسجلة: {students.length}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAddStudent((v) => !v)}
                    className="inline-flex items-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 px-4 py-2.5 text-sm font-bold text-white cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{showAddStudent ? 'إغلاق النموذج' : 'إضافة طالب'}</span>
                  </button>
                </div>

                {showAddStudent && (
                  <form
                    onSubmit={(e) => void handleCreateStudent(e)}
                    className="rounded-2xl border border-teal-200 bg-teal-50/50 p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
                  >
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-bold text-slate-700 mb-1">اسم الطالب</label>
                      <input
                        type="text"
                        required
                        value={newStudentName}
                        onChange={(e) => setNewStudentName(e.target.value)}
                        placeholder="الاسم"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-bold text-slate-700 mb-1">الرمز السري</label>
                      <input
                        type="text"
                        required
                        value={newStudentCode}
                        onChange={(e) => setNewStudentCode(e.target.value)}
                        placeholder="مثال: 1234"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 mb-1">الشعبة</label>
                      <select
                        value={newStudentSection}
                        onChange={(e) => setNewStudentSection(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm"
                      >
                        {settings.sections.map((sec) => (
                          <option key={sec} value={sec}>{sec}</option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 mb-1">الشخصية</label>
                      <select
                        value={newStudentAvatar}
                        onChange={(e) => setNewStudentAvatar(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm"
                      >
                        {OMANI_AVATARS.map((av) => (
                          <option key={av.id} value={av.id}>{av.name}</option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <button
                        type="submit"
                        className="w-full rounded-xl bg-amber-500 hover:bg-amber-400 py-2 text-sm font-extrabold text-slate-950 cursor-pointer"
                      >
                        حفظ الطالب
                      </button>
                    </div>
                  </form>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
                    <div className="relative flex-1 max-w-xs">
                      <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={studentSearch}
                        onChange={(e) => setStudentSearch(e.target.value)}
                        placeholder="بحث باسم الطالب..."
                        className="w-full rounded-xl border border-slate-300 pr-9 pl-3 py-2 text-sm"
                      />
                    </div>
                    <select
                      aria-label="تصفية حسب الشعبة"
                      value={sectionFilter}
                      onChange={(e) => setSectionFilter(e.target.value)}
                      className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                    >
                      <option value="all">كل الشعب</option>
                      {allSectionChoices.map((sec) => (
                        <option key={sec} value={sec}>{sec}</option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newSectionInput}
                      onChange={(e) => setNewSectionInput(e.target.value)}
                      placeholder="إضافة صف (مثال: أول/سادس)"
                      className="rounded-xl border border-slate-300 px-3 py-2 text-xs w-44"
                    />
                    <button
                      type="button"
                      onClick={() => void handleAddSection()}
                      className="rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 px-3 py-2 text-xs font-bold text-slate-800 cursor-pointer whitespace-nowrap"
                    >
                      إضافة شعبة
                    </button>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
                {filteredStudents.length === 0 ? (
                  <p className="p-10 text-center text-sm text-slate-500">
                    {students.length === 0
                      ? 'لا يوجد طلاب مسجلون بعد. يمكن للطالب إنشاء ملفه مباشرة من «دخول الطالب» أو إضافته يدويًا أعلاه.'
                      : 'لا توجد نتائج مطابقة للبحث.'}
                  </p>
                ) : (
                  <table className="w-full text-right text-sm border-collapse min-w-[780px]">
                    <thead className="bg-slate-50 text-xs font-bold text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="py-3 px-4">الطالب</th>
                        <th className="py-3 px-4">الشعبة</th>
                        <th className="py-3 px-4">الجواهر</th>
                        <th className="py-3 px-4">النجوم</th>
                        <th className="py-3 px-4">المستوى</th>
                        <th className="py-3 px-4">آخر نشاط</th>
                        <th className="py-3 px-4 text-left">إجراءات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredStudents.map((st, idx) => {
                        const isEditing = editingStudentId === st.id;
                        const pendingConfirm = confirmAction?.id === st.id ? confirmAction.type : null;
                        const showGroupHeader =
                          sectionFilter === 'all' &&
                          (idx === 0 || filteredStudents[idx - 1].section !== st.section);
                        const groupCount = showGroupHeader
                          ? filteredStudents.filter((item) => item.section === st.section).length
                          : 0;
                        return (
                          <React.Fragment key={st.id}>
                          {showGroupHeader && (
                            <tr className="bg-teal-50/80 border-t border-teal-200/70">
                              <td colSpan={7} className="py-2 px-4 text-xs font-extrabold text-teal-900">
                                الصف: {st.section} — عدد الطلاب: {groupCount}
                              </td>
                            </tr>
                          )}
                          <tr className="hover:bg-slate-50/70">
                            <td className="py-3 px-4">
                              {isEditing ? (
                                <input
                                  type="text"
                                  value={editName}
                                  onChange={(e) => setEditName(e.target.value)}
                                  className="rounded-lg border border-slate-300 px-2.5 py-1 text-sm w-40"
                                />
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedStudentId(st.id);
                                    setActiveTab('analytics');
                                  }}
                                  className="inline-flex items-center gap-2.5 font-bold text-slate-900 hover:text-teal-800 cursor-pointer"
                                >
                                  <OmaniAvatar avatarId={st.avatarId} size={34} />
                                  <span>{st.name}</span>
                                </button>
                              )}
                            </td>
                            <td className="py-3 px-4">
                              {isEditing ? (
                                <select
                                  value={editSection}
                                  onChange={(e) => setEditSection(e.target.value)}
                                  className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs"
                                >
                                  {allSectionChoices.map((sec) => (
                                    <option key={sec} value={sec}>{sec}</option>
                                  ))}
                                </select>
                              ) : (
                                <span className="text-slate-700">{st.section}</span>
                              )}
                            </td>
                            <td className="py-3 px-4 font-bold tabular-nums text-emerald-700">
                              {st.masteredLettersCount} / 20
                            </td>
                            <td className="py-3 px-4 font-bold tabular-nums text-amber-700">
                              {st.totalStars}
                            </td>
                            <td className="py-3 px-4 text-xs text-slate-600">
                              {isEditing ? (
                                <input
                                  type="text"
                                  value={editNewCode}
                                  onChange={(e) => setEditNewCode(e.target.value)}
                                  placeholder="رمز جديد (اختياري)"
                                  className="rounded-lg border border-slate-300 px-2 py-1 text-xs w-36"
                                />
                              ) : (
                                ADAPTIVE_LEVEL_INFO[st.adaptiveLevel].title
                              )}
                            </td>
                            <td className="py-3 px-4 text-xs text-slate-500">
                              {formatArabicDate(st.lastActiveAt)}
                            </td>
                            <td className="py-3 px-4">
                              <div className="flex items-center justify-end gap-1.5">
                                {isEditing ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => void handleSaveEditStudent(st.id)}
                                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-bold text-white cursor-pointer"
                                    >
                                      <Check className="w-3.5 h-3.5" /> حفظ
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingStudentId(null)}
                                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-bold text-slate-700 cursor-pointer"
                                    >
                                      إلغاء
                                    </button>
                                  </>
                                ) : pendingConfirm ? (
                                  <div className="inline-flex items-center gap-1.5 rounded-lg bg-rose-50 border border-rose-200 px-2 py-1">
                                    <span className="text-[11px] font-bold text-rose-900">
                                      {pendingConfirm === 'delete' ? 'تأكيد الحذف؟' : 'تأكيد التصفير؟'}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteOrReset(st.id, pendingConfirm)}
                                      className="rounded bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white cursor-pointer"
                                    >
                                      نعم
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmAction(null)}
                                      className="rounded bg-white border border-slate-300 px-2 py-0.5 text-[11px] font-bold text-slate-700 cursor-pointer"
                                    >
                                      لا
                                    </button>
                                  </div>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => beginEditStudent(st)}
                                      title="تعديل"
                                      aria-label={`تعديل ${st.name}`}
                                      className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                                    >
                                      <Pencil className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmAction({ id: st.id, type: 'reset' })}
                                      title="تصفير المحاولات"
                                      aria-label={`تصفير محاولات ${st.name}`}
                                      className="p-2 rounded-lg text-amber-700 hover:bg-amber-50 cursor-pointer"
                                    >
                                      <RotateCcw className="w-4 h-4" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmAction({ id: st.id, type: 'delete' })}
                                      title="حذف الطالب"
                                      aria-label={`حذف ${st.name}`}
                                      className="p-2 rounded-lg text-rose-700 hover:bg-rose-50 cursor-pointer"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* ==================== 3. 20-LETTER MASTERY MATRIX ==================== */}
          {activeTab === 'matrix' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl font-extrabold text-slate-900">
                    مصفوفة إتقان الحروف العشرين
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                    مرتبة وفق تسلسل منهج «أُحِبُّ لُغَتِي». تُظهر أفضل نسبة إتقان من المحاولة الأولى قبل التلميح.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <select
                    aria-label="الشعبة"
                    value={matrixSection}
                    onChange={(e) => setMatrixSection(e.target.value)}
                    className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold"
                  >
                    <option value="all">كل الشعب</option>
                    {allSectionChoices.map((sec) => (
                      <option key={sec} value={sec}>{sec}</option>
                    ))}
                  </select>

                  <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5">
                    <label htmlFor="threshold-input" className="text-xs font-bold text-slate-700 whitespace-nowrap">
                      معيار الإتقان (%):
                    </label>
                    <input
                      id="threshold-input"
                      type="number"
                      min={50}
                      max={100}
                      value={thresholdDraft}
                      onChange={(e) => setThresholdDraft(Number(e.target.value))}
                      className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm font-bold text-center tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSaveThreshold()}
                      className="rounded-lg bg-teal-700 hover:bg-teal-800 px-3 py-1 text-xs font-bold text-white cursor-pointer"
                    >
                      تطبيق
                    </button>
                  </div>
                </div>
              </div>

              {/* Dual-coded legend (color + explicit Arabic label) */}
              <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
                <span className="rounded-lg border border-emerald-300 bg-emerald-100 px-2.5 py-1 text-emerald-950">
                  متقن (≥ {settings.masteryThreshold}%)
                </span>
                <span className="rounded-lg border border-amber-300 bg-amber-100 px-2.5 py-1 text-amber-950">
                  تعزيز (٦٠% – {settings.masteryThreshold - 1}%)
                </span>
                <span className="rounded-lg border border-orange-300 bg-orange-100 px-2.5 py-1 text-orange-950">
                  دعم (&lt; ٦٠%)
                </span>
                <span className="rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 text-slate-600">
                  لم يبدأ (—)
                </span>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
                {matrixStudents.length === 0 ? (
                  <p className="p-10 text-center text-sm text-slate-500">لا يوجد طلاب لعرض المصفوفة.</p>
                ) : (
                  <table className="w-full text-center text-xs border-collapse">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className="sticky right-0 z-10 bg-slate-50 py-3 px-4 text-right font-bold text-slate-700 min-w-[160px] border-l border-slate-200">
                          الطالب
                        </th>
                        {LETTERS_LIST.map((l) => (
                          <th key={l.id} className="py-2.5 px-1.5 min-w-[60px]">
                            <div className="font-display text-lg font-extrabold text-slate-900">
                              {l.isolated}
                            </div>
                            <div className="text-[10px] text-slate-500 font-semibold">{l.sourcePageArabic}</div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {matrixStudents.map((st) => (
                        <tr key={st.id}>
                          <td className="sticky right-0 z-10 bg-white py-2.5 px-4 text-right font-bold text-slate-900 border-l border-slate-200">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedStudentId(st.id);
                                setActiveTab('analytics');
                              }}
                              className="hover:text-teal-800 hover:underline cursor-pointer text-right"
                            >
                              {st.name}
                            </button>
                            <p className="text-[10px] font-normal text-slate-500">{st.section}</p>
                          </td>
                          {LETTERS_LIST.map((l) => {
                            const score = st.letterProgress[l.id]?.bestAssessmentMastery;
                            const tier = getMasteryTier(score, settings.masteryThreshold);
                            return (
                              <td key={l.id} className="p-1">
                                <div className={`rounded-lg border py-1.5 px-1 ${tier.cellClass}`}>
                                  <div className="font-extrabold tabular-nums">
                                    {score !== null && score !== undefined ? `${score}%` : '—'}
                                  </div>
                                  <div className="text-[10px] font-semibold">{tier.short}</div>
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* ==================== 4. INDIVIDUAL ANALYTICS ==================== */}
          {activeTab === 'analytics' && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
                <h2 className="font-display text-xl font-extrabold text-slate-900">
                  الملف التحليلي الفردي للطالب
                </h2>
                <select
                  aria-label="اختيار الطالب"
                  value={selectedStudentId}
                  onChange={(e) => setSelectedStudentId(e.target.value)}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold min-w-[220px]"
                >
                  {students.length === 0 && <option value="">لا يوجد طلاب</option>}
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.section})
                    </option>
                  ))}
                </select>
              </div>

              {!selectedStudent ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
                  اختاري طالبًا لعرض نقاط القوة ومهارات الدعم وسجل المحاولات الموثّق.
                </div>
              ) : (
                <>
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                      <OmaniAvatar avatarId={selectedStudent.avatarId} size={64} />
                      <div>
                        <h3 className="font-display text-2xl font-extrabold text-slate-900">
                          {selectedStudent.name}
                        </h3>
                        <p className="text-xs text-slate-600">
                          {selectedStudent.grade} · {selectedStudent.section} ·{' '}
                          {ADAPTIVE_LEVEL_INFO[selectedStudent.adaptiveLevel].title}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-6 text-center">
                      <div>
                        <p className="text-xs text-slate-500">حروف متقنة</p>
                        <p className="font-display text-2xl font-extrabold text-emerald-700 tabular-nums">
                          {selectedStudent.masteredLettersCount} / 20
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">نجوم تحفيزية</p>
                        <p className="font-display text-2xl font-extrabold text-amber-600 tabular-nums">
                          {selectedStudent.totalStars}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-500">إنجاز عام</p>
                        <p className="font-display text-2xl font-extrabold text-teal-800 tabular-nums">
                          {selectedStudent.overallProgressPercent}%
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                    <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 space-y-3.5">
                      <h3 className="font-display text-base font-extrabold text-slate-900">
                        تحليل المهارات الخمس الأساسية
                      </h3>
                      {SKILL_KEYS.map((sk) => {
                        const score = selectedStudent.skillScores[sk];
                        const bar =
                          score === null
                            ? 'bg-slate-200'
                            : score >= settings.masteryThreshold
                              ? 'bg-emerald-500'
                              : score >= 60
                                ? 'bg-amber-400'
                                : 'bg-orange-500';
                        return (
                          <div key={sk} className="space-y-1">
                            <div className="flex items-center justify-between text-xs font-bold">
                              <span className="text-slate-800">{SKILL_LABELS[sk].title}</span>
                              <span className="tabular-nums text-slate-700">
                                {score === null ? 'غير مقاس بعد' : `${score}%`}
                              </span>
                            </div>
                            <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                              <div className={`h-full rounded-full ${bar}`} style={{ width: `${score ?? 0}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </section>

                    <section className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
                      <div>
                        <h3 className="font-display text-sm font-extrabold text-emerald-800">
                          نقاط القوة
                        </h3>
                        {selectedStudent.strongSkills.length === 0 ? (
                          <p className="text-xs text-slate-500 mt-1">لم تُحدّد بعد.</p>
                        ) : (
                          <ul className="mt-1.5 space-y-1 text-xs font-semibold text-slate-700 list-disc list-inside">
                            {selectedStudent.strongSkills.map((sk) => (
                              <li key={sk}>{SKILL_LABELS[sk].title}</li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div className="border-t border-slate-100 pt-3">
                        <h3 className="font-display text-sm font-extrabold text-orange-800">
                          مهارات تحتاج إلى دعم وتدريبات مقترحة
                        </h3>
                        {selectedStudent.weakSkills.length === 0 ? (
                          <p className="text-xs text-slate-500 mt-1">لا توجد مهارات دون المعيار حاليًا.</p>
                        ) : (
                          <ul className="mt-1.5 space-y-2 text-xs text-slate-700">
                            {selectedStudent.weakSkills.map((sk) => {
                              const recGames = SKILL_LABELS[sk].recommendedGames
                                .map((gid) => ALL_GAMES.find((g) => g.id === gid)?.title)
                                .filter(Boolean)
                                .slice(0, 2)
                                .join('، ');
                              return (
                                <li key={sk} className="rounded-lg bg-orange-50 p-2.5">
                                  <p className="font-bold text-orange-950">{SKILL_LABELS[sk].title}</p>
                                  <p className="text-[11px] text-slate-600 mt-0.5">
                                    مقترح: {recGames}
                                  </p>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    </section>
                  </div>

                  {/* Verified chronological attempts log */}
                  <section className="rounded-2xl border border-slate-200 bg-white overflow-x-auto">
                    <div className="p-4 border-b border-slate-100">
                      <h3 className="font-display text-base font-extrabold text-slate-900">
                        سجل المحاولات الموثّقة ({selectedStudentAttempts.length})
                      </h3>
                    </div>
                    {selectedStudentAttempts.length === 0 ? (
                      <p className="p-6 text-center text-sm text-slate-500">لا توجد محاولات مسجلة لهذا الطالب بعد.</p>
                    ) : (
                      <table className="w-full text-right text-xs border-collapse min-w-[680px]">
                        <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                          <tr>
                            <th className="py-2.5 px-4">التاريخ</th>
                            <th className="py-2.5 px-4">المحطة</th>
                            <th className="py-2.5 px-4">التحدي</th>
                            <th className="py-2.5 px-4">النوع</th>
                            <th className="py-2.5 px-4">من أول محاولة</th>
                            <th className="py-2.5 px-4">تلميحات</th>
                            <th className="py-2.5 px-4">الإتقان</th>
                            <th className="py-2.5 px-4">النجوم</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedStudentAttempts.map((a) => (
                            <tr key={a.attemptId}>
                              <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap">
                                {formatArabicDateTime(a.completedAt)}
                              </td>
                              <td className="py-2.5 px-4 font-bold">{formatAdventureName(a.adventureId)}</td>
                              <td className="py-2.5 px-4">{a.challengeName}</td>
                              <td className="py-2.5 px-4">
                                {a.mode === 'assessment' ? 'تقويم' : a.mode === 'review' ? 'مراجعة' : 'تدريب'}
                              </td>
                              <td className="py-2.5 px-4 tabular-nums">
                                {a.firstTryNoHintCorrect} / {a.totalQuestions}
                              </td>
                              <td className="py-2.5 px-4 tabular-nums">{a.hintsUsed}</td>
                              <td className="py-2.5 px-4 font-bold tabular-nums text-teal-800">
                                {a.mode === 'game' ? '—' : `${a.masteryPercent}%`}
                              </td>
                              <td className="py-2.5 px-4 font-bold tabular-nums text-amber-700">
                                {a.starsEarned} / 3
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </section>
                </>
              )}
            </div>
          )}

          {/* ==================== 5. CURRICULUM & AUDIO ==================== */}
          {activeTab === 'curriculum' && (
            <TeacherContentEditor
              overrides={overrides}
              onOverrideUpdated={handleOverrideUpdated}
            />
          )}

          {/* ==================== 6. REPORTS & EXPORTS ==================== */}
          {activeTab === 'reports' && (
            <div className="space-y-5">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 no-print">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-xl font-extrabold text-slate-900">
                      التقارير الرسمية والتصدير
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600">
                      تصفية حسب الشعبة والتاريخ، مقارنة التقدم الذاتي، تصدير Excel (UTF-8)، أو الطباعة كملف PDF.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleExportSummaryCsv}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 px-3.5 py-2 text-xs font-bold text-emerald-900 cursor-pointer whitespace-nowrap"
                    >
                      <FileSpreadsheet className="w-4 h-4" />
                      <span>تصدير الملخص CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportAttemptsCsv}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-800 cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-4 h-4" />
                      <span>سجل المحاولات CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-teal-800 hover:bg-teal-700 px-4 py-2 text-xs font-bold text-white cursor-pointer whitespace-nowrap"
                    >
                      <Printer className="w-4 h-4" />
                      <span>طباعة / حفظ PDF</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">نوع التقرير</label>
                    <select
                      value={reportMode}
                      onChange={(e) => setReportMode(e.target.value as 'section' | 'individual')}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                    >
                      <option value="section">تقرير جماعي (شعبة / صف)</option>
                      <option value="individual">تقرير طالب فردي</option>
                    </select>
                  </div>

                  {reportMode === 'section' ? (
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">الشعبة</label>
                      <select
                        value={reportSection}
                        onChange={(e) => setReportSection(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                      >
                        <option value="all">جميع الشعب</option>
                        {allSectionChoices.map((sec) => (
                          <option key={sec} value={sec}>{sec}</option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-bold text-slate-600 mb-1">الطالب</label>
                      <select
                        value={reportStudentId}
                        onChange={(e) => setReportStudentId(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold"
                      >
                        {students.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.section})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">من تاريخ</label>
                    <input
                      type="date"
                      value={fromDate}
                      onChange={(e) => setFromDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">إلى تاريخ</label>
                    <input
                      type="date"
                      value={toDate}
                      onChange={(e) => setToDate(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              </div>

              {/* Printable official report document */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-teal-800/20 pb-4">
                  <div>
                    <p className="text-xs font-bold text-teal-800">{settings.schoolName}</p>
                    <h3 className="mt-1 font-display text-2xl font-extrabold text-slate-900">
                      {reportMode === 'individual' && reportData.targetStudents[0]
                        ? `تقرير الإنجاز الفردي — ${reportData.targetStudents[0].name}`
                        : `تقرير إتقان الحروف — ${reportSection === 'all' ? 'جميع الشعب' : reportSection}`}
                    </h3>
                    <p className="text-xs text-slate-600 mt-1">
                      المادة: اللغة العربية («أُحِبُّ لُغَتِي» – {settings.gradeLabel}) · إعداد المعلمتين: {settings.teacherName}
                    </p>
                  </div>
                  <div className="text-left text-xs text-slate-500">
                    <p>تاريخ الإصدار: {formatArabicDate(new Date().toISOString())}</p>
                    <p>معيار الإتقان: {settings.masteryThreshold}%</p>
                  </div>
                </div>

                {/* Self-progress comparison over time */}
                <div className="space-y-3 overflow-x-auto">
                  <h4 className="font-display text-base font-extrabold text-slate-900">
                    ملخص الإنجاز ومقارنة التقدّم الذاتي
                  </h4>
                  {reportData.growthRows.length === 0 ? (
                    <p className="text-sm text-slate-500 py-4 text-center">
                      لا توجد سجلات طلاب ضمن نطاق التقرير المحدد.
                    </p>
                  ) : (
                    <div className="space-y-5">
                      {reportData.groupedGrowthRows.map((group) => (
                        <div key={group.section} className="space-y-2">
                          {reportMode === 'section' && reportSection === 'all' && (
                            <div className="flex items-center justify-between rounded-lg bg-teal-50 border border-teal-200/80 px-3 py-2 text-xs font-extrabold text-teal-950">
                              <span>الصف: {group.section}</span>
                              <span>عدد الطلاب: {group.rows.length}</span>
                            </div>
                          )}
                          <table className="w-full text-right text-xs border-collapse min-w-[640px]">
                            <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                              <tr>
                                <th className="py-2.5 px-3">الطالب</th>
                                <th className="py-2.5 px-3">الصف</th>
                                <th className="py-2.5 px-3">حروف متقنة</th>
                                <th className="py-2.5 px-3">النجوم</th>
                                <th className="py-2.5 px-3">أول تقويم</th>
                                <th className="py-2.5 px-3">أحدث تقويم</th>
                                <th className="py-2.5 px-3">التطوّر الذاتي</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {group.rows.map((row) => (
                                <tr key={row.student.id}>
                                  <td className="py-2.5 px-3 font-bold text-slate-900">{row.student.name}</td>
                                  <td className="py-2.5 px-3">{row.student.section}</td>
                                  <td className="py-2.5 px-3 font-bold tabular-nums">
                                    {row.student.masteredLettersCount} / 20
                                  </td>
                                  <td className="py-2.5 px-3 tabular-nums">{row.student.totalStars}</td>
                                  <td className="py-2.5 px-3 tabular-nums">
                                    {row.earliest ? `${row.earliest.masteryPercent}%` : '—'}
                                  </td>
                                  <td className="py-2.5 px-3 tabular-nums">
                                    {row.latest ? `${row.latest.masteryPercent}%` : '—'}
                                  </td>
                                  <td className="py-2.5 px-3 font-bold tabular-nums">
                                    {row.delta === null ? (
                                      <span className="text-slate-400">يلزم تقويمان</span>
                                    ) : row.delta > 0 ? (
                                      <span className="text-emerald-700">تحسن (+{row.delta}%)</span>
                                    ) : row.delta === 0 ? (
                                      <span className="text-slate-600">ثبات (0%)</span>
                                    ) : (
                                      <span className="text-orange-700">يحتاج دعمًا ({row.delta}%)</span>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                  <span>عدد المحاولات في الفترة: {reportData.filteredAttempts.length}</span>
                  <span>إشراف المعلمتين: {settings.teacherName}</span>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
