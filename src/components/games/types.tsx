import React from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  CloudOff,
  Gem,
  HelpCircle,
  Lightbulb,
  Loader2,
  RotateCcw,
  Star,
} from 'lucide-react';
import type { AttemptAnswerSubmission, GameId, LetterData } from '../../types';
import type { SubmitAttemptOutcome } from '../../services/api';

export interface GameCompletionStats {
  correctCount: number;
  wrongCount: number;
  hintsUsed: number;
  starsEarned: number;
  answers?: AttemptAnswerSubmission[];
}

export interface GameComponentProps {
  letter: LetterData;
  audioMap: Record<string, string>;
  avatarId: string;
  initialStep?: number;
  onProgressStep: (step: number) => void;
  onComplete: (stats: GameCompletionStats) => void;
}

export type ScaffoldState =
  | null
  | { kind: 'correct'; text: string }
  | { kind: 'encourage'; text: string }
  | { kind: 'hint'; text: string }
  | { kind: 'example'; text: string };

export const ScaffoldBanner: React.FC<{ state: ScaffoldState }> = ({ state }) => {
  if (!state) return null;

  const styles = {
    correct: 'border-emerald-300 bg-emerald-50 text-emerald-950',
    encourage: 'border-sky-300 bg-sky-50 text-sky-950',
    hint: 'border-amber-300 bg-amber-50 text-amber-950',
    example: 'border-indigo-300 bg-indigo-50 text-indigo-950',
  }[state.kind];

  const Icon = {
    correct: CheckCircle2,
    encourage: HelpCircle,
    hint: Lightbulb,
    example: Lightbulb,
  }[state.kind];

  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-2xl border-2 px-4 py-3 flex items-start gap-3 text-sm sm:text-base font-bold animate-celebration-pop ${styles}`}
    >
      <Icon className="w-5 h-5 shrink-0 mt-0.5" />
      <p className="leading-relaxed">{state.text}</p>
    </div>
  );
};

interface GameResultCardProps {
  title: string;
  letter?: LetterData;
  isAssessment?: boolean;
  isReview?: boolean;
  stats: GameCompletionStats;
  threshold: number;
  saving: boolean;
  outcome: SubmitAttemptOutcome | null;
  nextGameId?: GameId;
  onReplay: () => void;
  onNextGame?: () => void;
  onBack: () => void;
}

export const GameResultCard: React.FC<GameResultCardProps> = ({
  title,
  letter,
  isAssessment = false,
  isReview = false,
  stats,
  threshold,
  saving,
  outcome,
  nextGameId,
  onReplay,
  onNextGame,
  onBack,
}) => {
  const verifiedRecord = outcome?.record;
  const shownStars = verifiedRecord ? verifiedRecord.starsEarned : stats.starsEarned;
  const shownMastery = verifiedRecord?.masteryPercent;
  const formalMastered =
    (isAssessment || isReview) && shownMastery !== undefined && shownMastery >= threshold;

  return (
    <div className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-7 sm:p-9 text-center shadow-sm animate-celebration-pop">
      <div className="flex justify-center">
        {formalMastered && letter ? (
          <div
            className="w-24 h-24 rounded-3xl flex items-center justify-center text-white shadow-lg"
            style={{ backgroundColor: letter.gemColor }}
          >
            <Gem className="w-12 h-12" />
          </div>
        ) : (
          <div className="w-20 h-20 rounded-3xl bg-amber-100 text-amber-600 flex items-center justify-center">
            <Star className="w-11 h-11 fill-amber-400 text-amber-500" />
          </div>
        )}
      </div>

      <h2 className="mt-5 font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
        {formalMastered
          ? letter
            ? `مُبَارَكٌ! اسْتَعَدْتَ ${letter.gemName}`
            : 'مُبَارَكٌ! أَتْقَنْتَ الْمُرَاجَعَةَ الشَّامِلَةَ'
          : isAssessment || isReview
            ? 'أَحْسَنْتَ الْمُحَاوَلَةَ يَا بَطَلُ!'
            : 'رَائِعٌ! أَكْمَلْتَ التَّحَدِّي بِنَجَاحٍ'}
      </h2>
      <p className="mt-1.5 text-sm font-medium text-slate-600">{title}</p>

      {/* Motivational stars (never deducted) */}
      <div className="mt-5 flex items-center justify-center gap-2" aria-label={`${shownStars} من ٣ نجوم`}>
        {[1, 2, 3].map((n) => (
          <Star
            key={n}
            className={`w-11 h-11 transition-transform ${
              n <= shownStars
                ? 'fill-amber-400 text-amber-500 scale-105'
                : 'text-slate-200'
            }`}
          />
        ))}
      </div>

      {/* Clear separation between motivational stars and verified summative mastery */}
      <div className="mt-6 grid grid-cols-3 gap-3 border-y border-slate-100 py-4 text-center">
        <div>
          <p className="text-xs text-slate-500">إِجَابَاتٌ صَحِيحَةٌ</p>
          <p className="mt-1 font-display text-xl font-extrabold text-emerald-700 tabular-nums">
            {verifiedRecord ? verifiedRecord.correctCount : stats.correctCount}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500">تَلْمِيحَاتٌ</p>
          <p className="mt-1 font-display text-xl font-extrabold text-slate-800 tabular-nums">
            {verifiedRecord ? verifiedRecord.hintsUsed : stats.hintsUsed}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500">
            {isAssessment || isReview ? 'نِسْبَةُ الْإِتْقَانِ' : 'النُّجُومُ'}
          </p>
          <p className="mt-1 font-display text-xl font-extrabold text-teal-800 tabular-nums">
            {isAssessment || isReview
              ? shownMastery !== undefined
                ? `${shownMastery}%`
                : '—'
              : `${shownStars} / 3`}
          </p>
        </div>
      </div>

      {(isAssessment || isReview) && (
        <p className="mt-3 text-xs text-slate-500 leading-relaxed">
          تُحْسَبُ نِسْبَةُ الْإِتْقَانِ التَّقْوِيمِيَّةُ مِنَ الْإِجَابَاتِ الصَّحِيحَةِ مِنَ الْمُحَاوَلَةِ الْأُولَى قَبْلَ التَّلْمِيحِ (مِعْيَارُ الْإِتْقَانِ: {threshold}%).
        </p>
      )}

      {/* Honest save confirmation — NEVER claim teacher received result unless savedToServer === true */}
      <div className="mt-5">
        {saving ? (
          <div className="inline-flex items-center gap-2 rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-700">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>جَارٍ حِفْظُ النَّتِيجَةِ وَالتَّحَقُّقُ مِنْهَا...</span>
          </div>
        ) : outcome?.savedToServer ? (
          <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-bold text-emerald-900">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              {outcome.duplicate
                ? 'هَذِهِ النَّتِيجَةُ مَحْفُوظَةٌ مُسْبَقًا فِي سِجِلِّ الْمُعَلِّمَةِ.'
                : 'تَمَّ حِفْظُ نَتِيجَتِكَ وَظُهُورُهَا فِي لَوْحَةِ الْمُعَلِّمَةِ بِنَجَاحٍ.'}
            </span>
          </div>
        ) : outcome?.queuedOffline ? (
          <div className="inline-flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm font-bold text-amber-950">
            <CloudOff className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              حُفِظَتِ النَّتِيجَةُ مُؤَقَّتًا عَلَى جِهَازِكَ — لَمْ تُرْسَلْ بَعْدُ وَسَتُزَامَنُ تِلْقَائِيًّا عِنْدَ عَوْدَةِ الِاتِّصَالِ.
            </span>
          </div>
        ) : null}
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        {nextGameId && onNextGame && (
          <button
            type="button"
            onClick={onNextGame}
            className="btn-3d inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 px-5 py-3 font-display text-base font-extrabold text-slate-950 shadow-[0_4px_0_#b45309] cursor-pointer whitespace-nowrap"
          >
            <span>التَّحَدِّي التَّالِي</span>
            <ArrowLeft className="w-4 h-4" />
          </button>
        )}

        <button
          type="button"
          onClick={onReplay}
          className="btn-3d inline-flex items-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-600 px-5 py-3 font-display text-base font-bold text-white shadow-[0_4px_0_#115e59] cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="w-4 h-4" />
          <span>الْعَبْ مَرَّةً أُخْرَى</span>
        </button>

        <button
          type="button"
          onClick={onBack}
          className="rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-5 py-3 text-sm font-bold text-slate-700 cursor-pointer whitespace-nowrap"
        >
          عَوْدَةٌ
        </button>
      </div>
    </div>
  );
};

export function createAttemptId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `att_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function shuffleArray<T>(list: T[]): T[] {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
