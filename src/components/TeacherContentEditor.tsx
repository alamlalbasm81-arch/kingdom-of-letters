import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock3,
  FileAudio2,
  Lock,
  Mic,
  Plus,
  RotateCcw,
  Save,
  Square,
  Trash2,
  Unlock,
  Upload,
  Volume2,
} from 'lucide-react';
import { applyLetterOverride, LETTERS_LIST, LETTERS_MAP } from '../data/letters/index';
import { buildLetterAssessment } from '../data/questionBuilder';
import { SKILL_LABELS, UNITS } from '../data/units';
import {
  teacherDeleteAudio,
  teacherUpdateLetter,
  teacherUploadAudio,
} from '../services/api';
import type {
  LetterId,
  LetterOverride,
  LetterWordItem,
  QuizQuestion,
  ReadingSentence,
  SkillKey,
} from '../types';
import { toArabicDigits } from '../utils/arabic';
import { audioEngine } from '../utils/audio';

interface TeacherContentEditorProps {
  overrides: Partial<Record<LetterId, LetterOverride>>;
  onOverrideUpdated: (letterId: LetterId, override: LetterOverride) => void;
}

const ICON_OPTIONS = [
  'house', 'door', 'orange', 'girl', 'child', 'rope', 'desk', 'book',
  'milk', 'toy', 'lemon', 'pencil', 'camel', 'moon', 'water', 'banana',
  'key', 'sun', 'flag', 'heart', 'desert', 'pomegranate', 'feather', 'flower',
  'notebook', 'bear', 'rooster', 'school', 'hand', 'fish', 'clock', 'turtle',
  'mosque', 'bell', 'ball', 'cup', 'library', 'window', 'palm', 'lamp',
  'star', 'toothbrush', 'butterfly', 'elephant', 'towel', 'sparkles', 'sheep',
  'dates', 'berry', 'sink', 'whale', 'wave', 'salt', 'apple', 'boat', 'cat',
];

const SKILL_KEYS: SkillKey[] = [
  'visual_recognition',
  'letter_forms',
  'sound_discrimination',
  'syllable_synthesis',
  'word_reading',
];

const MAX_AUDIO_BYTES = 1_800_000;

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('تعذرت قراءة الملف الصوتي.'));
    reader.readAsDataURL(blob);
  });
}

