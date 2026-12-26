import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Blocks,
  BookOpen,
  CheckCircle2,
  Compass,
  Crown,
  Eye,
  EyeOff,
  Flower2,
  Gamepad2,
  Gem,
  Grid2x2,
  Hammer,
  Info,
  MapPin,
  PenTool,
  Play,
  Rocket,
  Scissors,
  Search,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  TrainFront,
  Volume2,
  VolumeX,
  Waves,
  ZoomIn,
} from 'lucide-react';
import { applyLetterOverride, LETTERS_MAP } from '../data/letters/index';
import { buildLetterAssessment } from '../data/questionBuilder';
import { ADAPTIVE_LEVEL_INFO, ALL_GAMES, SKILL_LABELS, UNITS } from '../data/units';
import {
  saveStudentDraft,
  submitStudentAttempt,
  type SubmitAttemptOutcome,
} from '../services/api';
import type {
  AppSettings,
  GameId,
  LetterId,
  LetterOverride,
  LetterSoundItem,
  StudentProfile,
} from '../types';
import { toArabicDigits } from '../utils/arabic';
import { audioEngine } from '../utils/audio';
import { getNextLetterId, isLetterUnlockedForStudent } from '../utils/progression';
import { HighlightedArabicWord } from './HighlightedArabicWord';
import { WordIllustration } from './WordIllustration';
import { AdaptiveQuizRunner } from './games/CanvasAndMasteryGames';
import { GameLauncher } from './games/GameLauncher';
import { createAttemptId, type GameCompletionStats, GameResultCard } from './games/types';

type LetterTab = 'learn' | 'read' | 'play' | 'challenge';

interface LetterWorldProps {
  letterId: LetterId;
  initialGame?: GameId;
  student: StudentProfile;
  settings: AppSettings;
  overrides: Partial<Record<LetterId, LetterOverride>>;
  sfxMuted: boolean;
  onToggleSfx: () => void;
  onResultSynced: (outcome: SubmitAttemptOutcome) => void;
  onSelectLetter: (nextId: LetterId) => void;
  onBackToMap: () => void;
}

const SOUND_CATEGORY_LABELS: Record<LetterSoundItem['category'], string> = {
  short: 'الْأَصْوَاتُ الْقَصِيرَةُ (الْحَرَكَاتُ)',
  long: 'الْأَصْوَاتُ الطَّوِيلَةُ (الْمُدُودُ)',
  sukoon: 'السُّكُونُ',
  tanween: 'التَّنْوِينُ',
  shadda: 'الشَّدَّةُ',
};

const SOUND_CATEGORY_ORDER: LetterSoundItem['category'][] = [
  'short',
  'long',
  'sukoon',
  'tanween',
  'shadda',
];

function renderGameIcon(iconName: string, className = 'w-6 h-6') {
  switch (iconName) {
    case 'bubbles': return <Sparkles className={className} />;
    case 'gem': return <Gem className={className} />;
    case 'train': return <TrainFront className={className} />;
    case 'sound': return <Waves className={className} />;
    case 'factory': return <Blocks className={className} />;
    case 'search': return <Search className={className} />;
    case 'basket': return <ShoppingBag className={className} />;
    case 'bridge': return <Hammer className={className} />;
    case 'rocket': return <Rocket className={className} />;
    case 'maze': return <Compass className={className} />;
    case 'flower': return <Flower2 className={className} />;
    case 'shop': return <Store className={className} />;
    case 'pen': return <PenTool className={className} />;
    case 'platformer': return <MapPin className={className} />;
    case 'crown': return <Crown className={className} />;
    default: return <Gamepad2 className={className} />;
  }
}

