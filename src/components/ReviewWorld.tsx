import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Play, Sparkles, Star, Volume2, VolumeX } from 'lucide-react';
import { LETTERS_MAP } from '../data/letters/index';
import { buildUnitReviewAssessment } from '../data/questionBuilder';
import { UNITS } from '../data/units';
import { submitStudentAttempt, type SubmitAttemptOutcome } from '../services/api';
import type { AppSettings, LetterId, LetterOverride, ReviewId, StudentProfile } from '../types';
import { toArabicDigits } from '../utils/arabic';
import { audioEngine } from '../utils/audio';
import { UNIT_IMAGES } from '../utils/mediaAssets';
import { AdaptiveQuizRunner } from './games/CanvasAndMasteryGames';
import { createAttemptId, type GameCompletionStats, GameResultCard } from './games/types';

interface ReviewWorldProps {
  reviewId: ReviewId;
  student: StudentProfile;
  settings: AppSettings;
  overrides: Partial<Record<LetterId, LetterOverride>>;
  sfxMuted: boolean;
  onToggleSfx: () => void;
  onResultSynced: (outcome: SubmitAttemptOutcome) => void;
  onBackToMap: () => void;
}

export const ReviewWorld: React.FC<ReviewWorldProps> = ({
  reviewId,
  student,
  settings,
  overrides,
  sfxMuted,
  onToggleSfx,
  onResultSynced,
  onBackToMap,
}) => {
  const unit = useMemo(
    () => UNITS.find((u) => u.reviewId === reviewId) ?? UNITS[0],
    [reviewId],
  );
  const questions = useMemo(
    () => buildUnitReviewAssessment(reviewId, overrides),
    [reviewId, overrides],
  );
  const allUnitMatchChars = useMemo(
    () => unit.letterIds.flatMap((lid) => LETTERS_MAP[lid].matchChars),
    [unit.letterIds],
  );
  const prior = student.completedReviews[reviewId];

  const [stage, setStage] = useState<'intro' | 'active' | 'done'>('intro');
  const [nonce, setNonce] = useState(0);
  const [stats, setStats] = useState<GameCompletionStats | null>(null);
  const [saving, setSaving] = useState(false);
  const [outcome, setOutcome] = useState<SubmitAttemptOutcome | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const attemptIdRef = useRef(createAttemptId());
  const submittedRef = useRef(false);

  useEffect(() => {
    setStage('intro');
    setStats(null);
    setOutcome(null);
    submittedRef.current = false;
    attemptIdRef.current = createAttemptId();
    return () => audioEngine.stopSpeech();
  }, [reviewId]);

  const startReview = () => {
    audioEngine.playSfx('start');
    attemptIdRef.current = createAttemptId();
    submittedRef.current = false;
    setStats(null);
    setOutcome(null);
    setNonce((n) => n + 1);
    setStage('active');
  };

  const handleComplete = useCallback(
    async (completion: GameCompletionStats) => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      setStats(completion);
      setStage('done');
      setSaving(true);
      audioEngine.playSfx('victory');

      const res = await submitStudentAttempt({
        attemptId: attemptIdRef.current,
        studentId: student.id,
        adventureId: reviewId,
        mode: 'review',
        challengeName: `المراجعة الشاملة — ${unit.title}`,
        completedAt: new Date().toISOString(),
        answers: completion.answers ?? [],
        correctCount: completion.correctCount,
        wrongCount: completion.wrongCount,
        hintsUsed: completion.hintsUsed,
        starsRequested: completion.starsEarned,
      });

      setSaving(false);
      setOutcome(res);
      onResultSynced(res);
    },
    [onResultSynced, reviewId, student.id, unit.title],
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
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

          <h1 className="font-display text-base sm:text-lg font-extrabold text-slate-900 truncate">
            الْمُرَاجَعَةُ الشَّامِلَةُ — {unit.title}
          </h1>

          <button
            type="button"
            onClick={onToggleSfx}
            aria-label={sfxMuted ? 'تشغيل الصوت' : 'كتم الصوت'}
            className="w-10 h-10 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer shrink-0"
          >
            {sfxMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 sm:px-6 py-8">
        {stage === 'intro' && (
          <div className="mx-auto max-w-2xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            {!imgFailed && (
              <div className="h-44 w-full bg-sky-100 overflow-hidden">
                <img
                  src={UNIT_IMAGES[unit.id]}
                  alt={unit.worldSubtitle}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            <div className="p-6 sm:p-8 text-center space-y-5">
              <div
                className="mx-auto w-14 h-14 rounded-2xl flex items-center justify-center text-white"
                style={{ backgroundColor: unit.gemColor }}
              >
                <Sparkles className="w-7 h-7" />
              </div>

              <div>
                <p className="text-xs font-bold text-slate-500">{unit.worldSubtitle}</p>
                <h2 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
                  مُغَامَرَةُ الْمُرَاجَعَةِ الشَّامِلَةِ
                </h2>
                <p className="mt-2 text-sm sm:text-base text-slate-600 leading-relaxed">
                  {toArabicDigits(questions.length)} أَسْئِلَةٍ مُتَنَوِّعَةٍ تَجْمَعُ حُرُوفَ {unit.title}:
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3">
                {unit.letterIds.map((lid) => {
                  const l = LETTERS_MAP[lid];
                  return (
                    <div
                      key={lid}
                      className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 flex items-center gap-2"
                    >
                      <span
                        className="w-9 h-9 rounded-xl flex items-center justify-center font-display text-xl font-extrabold text-white"
                        style={{ backgroundColor: l.accentHex }}
                      >
                        {l.isolated}
                      </span>
                      <span className="font-display text-sm font-bold text-slate-800">{l.name}</span>
                    </div>
                  );
                })}
              </div>

              {prior && (
                <div className="inline-flex items-center gap-3 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2 text-sm font-bold text-emerald-900 tabular-nums">
                  <Star className="w-4 h-4 fill-amber-400 text-amber-500" />
                  <span>أَفْضَلُ إِتْقَانٍ سَابِقٍ: {prior.bestMastery}% · {prior.stars} / 3 نُجُومٍ</span>
                </div>
              )}

              <div className="pt-2">
                <button
                  type="button"
                  onClick={startReview}
                  className="btn-3d inline-flex items-center gap-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 px-8 py-3.5 font-display text-lg font-extrabold text-slate-950 shadow-[0_4px_0_#b45309] cursor-pointer"
                >
                  <Play className="w-5 h-5" />
                  <span>{prior ? 'إِعَادَةُ الْمُرَاجَعَةِ' : 'ابْدَأِ الْمُرَاجَعَةَ الشَّامِلَةَ'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {stage === 'active' && (
          <AdaptiveQuizRunner
            key={`${reviewId}_${nonce}`}
            questions={questions}
            accentHex={unit.gemColor}
            matchChars={allUnitMatchChars}
            gemName={`بَوَّابَةَ ${unit.title}`}
            isGateThemed
            onComplete={(c) => void handleComplete(c)}
          />
        )}

        {stage === 'done' && stats && (
          <GameResultCard
            title={`الْمُرَاجَعَةُ الشَّامِلَةُ — ${unit.title}`}
            isReview
            stats={stats}
            threshold={settings.masteryThreshold}
            saving={saving}
            outcome={outcome}
            onReplay={startReview}
            onBack={onBackToMap}
          />
        )}
      </main>
    </div>
  );
};