export const TeacherContentEditor: React.FC<TeacherContentEditorProps> = ({
  overrides,
  onOverrideUpdated,
}) => {
  const [filterStatus, setFilterStatus] = useState<'all' | 'needs_review' | 'approved'>('all');
  const [selectedId, setSelectedId] = useState<LetterId>('ba');
  const [editorTab, setEditorTab] = useState<'words' | 'sentences' | 'quiz' | 'audio'>('words');

  const baseLetter = LETTERS_MAP[selectedId];
  const currentOverride = overrides[selectedId];
  const mergedLetter = useMemo(
    () => applyLetterOverride(baseLetter, currentOverride),
    [baseLetter, currentOverride],
  );
  const audioMap = useMemo(() => currentOverride?.audioMap ?? {}, [currentOverride]);
  const isUnlocked = currentOverride?.unlocked !== false;

  // Draft form state synchronized on selected letter change
  const [sourceDoc, setSourceDoc] = useState(mergedLetter.sourceDoc);
  const [sourcePage, setSourcePage] = useState(mergedLetter.sourcePage);
  const [reviewNote, setReviewNote] = useState(mergedLetter.reviewNote);
  const [words, setWords] = useState<LetterWordItem[]>(mergedLetter.words);
  const [sentences, setSentences] = useState<ReadingSentence[]>(mergedLetter.sentences);
  const [customQuestions, setCustomQuestions] = useState<QuizQuestion[]>(
    mergedLetter.customQuestions ?? [],
  );
  const [saving, setSaving] = useState(false);
  const [bulkUnitId, setBulkUnitId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Audio recording state
  const [recordingKey, setRecordingKey] = useState<string | null>(null);
  const [busyAudioKey, setBusyAudioKey] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    setSourceDoc(mergedLetter.sourceDoc);
    setSourcePage(mergedLetter.sourcePage);
    setReviewNote(mergedLetter.reviewNote);
    setWords(mergedLetter.words.map((w) => ({ ...w, syllables: [...w.syllables], distractorLetters: [...w.distractorLetters] })));
    setSentences(mergedLetter.sentences.map((s) => ({ ...s, words: [...s.words], focusWords: [...s.focusWords] })));
    setCustomQuestions((mergedLetter.customQuestions ?? []).map((q) => ({ ...q, options: [...q.options] })));
  }, [selectedId, mergedLetter]);

  useEffect(() => {
    return () => {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const counts = useMemo(() => {
    let approved = 0;
    let unlocked = 0;
    LETTERS_LIST.forEach((l) => {
      const ov = overrides[l.id];
      const status = ov?.reviewStatus ?? l.reviewStatus;
      if (status === 'approved') approved += 1;
      if (ov?.unlocked !== false) unlocked += 1;
    });
    return { approved, pending: LETTERS_LIST.length - approved, unlocked };
  }, [overrides]);

  const visibleLetters = useMemo(() => {
    return LETTERS_LIST.filter((l) => {
      const status = overrides[l.id]?.reviewStatus ?? l.reviewStatus;
      if (filterStatus === 'approved') return status === 'approved';
      if (filterStatus === 'needs_review') return status !== 'approved';
      return true;
    });
  }, [filterStatus, overrides]);

  const handleToggleLetterLock = async (lid: LetterId) => {
    const nextUnlocked = overrides[lid]?.unlocked === false;
    setBanner(null);
    try {
      const res = await teacherUpdateLetter(lid, { unlocked: nextUnlocked });
      onOverrideUpdated(lid, res.override);
      setBanner({
        kind: 'ok',
        text: nextUnlocked
          ? `تم فتح جزيرة حرف ${LETTERS_MAP[lid].name} للطلاب.`
          : `تم إغلاق جزيرة حرف ${LETTERS_MAP[lid].name} مؤقتًا.`,
      });
    } catch (err) {
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : 'تعذر تحديث الحالة.' });
    }
  };

  const handleToggleUnitLock = async (unitId: string, unlock: boolean) => {
    const unit = UNITS.find((u) => u.id === unitId);
    if (!unit || bulkUnitId) return;
    setBulkUnitId(unitId);
    setBanner(null);
    try {
      for (const lid of unit.letterIds) {
        const res = await teacherUpdateLetter(lid, { unlocked: unlock });
        onOverrideUpdated(lid, res.override);
      }
      setBanner({
        kind: 'ok',
        text: unlock ? `تم فتح جميع حروف ${unit.title}.` : `تم إغلاق جميع حروف ${unit.title}.`,
      });
    } catch (err) {
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : 'تعذر تحديث المحور.' });
    } finally {
      setBulkUnitId(null);
    }
  };

  const handleSaveLesson = async (nextStatus?: 'approved' | 'needs_teacher_review') => {
    if (saving) return;
    setBanner(null);
    const cleanedWords = words
      .map((w) => ({
        ...w,
        word: w.word.trim(),
        syllables: w.syllables.map((s) => s.trim()).filter(Boolean),
        missingPrompt: w.missingPrompt.trim() || `___`,
        missingAnswer: w.missingAnswer.trim() || baseLetter.isolated,
      }))
      .filter((w) => w.word.length > 0);

    if (cleanedWords.length < 2) {
      setBanner({ kind: 'err', text: 'يرجى إبقاء كلمتين صالحتين على الأقل داخل الدرس.' });
      return;
    }

    const cleanedSentences = sentences
      .map((s) => {
        const text = s.text.trim();
        const splitWords = text.split(/\s+/).filter(Boolean);
        return {
          ...s,
          text,
          words: splitWords,
          focusWords: s.focusWords.map((fw) => fw.trim()).filter(Boolean),
        };
      })
      .filter((s) => s.text.length > 0);

    const cleanedQuestions = customQuestions.filter(
      (q) => q.prompt.trim().length > 0 && q.correctAnswer.trim().length > 0 && q.options.filter((o) => o.trim()).length >= 2,
    );

    if (customQuestions.length > 0 && cleanedQuestions.length < 4) {
      setBanner({
        kind: 'err',
        text: 'عند تخصيص أسئلة التقويم، يرجى توفير ٤ أسئلة مكتملة على الأقل أو إعادة التعيين للأسئلة التلقائية.',
      });
      return;
    }

    setSaving(true);
    try {
      const res = await teacherUpdateLetter(selectedId, {
        sourceDoc: sourceDoc.trim() || baseLetter.sourceDoc,
        sourcePage: Math.max(1, Number(sourcePage) || baseLetter.sourcePage),
        reviewNote: reviewNote.trim(),
        reviewStatus: nextStatus ?? mergedLetter.reviewStatus,
        words: cleanedWords,
        sentences: cleanedSentences,
        customQuestions: cleanedQuestions.length >= 4 ? cleanedQuestions : [],
      });
      onOverrideUpdated(selectedId, res.override);
      setBanner({
        kind: 'ok',
        text:
          nextStatus === 'approved'
            ? `تم حفظ واعتماد درس حرف ${baseLetter.name} بنجاح.`
            : `تم حفظ تعديلات درس حرف ${baseLetter.name} بنجاح.`,
      });
    } catch (err) {
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : 'تعذر حفظ التعديلات.' });
    } finally {
      setSaving(false);
    }
  };

  const handleUploadAudioFile = async (audioKey: string, file: File | null) => {
    if (!file) return;
    if (file.size > MAX_AUDIO_BYTES) {
      setBanner({ kind: 'err', text: 'حجم الملف الصوتي يتجاوز ١٫٨ ميجابايت.' });
      return;
    }
    setBusyAudioKey(audioKey);
    setBanner(null);
    try {
      const dataUrl = await readBlobAsDataUrl(file);
      const res = await teacherUploadAudio(selectedId, audioKey, dataUrl);
      onOverrideUpdated(selectedId, {
        ...(currentOverride ?? {
          letterId: selectedId,
          unlocked: true,
          reviewStatus: baseLetter.reviewStatus,
          audioMap: {},
          updatedAt: new Date().toISOString(),
        }),
        audioMap: res.audioMap,
        updatedAt: new Date().toISOString(),
      });
      setBanner({ kind: 'ok', text: 'تم رفع وحفظ التسجيل الصوتي للمعلمة بنجاح.' });
    } catch (err) {
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : 'تعذر رفع التسجيل الصوتي.' });
    } finally {
      setBusyAudioKey(null);
    }
  };

  const stopActiveRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const startRecording = async (audioKey: string) => {
    if (recordingKey) {
      stopActiveRecording();
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setBanner({ kind: 'err', text: 'المتصفح الحالي لا يدعم التسجيل الصوتي المباشر؛ يمكنك رفع ملف صوتي بدلًا من ذلك.' });
      return;
    }
    setBanner(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/ogg')
          ? 'audio/ogg'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        setRecordingKey(null);
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 200) return;
        if (blob.size > MAX_AUDIO_BYTES) {
          setBanner({ kind: 'err', text: 'التسجيل طويل جدًا؛ يرجى تسجيل مقطع أقصر.' });
          return;
        }
        setBusyAudioKey(audioKey);
        try {
          const dataUrl = await readBlobAsDataUrl(blob);
          const res = await teacherUploadAudio(selectedId, audioKey, dataUrl);
          onOverrideUpdated(selectedId, {
            ...(currentOverride ?? {
              letterId: selectedId,
              unlocked: true,
              reviewStatus: baseLetter.reviewStatus,
              audioMap: {},
              updatedAt: new Date().toISOString(),
            }),
            audioMap: res.audioMap,
            updatedAt: new Date().toISOString(),
          });
          setBanner({ kind: 'ok', text: 'تم حفظ التسجيل الصوتي المباشر بنجاح.' });
        } catch (err) {
          setBanner({ kind: 'err', text: err instanceof Error ? err.message : 'تعذر حفظ التسجيل.' });
        } finally {
          setBusyAudioKey(null);
        }
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecordingKey(audioKey);
    } catch {
      setBanner({ kind: 'err', text: 'تعذر الوصول إلى الميكروفون. تأكدي من منح الإذن في المتصفح.' });
    }
  };

  const handleDeleteAudio = async (audioKey: string) => {
    setBusyAudioKey(audioKey);
    setBanner(null);
    try {
      const res = await teacherDeleteAudio(selectedId, audioKey);
      if (currentOverride) {
        onOverrideUpdated(selectedId, {
          ...currentOverride,
          audioMap: res.audioMap,
          updatedAt: new Date().toISOString(),
        });
      }
      setBanner({ kind: 'ok', text: 'تم حذف التسجيل والعودة إلى النطق الآلي.' });
    } catch (err) {
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : 'تعذر حذف التسجيل.' });
    } finally {
      setBusyAudioKey(null);
    }
  };

  const audioSlots = useMemo(() => {
    const list: Array<{ key: string; label: string; previewText: string }> = [
      { key: 'letter', label: `اسم الحرف (${baseLetter.name})`, previewText: `حَرْفُ ${baseLetter.name}` },
      { key: 'sound_base', label: `الصوت الأساسي (${baseLetter.soundLabel})`, previewText: baseLetter.soundSpeakText },
      ...baseLetter.sounds.map((s) => ({
        key: `sound_${s.key}`,
        label: `صوت: ${s.display} (${s.label})`,
        previewText: s.speakText,
      })),
      ...words.map((w) => ({
        key: `word_${w.id}`,
        label: `كلمة: ${w.word}`,
        previewText: w.word,
      })),
      ...sentences.map((s, idx) => ({
        key: `sentence_${s.id}`,
        label: `جملة ${toArabicDigits(idx + 1)}: ${s.text}`,
        previewText: s.text,
      })),
    ];
    return list;
  }, [baseLetter, words, sentences]);

  const addWordRow = () => {
    const newId = `${selectedId}_w_${Date.now().toString(36)}`;
    setWords((prev) => [
      ...prev,
      {
        id: newId,
        word: '',
        syllables: [''],
        formKey: baseLetter.forms[0]?.key ?? 'isolated',
        soundKey: baseLetter.sounds[0]?.key ?? 'fatha',
        icon: 'book',
        missingPrompt: '___',
        missingAnswer: baseLetter.isolated,
        distractorLetters: baseLetter.distractorPool.slice(0, 3),
        needsReview: false,
      },
    ]);
  };

  const addSentenceRow = () => {
    setSentences((prev) => [
      ...prev,
      {
        id: `${selectedId}_s_${Date.now().toString(36)}`,
        text: '',
        words: [],
        focusWords: [],
        icon: 'book',
      },
    ]);
  };

  const seedEditableQuiz = () => {
    setCustomQuestions(buildLetterAssessment(mergedLetter).map((q) => ({ ...q, options: [...q.options] })));
  };

  return (
    <div className="space-y-6">
      {/* Queue summary + per-unit bulk lock/unlock */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-extrabold text-slate-900">
              إدارة الحروف والمحتوى وقائمة المراجعة
            </h2>
            <p className="text-sm text-slate-600 mt-0.5 tabular-nums">
              معتمدة: <strong>{counts.approved}</strong> / 20 · بانتظار المراجعة: <strong>{counts.pending}</strong> · متاحة في المسار المتسلسل: <strong>{counts.unlocked}</strong> / 20
            </p>
            <p className="text-xs text-teal-800 font-semibold mt-1">
              التقدّم المتسلسل مُفعَّل تلقائيًا: تبدأ جميع الطالبات والطلاب بحرف الباء فقط، وتُفتح كل محطة تالية فور إتقان الحرف الذي يسبقها.
            </p>
          </div>
          <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
            {(
              [
                { id: 'all' as const, label: 'الكل (٢٠)' },
                { id: 'needs_review' as const, label: `للمراجعة (${counts.pending})` },
                { id: 'approved' as const, label: `معتمدة (${counts.approved})` },
              ]
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterStatus(f.id)}
                className={`rounded-lg px-3 py-1.5 cursor-pointer whitespace-nowrap ${
                  filterStatus === f.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
          {UNITS.map((u) => {
            const busy = bulkUnitId === u.id;
            return (
              <div key={u.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                <p className="text-xs font-extrabold text-slate-800 truncate">{u.title}</p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleToggleUnitLock(u.id, true)}
                    className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-white border border-emerald-200 hover:bg-emerald-50 px-2 py-1.5 text-xs font-bold text-emerald-800 cursor-pointer disabled:opacity-50"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    <span>فتح الكل</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleToggleUnitLock(u.id, false)}
                    className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 px-2 py-1.5 text-xs font-bold text-slate-700 cursor-pointer disabled:opacity-50"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>إغلاق</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {banner && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm font-bold ${
            banner.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* Letter selector + active editor split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <aside className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-3 space-y-1.5 max-h-[680px] overflow-y-auto">
          {visibleLetters.length === 0 ? (
            <p className="p-4 text-center text-sm text-slate-500">لا توجد دروس مطابقة لهذا المرشّح.</p>
          ) : (
            visibleLetters.map((l) => {
              const ov = overrides[l.id];
              const approved = (ov?.reviewStatus ?? l.reviewStatus) === 'approved';
              const unlocked = ov?.unlocked !== false;
              const active = selectedId === l.id;
              return (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(l.id);
                    setBanner(null);
                  }}
                  className={`w-full rounded-xl border p-3 flex items-center justify-between gap-3 text-right transition-colors cursor-pointer ${
                    active
                      ? 'border-teal-600 bg-teal-50/70'
                      : 'border-slate-100 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-10 h-10 rounded-xl flex items-center justify-center font-display text-xl font-extrabold text-white shrink-0"
                      style={{ backgroundColor: l.accentHex }}
                    >
                      {l.isolated}
                    </span>
                    <div className="min-w-0">
                      <p className="font-display text-sm font-extrabold text-slate-900 truncate">
                        {toArabicDigits(l.order)}. {l.name}
                      </p>
                      <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
                        {approved ? (
                          <span className="inline-flex items-center gap-0.5 text-emerald-700">
                            <CheckCircle2 className="w-3 h-3" /> معتمد
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-0.5 text-amber-700">
                            <Clock3 className="w-3 h-3" /> للمراجعة
                          </span>
                        )}
                        <span>·</span>
                        <span>{unlocked ? 'مفتوح' : 'مغلق'}</span>
                      </p>
                    </div>
                  </div>
                  {!unlocked && <Lock className="w-4 h-4 text-slate-400 shrink-0" />}
                </button>
              );
            })
          )}
        </aside>

        <section className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
          {/* Header actions for selected letter */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <span
                className="w-12 h-12 rounded-2xl flex items-center justify-center font-display text-3xl font-extrabold text-white"
                style={{ backgroundColor: baseLetter.accentHex }}
              >
                {baseLetter.isolated}
              </span>
              <div>
                <h3 className="font-display text-xl font-extrabold text-slate-900">
                  درس حرف {baseLetter.name}
                </h3>
                <p className="text-xs font-semibold text-slate-500">
                  الحالة:{' '}
                  {mergedLetter.reviewStatus === 'approved' ? (
                    <span className="text-emerald-700">معتمد من المعلمة</span>
                  ) : (
                    <span className="text-amber-700">مقترح مبدئي بانتظار المراجعة والاعتماد</span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleToggleLetterLock(selectedId)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold cursor-pointer whitespace-nowrap ${
                  isUnlocked
                    ? 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    : 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                }`}
              >
                {isUnlocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                <span>{isUnlocked ? 'إغلاق الحرف' : 'فتح الحرف'}</span>
              </button>

              {mergedLetter.reviewStatus !== 'approved' ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveLesson('approved')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs font-bold text-white cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>اعتماد الدرس وحفظه</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveLesson('needs_teacher_review')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 px-3.5 py-2 text-xs font-bold text-amber-900 cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <Clock3 className="w-4 h-4" />
                  <span>إعادة للمراجعة</span>
                </button>
              )}

              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveLesson()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 px-4 py-2 text-xs font-bold text-white cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'جاري الحفظ...' : 'حفظ التغييرات'}</span>
              </button>
            </div>
          </div>

          {/* Reference metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-6">
              <label className="block text-xs font-bold text-slate-700 mb-1">اسم الملف / الكتاب المرجعي</label>
              <input
                type="text"
                value={sourceDoc}
                onChange={(e) => setSourceDoc(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1">رقم الصفحة</label>
              <input
                type="number"
                min={1}
                max={400}
                value={sourcePage}
                onChange={(e) => setSourcePage(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 tabular-nums"
              />
            </div>
            <div className="sm:col-span-4">
              <label className="block text-xs font-bold text-slate-700 mb-1">ملاحظة المراجعة</label>
              <input
                type="text"
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
              />
            </div>
          </div>

          {/* Sub-tabs */}
          <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2 text-xs sm:text-sm font-bold">
            {(
              [
                { id: 'words' as const, label: `الكلمات (${words.length})` },
                { id: 'sentences' as const, label: `الجمل (${sentences.length})` },
                { id: 'quiz' as const, label: 'أسئلة التقويم' },
                { id: 'audio' as const, label: 'التسجيلات الصوتية' },
              ]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setEditorTab(t.id)}
                className={`rounded-lg px-3.5 py-2 cursor-pointer whitespace-nowrap ${
                  editorTab === t.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Words editor */}
          {editorTab === 'words' && (
            <div className="space-y-3">
              {words.map((item, idx) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">الكلمة بالتشكيل</label>
                      <input
                        type="text"
                        value={item.word}
                        onChange={(e) => {
                          const v = e.target.value;
                          setWords((prev) => prev.map((w, i) => (i === idx ? { ...w, word: v } : w)));
                        }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base font-bold arabic-reading"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">المقاطع (مفصولة بـ /)</label>
                      <input
                        type="text"
                        value={item.syllables.join(' / ')}
                        onChange={(e) => {
                          const parts = e.target.value.split('/').map((s) => s.trim());
                          setWords((prev) => prev.map((w, i) => (i === idx ? { ...w, syllables: parts } : w)));
                        }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm arabic-reading"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">صيغة الفراغ</label>
                      <input
                        type="text"
                        value={item.missingPrompt}
                        onChange={(e) => {
                          const v = e.target.value;
                          setWords((prev) => prev.map((w, i) => (i === idx ? { ...w, missingPrompt: v } : w)));
                        }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm arabic-reading"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">الحرف الناقص</label>
                      <input
                        type="text"
                        value={item.missingAnswer}
                        onChange={(e) => {
                          const v = e.target.value;
                          setWords((prev) => prev.map((w, i) => (i === idx ? { ...w, missingAnswer: v } : w)));
                        }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm arabic-reading"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label="شكل الحرف"
                        value={item.formKey}
                        onChange={(e) => {
                          const v = e.target.value;
                          setWords((prev) => prev.map((w, i) => (i === idx ? { ...w, formKey: v } : w)));
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                      >
                        {baseLetter.forms.map((f) => (
                          <option key={f.key} value={f.key}>
                            {f.label} ({f.glyph})
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="أيقونة الكلمة"
                        value={item.icon}
                        onChange={(e) => {
                          const v = e.target.value;
                          setWords((prev) => prev.map((w, i) => (i === idx ? { ...w, icon: v } : w)));
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      >
                        {ICON_OPTIONS.map((ic) => (
                          <option key={ic} value={ic}>{ic}</option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="button"
                      disabled={words.length <= 2}
                      onClick={() => setWords((prev) => prev.filter((_, i) => i !== idx))}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-40 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف</span>
                    </button>
                  </div>
                </div>
              ))}

              <button
                type="button"
                onClick={addWordRow}
                className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-teal-400 bg-teal-50/50 hover:bg-teal-50 px-4 py-2.5 text-sm font-bold text-teal-900 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة كلمة جديدة</span>
              </button>
            </div>
          )}

          {/* Sentences editor */}
          {editorTab === 'sentences' && (
            <div className="space-y-3">
              {sentences.map((sent, idx) => (
                <div key={sent.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-slate-700">
                      الجملة {toArabicDigits(idx + 1)}
                    </label>
                    <button
                      type="button"
                      onClick={() => setSentences((prev) => prev.filter((_, i) => i !== idx))}
                      className="inline-flex items-center gap-1 text-xs font-bold text-rose-700 hover:underline cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    value={sent.text}
                    onChange={(e) => {
                      const v = e.target.value;
                      setSentences((prev) => prev.map((s, i) => (i === idx ? { ...s, text: v } : s)));
                    }}
                    placeholder="اكتبي الجملة القرائية بالتشكيل..."
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base font-bold arabic-reading"
                  />
                  <input
                    type="text"
                    value={sent.focusWords.join('، ')}
                    onChange={(e) => {
                      const fw = e.target.value.split(/[،,]/).map((x) => x.trim()).filter(Boolean);
                      setSentences((prev) => prev.map((s, i) => (i === idx ? { ...s, focusWords: fw } : s)));
                    }}
                    placeholder="كلمات التركيز (اختياري، مفصولة بفاصلة)"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                  />
                </div>
              ))}

              <button
                type="button"
                onClick={addSentenceRow}
                className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-teal-400 bg-teal-50/50 hover:bg-teal-50 px-4 py-2.5 text-sm font-bold text-teal-900 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة جملة قرائية</span>
              </button>
            </div>
          )}

          {/* Custom quiz editor */}
          {editorTab === 'quiz' && (
            <div className="space-y-4">
              {customQuestions.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-center space-y-3">
                  <p className="text-sm text-slate-700">
                    يعتمد الدرس حاليًا على الأسئلة التقويمية المولّدة تلقائيًا من كلمات وأشكال وأصوات الحرف (متطابقة مع تصحيح الخادم).
                  </p>
                  <button
                    type="button"
                    onClick={seedEditableQuiz}
                    className="inline-flex items-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 px-4 py-2 text-xs font-bold text-white cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>تخصيص أسئلة التقويم لهذا الحرف</span>
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-slate-600">
                      يُشترط وجود ٤ أسئلة مكتملة على الأقل لتفعيل النسخة المخصّصة.
                    </p>
                    <button
                      type="button"
                      onClick={() => setCustomQuestions([])}
                      className="inline-flex items-center gap-1 text-xs font-bold text-rose-700 hover:underline cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>العودة للأسئلة التلقائية</span>
                    </button>
                  </div>

                  {customQuestions.map((q, qi) => (
                    <div key={q.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <select
                          aria-label="المهارة"
                          value={q.skill}
                          onChange={(e) => {
                            const skill = e.target.value as SkillKey;
                            setCustomQuestions((prev) => prev.map((x, i) => (i === qi ? { ...x, skill } : x)));
                          }}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold"
                        >
                          {SKILL_KEYS.map((sk) => (
                            <option key={sk} value={sk}>{SKILL_LABELS[sk].short}</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => setCustomQuestions((prev) => prev.filter((_, i) => i !== qi))}
                          className="text-xs font-bold text-rose-700 hover:underline cursor-pointer"
                        >
                          حذف السؤال
                        </button>
                      </div>
                      <input
                        type="text"
                        value={q.prompt}
                        onChange={(e) => {
                          const v = e.target.value;
                          setCustomQuestions((prev) => prev.map((x, i) => (i === qi ? { ...x, prompt: v } : x)));
                        }}
                        placeholder="نص السؤال..."
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-bold"
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={q.options.join(' | ')}
                          onChange={(e) => {
                            const opts = e.target.value.split('|').map((o) => o.trim());
                            setCustomQuestions((prev) => prev.map((x, i) => (i === qi ? { ...x, options: opts } : x)));
                          }}
                          placeholder="الخيارات مفصولة بـ |"
                          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                        />
                        <input
                          type="text"
                          value={q.correctAnswer}
                          onChange={(e) => {
                            const v = e.target.value;
                            setCustomQuestions((prev) => prev.map((x, i) => (i === qi ? { ...x, correctAnswer: v } : x)));
                          }}
                          placeholder="الإجابة الصحيحة تمامًا"
                          className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-sm font-bold"
                        />
                      </div>
                      <input
                        type="text"
                        value={q.hint}
                        onChange={(e) => {
                          const v = e.target.value;
                          setCustomQuestions((prev) => prev.map((x, i) => (i === qi ? { ...x, hint: v } : x)));
                        }}
                        placeholder="تلميح مساعد عند الخطأ الثاني"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                      />
                    </div>
                  ))}
                </>
              )}
            </div>
          )}

          {/* Teacher voice recording & audio upload studio */}
          {editorTab === 'audio' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-600 leading-relaxed">
                عند تسجيل صوتك أو رفع ملف صوتي لأي عنصر، سيعمل تلقائيًا بدلًا من النطق الآلي لجميع الطلاب (الحد الأقصى ١٫٨ ميجابايت للملف).
              </p>
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {audioSlots.map((slot) => {
                  const url = audioMap[slot.key];
                  const isRec = recordingKey === slot.key;
                  const isBusy = busyAudioKey === slot.key;
                  return (
                    <div
                      key={slot.key}
                      className="p-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-slate-900 truncate arabic-reading">
                          {slot.label}
                        </p>
                        <p className="text-[11px] font-semibold text-slate-500">
                          {url ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700">
                              <FileAudio2 className="w-3.5 h-3.5" /> تسجيل المعلمة مفعّل
                            </span>
                          ) : (
                            'يستخدم النطق الآلي العربي'
                          )}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void audioEngine.speak(slot.previewText, url)}
                          aria-label={`استماع إلى ${slot.label}`}
                          className="w-9 h-9 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                        >
                          <Volume2 className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void startRecording(slot.key)}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-bold cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                            isRec
                              ? 'bg-rose-600 text-white'
                              : 'border border-teal-200 bg-teal-50 text-teal-900 hover:bg-teal-100'
                          }`}
                        >
                          {isRec ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                          <span>{isRec ? 'إيقاف وحفظ' : 'تسجيل'}</span>
                        </button>

                        <label className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-2 text-xs font-bold text-slate-700 cursor-pointer whitespace-nowrap">
                          <Upload className="w-3.5 h-3.5" />
                          <span>رفع</span>
                          <input
                            type="file"
                            accept="audio/*"
                            className="sr-only"
                            disabled={isBusy}
                            onChange={(e) => {
                              const f = e.target.files?.[0] ?? null;
                              e.target.value = '';
                              void handleUploadAudioFile(slot.key, f);
                            }}
                          />
                        </label>

                        {url && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDeleteAudio(slot.key)}
                            aria-label="حذف التسجيل"
                            className="w-9 h-9 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 flex items-center justify-center text-rose-700 cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