export const LetterWorld: React.FC<LetterWorldProps> = ({
  letterId,
  initialGame,
  student,
  settings,
  overrides,
  sfxMuted,
  onToggleSfx,
  onResultSynced,
  onSelectLetter,
  onBackToMap,
}) => {
  const override = overrides[letterId];
  const letter = useMemo(
    () => applyLetterOverride(LETTERS_MAP[letterId], override),
    [letterId, override],
  );
  const audioMap = useMemo(() => override?.audioMap ?? {}, [override]);
  const unit = useMemo(
    () => UNITS.find((u) => u.id === letter.unitId) ?? UNITS[0],
    [letter.unitId],
  );
  const progress = student.letterProgress[letterId];
  const assessmentQuestions = useMemo(() => buildLetterAssessment(letter), [letter]);

  const nextSequentialLetterId = useMemo(() => getNextLetterId(letterId), [letterId]);
  const nextUnlockedLetterId = useMemo(() => {
    if (!nextSequentialLetterId) return null;
    return isLetterUnlockedForStudent(
      nextSequentialLetterId,
      student.letterProgress,
      overrides,
    )
      ? nextSequentialLetterId
      : null;
  }, [nextSequentialLetterId, student.letterProgress, overrides]);

  const [activeTab, setActiveTab] = useState<LetterTab>(initialGame ? 'play' : 'learn');
  const [activeGameId, setActiveGameId] = useState<GameId | null>(initialGame ?? null);
  const [showAllGames, setShowAllGames] = useState(false);

  // Learn tab interactive focus
  const [activeFormKey, setActiveFormKey] = useState<string | null>(null);
  const [activeSoundKey, setActiveSoundKey] = useState<string | null>(null);
  const [expandedWordId, setExpandedWordId] = useState<string | null>(null);

  // Read tab controls
  const [selfReadMode, setSelfReadMode] = useState(false);
  const [showSyllables, setShowSyllables] = useState(true);
  const [largeReadingFont, setLargeReadingFont] = useState(false);
  const [readWordIds, setReadWordIds] = useState<Record<string, boolean>>({});
  const [activeSentenceState, setActiveSentenceState] = useState<{
    sentenceId: string;
    wordIndex: number;
  } | null>(null);
  const sentenceTimerRef = useRef<number | null>(null);

  // Challenge (summative assessment) state
  const assessmentDraftKey = `${letterId}:assessment`;
  const savedAssessmentStep = student.gameDrafts[assessmentDraftKey]?.stepIndex ?? 0;
  const [challengeStage, setChallengeStage] = useState<'intro' | 'active' | 'done'>('intro');
  const [challengeStartStep, setChallengeStartStep] = useState(0);
  const [challengeNonce, setChallengeNonce] = useState(0);
  const [challengeStats, setChallengeStats] = useState<GameCompletionStats | null>(null);
  const [challengeSaving, setChallengeSaving] = useState(false);
  const [challengeOutcome, setChallengeOutcome] = useState<SubmitAttemptOutcome | null>(null);
  const attemptIdRef = useRef<string>(createAttemptId());
  const submittedRef = useRef(false);

  const clearSentenceTimer = useCallback(() => {
    if (sentenceTimerRef.current !== null) {
      window.clearInterval(sentenceTimerRef.current);
      sentenceTimerRef.current = null;
    }
    setActiveSentenceState(null);
  }, []);

  useEffect(() => {
    setActiveTab(initialGame ? 'play' : 'learn');
    setActiveGameId(initialGame ?? null);
    setShowAllGames(false);
    setActiveFormKey(null);
    setActiveSoundKey(null);
    setExpandedWordId(null);
    setReadWordIds({});
    setChallengeStage('intro');
    setChallengeStats(null);
    setChallengeOutcome(null);
    submittedRef.current = false;
    attemptIdRef.current = createAttemptId();
    clearSentenceTimer();
    audioEngine.stopSpeech();
  }, [letterId, initialGame, clearSentenceTimer]);

  useEffect(() => {
    return () => {
      clearSentenceTimer();
      audioEngine.stopSpeech();
    };
  }, [clearSentenceTimer]);

  const switchTab = (next: LetterTab) => {
    audioEngine.stopSpeech();
    clearSentenceTimer();
    audioEngine.playSfx('click');
    setActiveTab(next);
    if (next !== 'play') setActiveGameId(null);
  };

  const playSentenceReadAlong = (sentenceId: string, fullText: string, words: string[]) => {
    clearSentenceTimer();
    audioEngine.playSfx('step');
    let idx = 0;
    setActiveSentenceState({ sentenceId, wordIndex: 0 });
    void audioEngine.speak(fullText, audioMap[`sentence_${sentenceId}`]);

    const stepMs = Math.max(550, Math.min(900, Math.round(2800 / Math.max(1, words.length))));
    sentenceTimerRef.current = window.setInterval(() => {
      idx += 1;
      if (idx >= words.length) {
        clearSentenceTimer();
      } else {
        setActiveSentenceState({ sentenceId, wordIndex: idx });
      }
    }, stepMs);
  };

  const featuredGameMetas = useMemo(() => {
    const ordered = letter.featuredGames
      .map((gid) => ALL_GAMES.find((g) => g.id === gid))
      .filter((g): g is (typeof ALL_GAMES)[number] => Boolean(g));
    return ordered.length > 0 ? ordered : ALL_GAMES.slice(0, 9);
  }, [letter.featuredGames]);

  const extraGameMetas = useMemo(() => {
    const featuredSet = new Set(featuredGameMetas.map((g) => g.id));
    return ALL_GAMES.filter((g) => !featuredSet.has(g.id));
  }, [featuredGameMetas]);

  const nextGameId = useMemo(() => {
    if (!activeGameId) return undefined;
    const pool = showAllGames ? ALL_GAMES.map((g) => g.id) : featuredGameMetas.map((g) => g.id);
    const idx = pool.indexOf(activeGameId);
    if (idx === -1 || idx + 1 >= pool.length) return undefined;
    return pool[idx + 1];
  }, [activeGameId, featuredGameMetas, showAllGames]);

  const startAssessment = (fromStep: number) => {
    audioEngine.playSfx('start');
    if (fromStep === 0 && savedAssessmentStep > 0) {
      void saveStudentDraft(assessmentDraftKey, 0, true);
    }
    attemptIdRef.current = createAttemptId();
    submittedRef.current = false;
    setChallengeStats(null);
    setChallengeOutcome(null);
    setChallengeStartStep(fromStep);
    setChallengeNonce((n) => n + 1);
    setChallengeStage('active');
  };

  const handleAssessmentStep = useCallback(
    (step: number) => {
      void saveStudentDraft(assessmentDraftKey, step, false);
    },
    [assessmentDraftKey],
  );

  const handleAssessmentComplete = useCallback(
    async (stats: GameCompletionStats) => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      setChallengeStats(stats);
      setChallengeStage('done');
      setChallengeSaving(true);
      audioEngine.playSfx('victory');

      const res = await submitStudentAttempt({
        attemptId: attemptIdRef.current,
        studentId: student.id,
        adventureId: letter.id,
        mode: 'assessment',
        challengeName: `تحدي إتقان حرف ${letter.name}`,
        completedAt: new Date().toISOString(),
        answers: stats.answers ?? [],
        correctCount: stats.correctCount,
        wrongCount: stats.wrongCount,
        hintsUsed: stats.hintsUsed,
        starsRequested: stats.starsEarned,
      });

      setChallengeSaving(false);
      setChallengeOutcome(res);
      onResultSynced(res);
    },
    [letter.id, letter.name, onResultSynced, student.id],
  );

  const groupedSounds = useMemo(() => {
    return SOUND_CATEGORY_ORDER.map((category) => ({
      category,
      label: SOUND_CATEGORY_LABELS[category],
      items: letter.sounds.filter((s) => s.category === category),
    })).filter((g) => g.items.length > 0);
  }, [letter.sounds]);

  const pageLabel = `ص${toArabicDigits(letter.sourcePage)}`;
  const isMastered = Boolean(progress?.mastered);
  const completedCount = progress?.completedGames.length ?? 0;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top sticky world bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              audioEngine.stopSpeech();
              audioEngine.playSfx('click');
              onBackToMap();
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3.5 py-2 text-sm font-bold text-slate-800 cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowRight className="w-4 h-4" />
            <span>خَرِيطَةُ الْمَمْلَكَةِ</span>
          </button>

          <div className="flex items-center gap-3 min-w-0">
            <span
              className="w-10 h-10 rounded-xl flex items-center justify-center font-display text-2xl font-extrabold text-white shrink-0"
              style={{ backgroundColor: letter.accentHex }}
            >
              {letter.isolated}
            </span>
            <div className="min-w-0">
              <h1 className="font-display text-base sm:text-lg font-extrabold text-slate-900 truncate">
                عَالَمُ حَرْفِ {letter.name}
              </h1>
              <p className="text-xs text-slate-500 truncate hidden sm:block">
                <span>الْمَحَطَّةُ {toArabicDigits(letter.order)}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{pageLabel}</span>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>{unit.worldSubtitle}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden md:flex items-center gap-1.5 rounded-xl bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs font-bold text-amber-900 tabular-nums whitespace-nowrap">
              <Star className="w-4 h-4 fill-amber-400 text-amber-500" />
              <span>{progress?.gameStars ?? 0}</span>
            </div>
            <button
              type="button"
              onClick={onToggleSfx}
              aria-label={sfxMuted ? 'تشغيل الصوت' : 'كتم الصوت'}
              className="w-10 h-10 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
            >
              {sfxMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* 4 tactile pillar tabs */}
        <div className="border-t border-slate-100 bg-white">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-2 grid grid-cols-4 gap-2">
            {(
              [
                { id: 'learn' as const, label: 'أَتَعَلَّمُ', icon: Sparkles },
                { id: 'read' as const, label: 'أَقْرَأُ', icon: BookOpen },
                { id: 'play' as const, label: 'أَلْعَبُ', icon: Gamepad2 },
                { id: 'challenge' as const, label: 'أَتَحَدَّى نَفْسِي', icon: Award },
              ]
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => switchTab(tab.id)}
                  style={active ? { backgroundColor: letter.accentHex } : undefined}
                  className={`flex items-center justify-center gap-2 rounded-xl px-2.5 sm:px-4 py-2.5 font-display text-xs sm:text-base font-extrabold transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? 'text-white shadow-[0_3px_0_rgba(15,23,42,0.2)]'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80'
                  }`}
                >
                  <Icon className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 py-7 space-y-8">
        {/* ======================== TAB 1: أَتَعَلَّمُ ======================== */}
        {activeTab === 'learn' && (
          <div className="space-y-8">
            {/* Hero distinction between letter NAME vs letter SOUND */}
            <section className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
              <div className="md:col-span-4 flex flex-col items-center justify-center text-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    audioEngine.playSfx('gem');
                    void audioEngine.speak(`حَرْفُ ${letter.name}`, audioMap['letter']);
                  }}
                  style={{ backgroundColor: letter.accentHex }}
                  className="btn-3d w-36 h-36 sm:w-44 sm:h-44 rounded-[2rem] flex items-center justify-center font-display text-7xl sm:text-8xl font-extrabold text-white shadow-[0_8px_0_rgba(15,23,42,0.22)] cursor-pointer transition-transform hover:scale-[1.03]"
                  aria-label={`استمع إلى اسم حرف ${letter.name}`}
                >
                  {letter.isolated}
                </button>
                <div className="flex items-center gap-2 text-sm font-bold text-slate-700">
                  <Gem className="w-4 h-4" style={{ color: letter.gemColor }} />
                  <span>{letter.gemName}</span>
                  {isMastered && (
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>مُسْتَعَادَةٌ</span>
                    </span>
                  )}
                </div>
              </div>

              <div className="md:col-span-8 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <button
                    type="button"
                    onClick={() => {
                      audioEngine.playSfx('click');
                      void audioEngine.speak(`اسْمِي حَرْفُ ${letter.name}`, audioMap['letter']);
                    }}
                    className="btn-3d text-right rounded-2xl border-2 border-sky-200 bg-sky-50 hover:bg-sky-100/80 p-5 flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div>
                      <p className="text-xs font-bold text-sky-800">اسْمُ الْحَرْفِ</p>
                      <p className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
                        {letter.name}
                      </p>
                    </div>
                    <span className="w-11 h-11 rounded-xl bg-white border border-sky-200 text-sky-800 flex items-center justify-center shrink-0">
                      <Volume2 className="w-5 h-5" />
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      audioEngine.playSfx('click');
                      void audioEngine.speak(letter.soundSpeakText, audioMap['sound_base']);
                    }}
                    className="btn-3d text-right rounded-2xl border-2 border-amber-200 bg-amber-50 hover:bg-amber-100/80 p-5 flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div>
                      <p className="text-xs font-bold text-amber-800">صَوْتُ الْحَرْفِ</p>
                      <p className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-slate-900 arabic-reading">
                        {letter.soundLabel}
                      </p>
                    </div>
                    <span className="w-11 h-11 rounded-xl bg-white border border-amber-200 text-amber-800 flex items-center justify-center shrink-0">
                      <Volume2 className="w-5 h-5" />
                    </span>
                  </button>
                </div>

                {/* Orthography tip respecting 2-form non-connecting letters, Taa pair, Hamza carriers */}
                <div className="rounded-2xl border border-teal-200 bg-teal-50/70 px-4 py-3.5 flex items-start gap-3">
                  <Info className="w-5 h-5 text-teal-800 shrink-0 mt-0.5" />
                  <p className="text-sm sm:text-base font-medium text-teal-950 leading-relaxed">
                    {letter.orthographyNote}
                  </p>
                </div>

                <p className="text-xs text-slate-500">
                  الْمَرْجِعُ: {letter.sourceDoc} · {pageLabel}
                </p>
              </div>
            </section>

            {/* Authentic letter forms */}
            <section className="space-y-4">
              <div>
                <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
                  أَشْكَالُ حَرْفِ {letter.name}
                </h2>
                <p className="text-sm text-slate-600 mt-0.5">
                  اضْغَطْ عَلَى كُلِّ شَكْلٍ لِتَسْمَعَ الْمِثَالَ وَتُلَاحِظَ كَيْفَ يَتَّصِلُ الْحَرْفُ بِالْكَلِمَةِ.
                </p>
              </div>

              <div
                className={`grid gap-4 ${
                  letter.forms.length === 2
                    ? 'grid-cols-1 sm:grid-cols-2'
                    : letter.forms.length === 3
                      ? 'grid-cols-1 sm:grid-cols-3'
                      : 'grid-cols-2 lg:grid-cols-4'
                }`}
              >
                {letter.forms.map((form) => {
                  const selected = activeFormKey === form.key;
                  return (
                    <button
                      key={form.key}
                      type="button"
                      onClick={() => {
                        setActiveFormKey(form.key);
                        audioEngine.playSfx('step');
                        void audioEngine.speak(
                          `${form.label}، مِثْلُ: ${form.exampleWord}`,
                          audioMap[`form_${form.key}`],
                        );
                      }}
                      className={`btn-3d rounded-2xl border-2 bg-white p-5 text-center space-y-3 cursor-pointer transition-all ${
                        selected
                          ? 'border-amber-400 bg-amber-50/40 shadow-[0_4px_0_#f59e0b]'
                          : 'border-slate-200 hover:border-teal-400 shadow-[0_4px_0_#e2e8f0]'
                      }`}
                    >
                      <div
                        className="font-display text-5xl sm:text-6xl font-extrabold arabic-reading leading-snug"
                        style={{ color: letter.accentHex }}
                      >
                        {form.glyph}
                      </div>
                      <p className="font-display text-sm sm:text-base font-extrabold text-slate-900">
                        {form.label}
                      </p>
                      <p className="text-2xl font-bold text-slate-800">
                        <HighlightedArabicWord
                          word={form.exampleWord}
                          matchChars={letter.matchChars}
                          highlightColor={letter.accentHex}
                        />
                      </p>
                      <p className="text-xs text-slate-500 leading-relaxed">{form.hint}</p>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Sounds grouped by short, long, sukoon, tanween, shadda */}
            <section className="space-y-5">
              <div>
                <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
                  أَصْوَاتُ حَرْفِ {letter.name}
                </h2>
                <p className="text-sm text-slate-600 mt-0.5">
                  اسْتَمِعْ وَرَدِّدِ الصَّوْتَ مَعَ الْحَرَكَةِ وَالْمَدِّ.
                </p>
              </div>

              <div className="space-y-5">
                {groupedSounds.map((group) => (
                  <div key={group.category} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3.5">
                    <h3 className="font-display text-base font-extrabold text-slate-800">
                      {group.label}
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                      {group.items.map((sound) => {
                        const selected = activeSoundKey === sound.key;
                        return (
                          <button
                            key={sound.key}
                            type="button"
                            onClick={() => {
                              setActiveSoundKey(sound.key);
                              audioEngine.playSfx('star');
                              void audioEngine.speak(sound.speakText, audioMap[`sound_${sound.key}`]);
                            }}
                            className={`btn-3d rounded-2xl border-2 p-4 text-center space-y-1.5 cursor-pointer transition-all ${
                              selected
                                ? 'border-teal-500 bg-teal-50 shadow-[0_4px_0_#0d9488]'
                                : 'border-slate-200 bg-slate-50/70 hover:bg-white hover:border-teal-300 shadow-[0_3px_0_#cbd5e1]'
                            }`}
                          >
                            <div className="font-display text-4xl font-extrabold text-slate-900 arabic-reading">
                              {sound.display}
                            </div>
                            <div className="inline-flex items-center justify-center gap-1 text-xs font-bold text-teal-800">
                              <Volume2 className="w-3.5 h-3.5" />
                              <span>{sound.label}</span>
                            </div>
                            <p className="text-[11px] text-slate-500">{sound.vowelMarkName}</p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Illustrated vocabulary gallery */}
            <section className="space-y-4">
              <div>
                <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
                  الْكَلِمَاتُ الْمُصَوَّرَةُ
                </h2>
                <p className="text-sm text-slate-600 mt-0.5">
                  اضْغَطْ عَلَى أَيِّ بِطَاقَةٍ لِلِاسْتِمَاعِ إِلَى الْكَلِمَةِ وَمُشَاهَدَةِ مَقَاطِعِهَا الصَّوْتِيَّةِ.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                {letter.words.map((item) => {
                  const isExpanded = expandedWordId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setExpandedWordId(item.id);
                        audioEngine.playSfx('click');
                        void audioEngine.speak(item.word, audioMap[`word_${item.id}`]);
                      }}
                      className={`btn-3d rounded-2xl border-2 bg-white p-5 flex flex-col items-center text-center gap-3 cursor-pointer transition-all ${
                        isExpanded
                          ? 'border-amber-400 shadow-[0_4px_0_#f59e0b]'
                          : 'border-slate-200 hover:border-teal-400 shadow-[0_4px_0_#e2e8f0]'
                      }`}
                    >
                      <WordIllustration
                        icon={item.icon}
                        alt={item.word}
                        customImageUrl={item.customImageUrl}
                        size="lg"
                      />
                      <p className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
                        <HighlightedArabicWord
                          word={item.word}
                          matchChars={letter.matchChars}
                          highlightColor={letter.accentHex}
                        />
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-1.5 text-sm font-bold text-slate-700 arabic-reading">
                        {item.syllables.map((syl, i) => (
                          <React.Fragment key={`${item.id}_s_${i}`}>
                            <span className="rounded-lg bg-slate-100 px-2.5 py-0.5">{syl}</span>
                            {i < item.syllables.length - 1 && (
                              <span className="text-slate-400">/</span>
                            )}
                          </React.Fragment>
                        ))}
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-800">
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>اسْتَمِعْ</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Target skills & footer transition */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-base font-extrabold text-slate-900">
                  الْمَهَارَاتُ الْمُسْتَهْدَفَةُ فِي هَذَا الدَّرْسِ
                </h3>
                <ul className="mt-2 space-y-1 text-sm text-slate-600 list-disc list-inside">
                  {letter.skillsTarget.map((sk) => (
                    <li key={sk}>{sk}</li>
                  ))}
                </ul>
                {letter.reviewStatus === 'needs_teacher_review' && (
                  <p className="mt-3 text-xs text-slate-500">
                    مُلَاحَظَةٌ تَنْظِيمِيَّةٌ: هَذَا الدَّرْسُ قَابِلٌ لِلْمُرَاجَعَةِ وَالتَّعْدِيلِ وَالِاعْتِمَادِ مِنْ قِبَلِ الْمُعَلِّمَتَيْنِ: {settings.teacherName}.
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => switchTab('read')}
                className="btn-3d inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-600 px-6 py-3.5 font-display text-base font-extrabold text-white shadow-[0_4px_0_#115e59] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>انْتَقِلْ إِلَى أَقْرَأُ</span>
                <ArrowLeft className="w-5 h-5" />
              </button>
            </section>
          </div>
        )}

        {/* ======================== TAB 2: أَقْرَأُ ======================== */}
        {activeTab === 'read' && (
          <div className="space-y-8">
            {/* Independent reading & syllable controls */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-extrabold text-slate-900">
                  رُكْنُ الْقِرَاءَةِ التَّفَاعُلِيَّةِ
                </h2>
                <p className="text-xs sm:text-sm text-slate-600">
                  {selfReadMode
                    ? 'وَضْعُ الْقِرَاءَةِ الذَّاتِيَّةِ مُفَعَّلٌ: اقْرَأْ بِنَفْسِكَ أَوَّلًا ثُمَّ تَحَقَّقْ بِالصَّوْتِ عِنْدَ الْحَاجَةِ.'
                    : 'اضْغَطْ عَلَى أَيِّ مَقْطَعٍ أَوْ كَلِمَةٍ أَوْ جُمْلَةٍ لِتَسْمَعَهَا بِوُضُوحٍ.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    audioEngine.stopSpeech();
                    audioEngine.playSfx('click');
                    setSelfReadMode((v) => !v);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-bold cursor-pointer whitespace-nowrap transition-colors ${
                    selfReadMode
                      ? 'border-indigo-400 bg-indigo-50 text-indigo-900'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {selfReadMode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  <span>{selfReadMode ? 'إِظْهَارُ الصَّوْتِ' : 'إِخْفَاءُ الصَّوْتِ (قِرَاءَةٌ ذَاتِيَّةٌ)'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    audioEngine.playSfx('click');
                    setShowSyllables((v) => !v);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-bold cursor-pointer whitespace-nowrap transition-colors ${
                    showSyllables
                      ? 'border-amber-400 bg-amber-50 text-amber-900'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Scissors className="w-4 h-4" />
                  <span>{showSyllables ? 'إِخْفَاءُ التَّقْطِيعِ' : 'تَفْعِيلُ التَّقْطِيعِ الصَّوْتِيِّ'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    audioEngine.playSfx('click');
                    setLargeReadingFont((v) => !v);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-bold cursor-pointer whitespace-nowrap transition-colors ${
                    largeReadingFont
                      ? 'border-teal-400 bg-teal-50 text-teal-900'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <ZoomIn className="w-4 h-4" />
                  <span>{largeReadingFont ? 'خَطٌّ عَادِيٌّ' : 'تَكْبِيرُ الْخَطِّ'}</span>
                </button>
              </div>
            </div>

            {/* Syllables strip */}
            <section className="space-y-3">
              <h3 className="font-display text-xl font-extrabold text-slate-900">
                الْمَقَاطِعُ الصَّوْتِيَّةُ
              </h3>
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-3">
                {letter.syllableCards.map((card, i) => (
                  <button
                    key={`${card.text}_${i}`}
                    type="button"
                    onClick={() => {
                      audioEngine.playSfx('step');
                      if (!selfReadMode) {
                        void audioEngine.speak(card.speakText, audioMap[`syllable_${i}`]);
                      }
                    }}
                    className="btn-3d rounded-2xl border-2 border-slate-200 bg-white hover:border-teal-400 p-4 text-center space-y-1 shadow-[0_3px_0_#cbd5e1] cursor-pointer"
                  >
                    <p
                      className={`font-display font-extrabold text-slate-900 arabic-reading ${
                        largeReadingFont ? 'text-4xl' : 'text-3xl'
                      }`}
                    >
                      {card.text}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500">{card.type}</p>
                  </button>
                ))}
              </div>
            </section>

            {/* Reading words with toggleable syllabification */}
            <section className="space-y-3">
              <h3 className="font-display text-xl font-extrabold text-slate-900">
                الْكَلِمَاتُ الْقِرَائِيَّةُ
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {letter.words.map((item) => {
                  const markedRead = Boolean(readWordIds[item.id]);
                  return (
                    <div
                      key={item.id}
                      className={`rounded-2xl border-2 bg-white p-5 flex flex-col justify-between gap-4 transition-colors ${
                        markedRead ? 'border-emerald-400 bg-emerald-50/30' : 'border-slate-200'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setReadWordIds((prev) => ({ ...prev, [item.id]: true }));
                          audioEngine.playSfx('correct');
                          if (!selfReadMode) {
                            void audioEngine.speak(item.word, audioMap[`word_${item.id}`]);
                          }
                        }}
                        className="text-center space-y-3 cursor-pointer"
                      >
                        <div className="flex justify-center">
                          <WordIllustration
                            icon={item.icon}
                            alt={item.word}
                            customImageUrl={item.customImageUrl}
                            size="md"
                          />
                        </div>
                        <p
                          className={`font-display font-extrabold text-slate-900 ${
                            largeReadingFont ? 'text-4xl sm:text-5xl' : 'text-3xl sm:text-4xl'
                          }`}
                        >
                          <HighlightedArabicWord
                            word={item.word}
                            matchChars={letter.matchChars}
                            highlightColor={letter.accentHex}
                          />
                        </p>
                      </button>

                      {showSyllables && (
                        <div className="flex flex-wrap items-center justify-center gap-2 border-t border-slate-100 pt-3">
                          {item.syllables.map((syl, idx) => (
                            <React.Fragment key={idx}>
                              <button
                                type="button"
                                onClick={() => {
                                  audioEngine.playSfx('click');
                                  if (!selfReadMode) void audioEngine.speak(syl);
                                }}
                                className="rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 px-3 py-1.5 font-display text-xl font-extrabold text-slate-900 arabic-reading cursor-pointer"
                              >
                                {syl}
                              </button>
                              {idx < item.syllables.length - 1 && (
                                <span className="font-bold text-slate-400">+</span>
                              )}
                            </React.Fragment>
                          ))}
                        </div>
                      )}

                      <div className="flex items-center justify-between text-xs font-bold pt-1">
                        {markedRead ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700">
                            <CheckCircle2 className="w-4 h-4" />
                            <span>تَمَّتِ الْقِرَاءَةُ</span>
                          </span>
                        ) : (
                          <span className="text-slate-400">اضْغَطْ عَلَى الْكَلِمَةِ لِقِرَاءَتِهَا</span>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setReadWordIds((prev) => ({ ...prev, [item.id]: true }));
                            void audioEngine.speak(item.word, audioMap[`word_${item.id}`]);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 px-2.5 py-1 text-sky-900 cursor-pointer"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>{selfReadMode ? 'تَحَقَّقْ بِالصَّوْتِ' : 'اسْتِمَاعٌ'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Reading sentences with sequential read-along word spotlight */}
            <section className="space-y-3">
              <h3 className="font-display text-xl font-extrabold text-slate-900">
                الْجُمَلُ الْقِرَائِيَّةُ
              </h3>
              <div className="space-y-4">
                {letter.sentences.map((sentence) => {
                  const isPlayingThis = activeSentenceState?.sentenceId === sentence.id;
                  return (
                    <div
                      key={sentence.id}
                      className="rounded-3xl border-2 border-slate-200 bg-white p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-5"
                    >
                      <div className="flex items-center gap-4 flex-1 min-w-0">
                        <WordIllustration icon={sentence.icon} alt={sentence.text} size="md" />
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 leading-loose">
                          {sentence.words.map((w, wi) => {
                            const highlightedNow =
                              isPlayingThis && activeSentenceState.wordIndex === wi;
                            const isFocus = sentence.focusWords.includes(w);
                            return (
                              <button
                                key={`${sentence.id}_w_${wi}`}
                                type="button"
                                onClick={() => {
                                  audioEngine.playSfx('click');
                                  setActiveSentenceState({ sentenceId: sentence.id, wordIndex: wi });
                                  if (!selfReadMode) void audioEngine.speak(w);
                                }}
                                className={`rounded-xl px-2 py-1 font-display font-extrabold arabic-reading transition-all cursor-pointer ${
                                  largeReadingFont ? 'text-3xl sm:text-4xl' : 'text-2xl sm:text-3xl'
                                } ${
                                  highlightedNow
                                    ? 'bg-amber-200 text-slate-950 scale-105'
                                    : isFocus
                                      ? 'hover:bg-slate-100'
                                      : 'text-slate-800 hover:bg-slate-100'
                                }`}
                              >
                                <HighlightedArabicWord
                                  word={w}
                                  matchChars={letter.matchChars}
                                  highlightColor={letter.accentHex}
                                />
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          playSentenceReadAlong(sentence.id, sentence.text, sentence.words)
                        }
                        className="btn-3d inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-600 px-5 py-3 text-sm font-bold text-white shadow-[0_3px_0_#115e59] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Volume2 className="w-4 h-4" />
                        <span>{selfReadMode ? 'تَحَقَّقْ مِنَ الْجُمْلَةِ' : 'اقْرَأِ الْجُمْلَةَ مَعِي'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => switchTab('play')}
                className="btn-3d inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 px-6 py-3.5 font-display text-base font-extrabold text-slate-950 shadow-[0_4px_0_#b45309] cursor-pointer"
              >
                <span>انْطَلِقْ إِلَى الْأَلْعَابِ</span>
                <ArrowLeft className="w-5 h-5" />
              </button>
            </div>
          </div>
        )}

        {/* ======================== TAB 3: أَلْعَبُ ======================== */}
        {activeTab === 'play' && (
          activeGameId ? (
            <GameLauncher
              key={`${letter.id}:${activeGameId}`}
              studentId={student.id}
              avatarId={student.avatarId}
              letter={letter}
              audioMap={audioMap}
              gameId={activeGameId}
              threshold={settings.masteryThreshold}
              savedDraftStep={student.gameDrafts[`${letter.id}:${activeGameId}`]?.stepIndex ?? 0}
              nextGameId={nextGameId}
              onResultSynced={onResultSynced}
              onSelectGame={(gid) => setActiveGameId(gid)}
              onExit={() => setActiveGameId(null)}
            />
          ) : (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-extrabold text-slate-900">
                    مُغَامَرَاتُ حَرْفِ {letter.name}
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    اخْتَرْ أَيَّ لُعْبَةٍ لِلتَّدَرُّبِ وَجَمْعِ النُّجُومِ بِهُدُوءٍ — بِدُونِ وَقْتٍ ضَاغِطٍ وَبِدُونِ خَسَارَةِ نُجُومٍ ({toArabicDigits(completedCount)} مُكْتَمَلَةٌ).
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    audioEngine.playSfx('click');
                    setShowAllGames((v) => !v);
                  }}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-4 py-2.5 text-sm font-bold text-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Grid2x2 className="w-4 h-4 text-teal-700" />
                  <span>
                    {showAllGames
                      ? `عَرْضُ الْمُخْتَارَةِ فَقَطْ (${toArabicDigits(featuredGameMetas.length)})`
                      : `فَتْحُ جَمِيعِ الْأَلْعَابِ (${toArabicDigits(ALL_GAMES.length)})`}
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {[...featuredGameMetas, ...(showAllGames ? extraGameMetas : [])].map((game) => {
                  const done = progress?.completedGames.includes(game.id) ?? false;
                  const hasDraft = (student.gameDrafts[`${letter.id}:${game.id}`]?.stepIndex ?? 0) > 0;
                  return (
                    <button
                      key={game.id}
                      type="button"
                      onClick={() => {
                        audioEngine.playSfx('start');
                        setActiveGameId(game.id);
                      }}
                      className={`btn-3d text-right rounded-2xl border-2 bg-white p-5 flex flex-col justify-between gap-4 cursor-pointer transition-all ${
                        done
                          ? 'border-emerald-300 shadow-[0_4px_0_#10b981]'
                          : 'border-slate-200 hover:border-teal-400 shadow-[0_4px_0_#cbd5e1]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div
                          className="w-12 h-12 rounded-2xl flex items-center justify-center text-white shrink-0 shadow-[inset_0_-3px_0_rgba(15,23,42,0.2)]"
                          style={{ backgroundColor: game.accent }}
                        >
                          {renderGameIcon(game.iconName)}
                        </div>
                        {done ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                            <CheckCircle2 className="w-4 h-4" />
                            <span>أُكْمِلَتْ</span>
                          </span>
                        ) : hasDraft ? (
                          <span className="text-xs font-bold text-amber-700">مُتَابَعَةُ التَّقَدُّمِ</span>
                        ) : (
                          <span className="text-xs font-semibold text-slate-400">
                            {ADAPTIVE_LEVEL_INFO[game.tier].title}
                          </span>
                        )}
                      </div>

                      <div>
                        <h3 className="font-display text-lg font-extrabold text-slate-900">
                          {game.title}
                        </h3>
                        <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                          {game.shortGoal}
                        </p>
                      </div>

                      <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-bold">
                        <span className="text-slate-500">{SKILL_LABELS[game.skill].short}</span>
                        <span className="inline-flex items-center gap-1 text-teal-800">
                          <Play className="w-3.5 h-3.5" />
                          <span>{done ? 'الْعَبْ مُجَدَّدًا' : 'ابْدَأْ'}</span>
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div>
                  <h3 className="font-display text-lg font-extrabold text-slate-900">
                    هَلْ أَنْتَ مُسْتَعِدٌّ لِاسْتِعَادَةِ {letter.gemName}؟
                  </h3>
                  <p className="text-sm text-slate-700">
                    انْتَقِلْ إِلَى تَحَدِّي الْإِتْقَانِ لِقِيَاسِ مَهَارَتِكَ وَإِضَاءَةِ جَزِيرَةِ حَرْفِ {letter.name} عَلَى الْخَرِيطَةِ.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => switchTab('challenge')}
                  className="btn-3d inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 px-5 py-3 font-display text-sm font-extrabold text-slate-950 shadow-[0_3px_0_#b45309] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Award className="w-4 h-4" />
                  <span>أَتَحَدَّى نَفْسِي</span>
                </button>
              </div>
            </div>
          )
        )}

        {/* ======================== TAB 4: أَتَحَدَّى نَفْسِي ======================== */}
        {activeTab === 'challenge' && (
          <div className="py-2">
            {challengeStage === 'intro' && (
              <div className="mx-auto max-w-xl rounded-3xl border-2 border-slate-200 bg-white p-7 sm:p-9 text-center space-y-5">
                <div
                  className="mx-auto w-20 h-20 rounded-3xl flex items-center justify-center text-white shadow-lg"
                  style={{ backgroundColor: letter.gemColor }}
                >
                  <Gem className="w-10 h-10" />
                </div>

                <div>
                  <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
                    تَحَدِّي إِتْقَانِ حَرْفِ {letter.name}
                  </h2>
                  <p className="mt-2 text-sm sm:text-base text-slate-600 leading-relaxed">
                    تَقْوِيمٌ مُمْتِعٌ يَتَكَوَّنُ مِنْ {toArabicDigits(assessmentQuestions.length)} أَسْئِلَةٍ لِقِيَاسِ إِتْقَانِكَ الْحَقِيقِيِّ وَاسْتِعَادَةِ {letter.gemName}.
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-3 border-y border-slate-100 py-4 text-center">
                  <div>
                    <p className="text-xs text-slate-500">مِعْيَارُ الْإِتْقَانِ</p>
                    <p className="mt-1 font-display text-xl font-extrabold text-teal-800 tabular-nums">
                      {settings.masteryThreshold}%
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">أَفْضَلُ نَتِيجَةٍ</p>
                    <p className="mt-1 font-display text-xl font-extrabold text-emerald-700 tabular-nums">
                      {progress?.bestAssessmentMastery !== null && progress?.bestAssessmentMastery !== undefined
                        ? `${progress.bestAssessmentMastery}%`
                        : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">الْمُحَاوَلَاتُ</p>
                    <p className="mt-1 font-display text-xl font-extrabold text-slate-800 tabular-nums">
                      {progress?.assessmentAttempts ?? 0}
                    </p>
                  </div>
                </div>

                <p className="text-xs text-slate-500 leading-relaxed">
                  فَكِّرْ جَيِّدًا قَبْلَ الِاخْتِيَارِ، فَنِسْبَةُ الْإِتْقَانِ تُحْسَبُ مِنَ الْإِجَابَاتِ الصَّحِيحَةِ مِنَ الْمُحَاوَلَةِ الْأُولَى قَبْلَ التَّلْمِيحِ، وَإِذَا أَخْطَأْتَ سَتَجِدُ تَشْجِيعًا وَتَلْمِيحًا يُسَاعِدُكَ دُونَ خَسَارَةِ نُجُومٍ.
                </p>

                <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
                  {savedAssessmentStep > 0 && savedAssessmentStep < assessmentQuestions.length && (
                    <button
                      type="button"
                      onClick={() => startAssessment(savedAssessmentStep)}
                      className="btn-3d w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-600 px-6 py-3.5 font-display text-base font-extrabold text-white shadow-[0_4px_0_#115e59] cursor-pointer"
                    >
                      <Play className="w-4 h-4" />
                      <span>مُتَابَعَةُ التَّحَدِّي ({savedAssessmentStep + 1}/{assessmentQuestions.length})</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => startAssessment(0)}
                    className="btn-3d w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 px-7 py-3.5 font-display text-lg font-extrabold text-slate-950 shadow-[0_4px_0_#b45309] cursor-pointer"
                  >
                    <Award className="w-5 h-5" />
                    <span>{savedAssessmentStep > 0 ? 'بَدْءُ تَحَدٍّ جَدِيدٍ' : 'ابْدَأِ التَّحَدِّي الْآنَ'}</span>
                  </button>
                </div>
              </div>
            )}

            {challengeStage === 'active' && (
              <AdaptiveQuizRunner
                key={`${letter.id}_assess_${challengeNonce}`}
                questions={assessmentQuestions}
                accentHex={letter.accentHex}
                matchChars={letter.matchChars}
                gemName={letter.gemName}
                initialStep={challengeStartStep}
                isGateThemed
                onProgressStep={handleAssessmentStep}
                onComplete={(stats) => void handleAssessmentComplete(stats)}
              />
            )}

            {challengeStage === 'done' && challengeStats && (
              <div className="space-y-4">
                <GameResultCard
                  title={`تَحَدِّي إِتْقَانِ حَرْفِ ${letter.name}`}
                  letter={letter}
                  isAssessment
                  stats={challengeStats}
                  threshold={settings.masteryThreshold}
                  saving={challengeSaving}
                  outcome={challengeOutcome}
                  onReplay={() => startAssessment(0)}
                  onBack={onBackToMap}
                />

                {nextUnlockedLetterId ? (
                  <div className="text-center">
                    <button
                      type="button"
                      onClick={() => {
                        audioEngine.playSfx('step');
                        onSelectLetter(nextUnlockedLetterId);
                      }}
                      className="btn-3d inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-6 py-3 font-display text-base font-extrabold text-white shadow-[0_4px_0_#047857] cursor-pointer"
                    >
                      <span>انْتَقِلْ إِلَى حَرْفِ {LETTERS_MAP[nextUnlockedLetterId].name}</span>
                      <ArrowLeft className="w-5 h-5" />
                    </button>
                  </div>
                ) : (
                  nextSequentialLetterId &&
                  overrides[nextSequentialLetterId]?.unlocked !== false && (
                    <div className="mx-auto max-w-xl rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3 text-center text-sm font-bold text-amber-950">
                      أَحْسَنْتَ الْمُحَاوَلَةَ! أَتْقِنْ حَرْفَ {letter.name} ({settings.masteryThreshold}% أَوْ أَكْثَرَ) لِيُفْتَحَ لَكَ حَرْفُ{' '}
                      {LETTERS_MAP[nextSequentialLetterId].name} تِلْقَائِيًّا.
                    </div>
                  )
                )}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
