import React, { useCallback, useRef, useState } from 'react';
import { ArrowRight, Play, RotateCcw } from 'lucide-react';
import { ALL_GAMES } from '../../data/units';
import type { GameId, LetterData } from '../../types';
import { saveStudentDraft, type SubmitAttemptOutcome, submitStudentAttempt } from '../../services/api';
import { audioEngine } from '../../utils/audio';
import { MagicPenGame, MasteryGateGame, PlatformerGame } from './CanvasAndMasteryGames';
import { LetterMazeGame, WordGardenGame, WordRocketGame, WordShopGame } from './ReadingAndWorldGames';
import { MissingBridgeGame, SoundIslandGame, SyllableFactoryGame, WordBasketsGame } from './SoundAndBuildGames';
import { BubblesGame, DetectiveGame, GemMineGame, LetterTrainGame } from './VisualGames';
import { createAttemptId, type GameCompletionStats, GameResultCard } from './types';

interface GameLauncherProps {
  studentId: string;
  avatarId: string;
  letter: LetterData;
  audioMap: Record<string, string>;
  gameId: GameId;
  threshold: number;
  savedDraftStep?: number;
  nextGameId?: GameId;
  onResultSynced: (outcome: SubmitAttemptOutcome) => void;
  onSelectGame: (gameId: GameId) => void;
  onExit: () => void;
}

export const GameLauncher: React.FC<GameLauncherProps> = ({
  studentId,
  avatarId,
  letter,
  audioMap,
  gameId,
  threshold,
  savedDraftStep = 0,
  nextGameId,
  onResultSynced,
  onSelectGame,
  onExit,
}) => {
  const meta = ALL_GAMES.find((g) => g.id === gameId) ?? ALL_GAMES[0];
  const draftKey = `${letter.id}:${gameId}`;
  const [runNonce, setRunNonce] = useState(0);
  const [startStep, setStartStep] = useState<number>(savedDraftStep > 0 ? -1 : 0);
  const [completedStats, setCompletedStats] = useState<GameCompletionStats | null>(null);
  const [saving, setSaving] = useState(false);
  const [outcome, setOutcome] = useState<SubmitAttemptOutcome | null>(null);
  const attemptIdRef = useRef<string>(createAttemptId());
  const submittedRef = useRef(false);

  const handleProgressStep = useCallback(
    (step: number) => {
      void saveStudentDraft(draftKey, step, false);
    },
    [draftKey],
  );

  const handleComplete = useCallback(
    async (stats: GameCompletionStats) => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      setCompletedStats(stats);
      setSaving(true);
      audioEngine.playSfx('victory');

      const res = await submitStudentAttempt({
        attemptId: attemptIdRef.current,
        studentId,
        adventureId: letter.id,
        mode: 'game',
        gameId,
        challengeName: meta.title,
        completedAt: new Date().toISOString(),
        answers: stats.answers ?? [],
        correctCount: stats.correctCount,
        wrongCount: stats.wrongCount,
        hintsUsed: stats.hintsUsed,
        starsRequested: stats.starsEarned,
      });

      setSaving(false);
      setOutcome(res);
      onResultSynced(res);
    },
    [studentId, letter.id, gameId, meta.title, onResultSynced],
  );

  const handleReplay = () => {
    audioEngine.playSfx('start');
    attemptIdRef.current = createAttemptId();
    submittedRef.current = false;
    setCompletedStats(null);
    setOutcome(null);
    setStartStep(0);
    setRunNonce((n) => n + 1);
  };

  const renderGame = () => {
    const props = {
      letter,
      audioMap,
      avatarId,
      initialStep: Math.max(0, startStep),
      onProgressStep: handleProgressStep,
      onComplete: (stats: GameCompletionStats) => void handleComplete(stats),
    };
    switch (gameId) {
      case 'bubbles': return <BubblesGame key={runNonce} {...props} />;
      case 'gem_mine': return <GemMineGame key={runNonce} {...props} />;
      case 'letter_train': return <LetterTrainGame key={runNonce} {...props} />;
      case 'sound_island': return <SoundIslandGame key={runNonce} {...props} />;
      case 'syllable_factory': return <SyllableFactoryGame key={runNonce} {...props} />;
      case 'detective': return <DetectiveGame key={runNonce} {...props} />;
      case 'word_baskets': return <WordBasketsGame key={runNonce} {...props} />;
      case 'missing_bridge': return <MissingBridgeGame key={runNonce} {...props} />;
      case 'word_rocket': return <WordRocketGame key={runNonce} {...props} />;
      case 'letter_maze': return <LetterMazeGame key={runNonce} {...props} />;
      case 'word_garden': return <WordGardenGame key={runNonce} {...props} />;
      case 'word_shop': return <WordShopGame key={runNonce} {...props} />;
      case 'magic_pen': return <MagicPenGame key={runNonce} {...props} />;
      case 'platformer': return <PlatformerGame key={runNonce} {...props} />;
      case 'mastery_gate': return <MasteryGateGame key={runNonce} {...props} />;
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              audioEngine.stopSpeech();
              audioEngine.playSfx('click');
              onExit();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3.5 py-2 text-sm font-bold text-slate-700 cursor-pointer whitespace-nowrap"
          >
            <ArrowRight className="w-4 h-4" />
            <span>جَمِيعُ الْأَلْعَابِ</span>
          </button>
          <div>
            <h2 className="font-display text-lg sm:text-xl font-extrabold text-slate-900">
              {meta.title}
            </h2>
            <p className="text-xs text-slate-500">{meta.shortGoal}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleReplay}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>إِعَادَةٌ</span>
        </button>
      </div>

      {startStep === -1 ? (
        <div className="mx-auto max-w-md rounded-3xl border border-slate-200 bg-white p-7 text-center space-y-4">
          <h3 className="font-display text-xl font-extrabold text-slate-900">
            لَدَيْكَ تَقَدُّمٌ مَحْفُوظٌ فِي هَذِهِ اللُّعْبَةِ
          </h3>
          <p className="text-sm text-slate-600">
            هَلْ تُرِيدُ الْمُتَابَعَةَ مِنْ حَيْثُ تَوَقَّفْتَ أَمِ الْبَدْءَ مِنْ جَدِيدٍ؟
          </p>
          <div className="flex flex-col sm:flex-row justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => setStartStep(savedDraftStep)}
              className="btn-3d inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 text-white px-5 py-3 font-display font-bold shadow-[0_3px_0_#115e59] cursor-pointer"
            >
              <Play className="w-4 h-4" />
              <span>مُتَابَعَةٌ</span>
            </button>
            <button
              type="button"
              onClick={() => {
                void saveStudentDraft(draftKey, 0, true);
                setStartStep(0);
              }}
              className="rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-bold text-slate-700 cursor-pointer"
            >
              بَدْءٌ مِنْ جَدِيدٍ
            </button>
          </div>
        </div>
      ) : completedStats ? (
        <GameResultCard
          title={`${meta.title} — ${letter.name}`}
          letter={letter}
          stats={completedStats}
          threshold={threshold}
          saving={saving}
          outcome={outcome}
          nextGameId={nextGameId}
          onReplay={handleReplay}
          onNextGame={nextGameId ? () => onSelectGame(nextGameId) : undefined}
          onBack={onExit}
        />
      ) : (
        renderGame()
      )}
    </div>
  );
};
