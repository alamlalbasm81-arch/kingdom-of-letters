import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Flower2,
  Gem,
  Lock,
  Rocket,
  ShoppingBag,
  Volume2,
} from 'lucide-react';
import { audioEngine } from '../../utils/audio';
import { OmaniAvatar } from '../OmaniAvatar';
import { WordIllustration } from '../WordIllustration';
import { type GameComponentProps, ScaffoldBanner, type ScaffoldState, shuffleArray } from './types';

/* ============================================================================
   Game 9: صَارُوخُ الْقَارِئِ الْمُبْدِعِ (Creative Reader Rocket)
   ============================================================================ */
export const WordRocketGame: React.FC<GameComponentProps> = ({
  letter,
  audioMap,
  initialStep = 0,
  onProgressStep,
  onComplete,
}) => {
  const rounds = useMemo(() => shuffleArray(letter.words).slice(0, 5), [letter]);
  const [step, setStep] = useState(Math.min(initialStep, Math.max(0, rounds.length - 1)));
  const [wrongCount, setWrongCount] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [tries, setTries] = useState(0);
  const [locked, setLocked] = useState(false);
  const [feedback, setFeedback] = useState<ScaffoldState>(null);

  const target = rounds[step];
  const options = useMemo(() => {
    const others = shuffleArray(letter.words.filter((w) => w.id !== target.id)).slice(0, 3);
    return shuffleArray([target, ...others]);
  }, [letter, target]);

  const fuelPct = Math.round(((step + (locked ? 1 : 0)) / rounds.length) * 100);

  const handlePick = (wordId: string) => {
    if (locked) return;
    if (wordId === target.id) {
      setLocked(true);
      audioEngine.playSfx('correct');
      setFeedback({ kind: 'correct', text: `زَادَ وَقُودُ الصَّارُوخِ! «${target.word}».` });
      window.setTimeout(() => {
        if (step + 1 >= rounds.length) {
          onComplete({
            correctCount: rounds.length,
            wrongCount,
            hintsUsed,
            starsEarned: wrongCount <= 1 ? 3 : wrongCount <= 3 ? 2 : 1,
          });
        } else {
          const next = step + 1;
          setStep(next);
          onProgressStep(next);
          setTries(0);
          setLocked(false);
          setFeedback(null);
        }
      }, 750);
    } else {
      const nextW = wrongCount + 1;
      const nextT = tries + 1;
      setWrongCount(nextW);
      setTries(nextT);
      audioEngine.playSfx('retry');
      if (nextT === 1) {
        setFeedback({ kind: 'encourage', text: 'اقْرَأِ الْبِطَاقَاتِ بِهُدُوءٍ وَاخْتَرِ الْكَلِمَةَ الْمُنَاسِبَةَ.' });
      } else if (nextT === 2) {
        setHintsUsed((h) => h + 1);
        setFeedback({ kind: 'hint', text: `تَلْمِيحٌ: تَبْدَأُ الْكَلِمَةُ بِالْمَقْطَعِ «${target.syllables[0]}».` });
      } else {
        setFeedback({ kind: 'example', text: `الْكَلِمَةُ الصَّحِيحَةُ هِيَ «${target.word}».` });
      }
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-3xl bg-gradient-to-b from-slate-900 via-blue-950 to-sky-900 text-white p-6 sm:p-7 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
        {/* Launch shaft visual */}
        <div className="md:col-span-4 flex flex-col items-center justify-between h-64 rounded-2xl bg-white/5 border border-white/10 p-4 relative overflow-hidden">
          <div className="w-12 h-12 rounded-full bg-amber-300 shadow-[0_0_24px_rgba(252,211,77,0.75)] flex items-center justify-center text-slate-900 font-display font-extrabold">
            {letter.isolated}
          </div>
          <div
            className="transition-transform duration-500 flex flex-col items-center"
            style={{ transform: `translateY(${-((fuelPct / 100) * 115)}px)` }}
          >
            <Rocket className="w-12 h-12 text-amber-400 -rotate-45" />
          </div>
          <div className="w-full space-y-1">
            <div className="flex justify-between text-xs font-bold text-sky-200 tabular-nums">
              <span>الْوَقُودُ</span>
              <span>{fuelPct}%</span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-white/15 overflow-hidden">
              <div className="h-full bg-amber-400 transition-all duration-500" style={{ width: `${fuelPct}%` }} />
            </div>
          </div>
        </div>

        {/* Reading cards */}
        <div className="md:col-span-8 flex flex-col items-center gap-5 text-center">
          <WordIllustration icon={target.icon} alt={target.word} customImageUrl={target.customImageUrl} size="xl" />
          <button
            type="button"
            onClick={() => void audioEngine.speak(target.word, audioMap[`word_${target.id}`])}
            className="inline-flex items-center gap-2 rounded-xl bg-white/15 hover:bg-white/25 px-4 py-2 text-sm font-bold text-white cursor-pointer"
          >
            <Volume2 className="w-4 h-4" />
            <span>اسْتَمِعْ لِلْكَلِمَةِ</span>
          </button>

          <div className="w-full grid grid-cols-2 gap-3">
            {options.map((opt) => {
              const cue = tries >= 3 && opt.id === target.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={locked}
                  onClick={() => handlePick(opt.id)}
                  className={`btn-3d rounded-2xl border-2 py-4 px-3 font-display text-2xl sm:text-3xl font-extrabold arabic-reading cursor-pointer ${
                    cue
                      ? 'border-amber-400 bg-amber-100 text-slate-950 ring-4 ring-amber-300'
                      : 'border-white/20 bg-white text-slate-900 hover:bg-sky-50 shadow-[0_4px_0_#1e3a8a]'
                  }`}
                >
                  {opt.word}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <ScaffoldBanner state={feedback} />
    </div>
  );
};

/* ============================================================================
   Game 10: مَتَاهَةُ الْحُرُوفِ (No-Timer Isometric Letter Maze)
   ============================================================================ */
// 5x5 grid: 0 = path, 1 = hedge wall, 2/3/4 = locked reading gates, 9 = gem chest goal
const MAZE_GRID = [
  [0, 0, 2, 0, 1],
  [1, 0, 1, 0, 1],
  [1, 0, 0, 3, 0],
  [1, 1, 1, 1, 0],
  [1, 9, 4, 0, 0],
];

export const LetterMazeGame: React.FC<GameComponentProps> = ({ letter, avatarId, onComplete }) => {
  const [pos, setPos] = useState({ r: 0, c: 0 });
  const [openedGates, setOpenedGates] = useState<number[]>([]);
  const [activeGate, setActiveGate] = useState<{ code: number; r: number; c: number } | null>(null);
  const [wrongCount, setWrongCount] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [feedback, setFeedback] = useState<ScaffoldState>(null);

  const gateQuestions = useMemo(() => {
    const s0 = letter.sounds[0];
    const s1 = letter.sounds[3] ?? letter.sounds[1];
    const w0 = letter.words[0];
    return {
      2: {
        prompt: `افْتَحِ الْبَوَّابَةَ الْأُولَى: اخْتَرْ حَرْفَ ${letter.name}`,
        options: shuffleArray([letter.isolated, ...letter.distractorPool.slice(0, 2)]),
        answer: letter.isolated,
        hint: letter.orthographyNote,
      },
      3: {
        prompt: `افْتَحِ الْبَوَّابَةَ الثَّانِيَةَ: اخْتَرِ الْمَقْطَعَ «${s1.label}»`,
        options: shuffleArray([s1.display, s0.display, letter.sounds[2]?.display ?? letter.isolated]),
        answer: s1.display,
        hint: s1.vowelMarkName,
      },
      4: {
        prompt: `افْتَحْ بَوَّابَةَ الْكَنْزِ: اخْتَرِ الْكَلِمَةَ الْمُطَابِقَةَ`,
        icon: w0.icon,
        options: shuffleArray(letter.words.slice(0, 3).map((w) => w.word)),
        answer: w0.word,
        hint: `تَبْدَأُ بِـ «${w0.syllables[0]}».`,
      },
    } as Record<number, { prompt: string; icon?: string; options: string[]; answer: string; hint: string }>;
  }, [letter]);

  const tryMove = (dr: number, dc: number) => {
    if (activeGate) return;
    const nr = pos.r + dr;
    const nc = pos.c + dc;
    if (nr < 0 || nr >= 5 || nc < 0 || nc >= 5) return;
    const cell = MAZE_GRID[nr][nc];
    if (cell === 1) return;

    if ((cell === 2 || cell === 3 || cell === 4) && !openedGates.includes(cell)) {
      audioEngine.playSfx('click');
      setActiveGate({ code: cell, r: nr, c: nc });
      return;
    }

    audioEngine.playSfx('step');
    setPos({ r: nr, c: nc });
    if (cell === 9) {
      audioEngine.playSfx('gem');
      setFeedback({ kind: 'correct', text: 'وَصَلْتَ إِلَى كَنْزِ الْمَتَاهَةِ!' });
      window.setTimeout(() => {
        onComplete({
          correctCount: 3,
          wrongCount,
          hintsUsed,
          starsEarned: wrongCount === 0 ? 3 : wrongCount <= 2 ? 2 : 1,
        });
      }, 650);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' || e.key === 'w') { e.preventDefault(); tryMove(-1, 0); }
      if (e.key === 'ArrowDown' || e.key === 's') { e.preventDefault(); tryMove(1, 0); }
      // RTL grid renders col 0 on the RIGHT
      if (e.key === 'ArrowLeft' || e.key === 'a') { e.preventDefault(); tryMove(0, 1); }
      if (e.key === 'ArrowRight' || e.key === 'd') { e.preventDefault(); tryMove(0, -1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const answerGate = (opt: string) => {
    if (!activeGate) return;
    const q = gateQuestions[activeGate.code];
    if (opt === q.answer) {
      audioEngine.playSfx('chest');
      setOpenedGates((prev) => [...prev, activeGate.code]);
      setPos({ r: activeGate.r, c: activeGate.c });
      setActiveGate(null);
      setFeedback({ kind: 'correct', text: 'فُتِحَتِ الْبَوَّابَةُ! وَاصِلِ السَّيْرَ نَحْوَ الْجَوْهَرَةِ.' });
    } else {
      setWrongCount((w) => w + 1);
      setHintsUsed((h) => h + 1);
      audioEngine.playSfx('retry');
      setFeedback({ kind: 'hint', text: `تَلْمِيحٌ: ${q.hint}` });
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-3xl border border-teal-200 bg-gradient-to-b from-teal-50 to-emerald-100 p-6 flex flex-col lg:flex-row items-center justify-center gap-8">
        {/* Stylized tilted 3D-feel hedge maze */}
        <div
          dir="rtl"
          className="grid grid-cols-5 gap-2 p-3 rounded-2xl bg-emerald-900 shadow-[0_12px_28px_rgba(6,78,59,0.28)]"
          style={{ transform: 'perspective(720px) rotateX(10deg)' }}
        >
          {MAZE_GRID.map((row, r) =>
            row.map((cell, c) => {
              const isHero = pos.r === r && pos.c === c;
              const isLockedGate = (cell === 2 || cell === 3 || cell === 4) && !openedGates.includes(cell);
              const isGoal = cell === 9;
              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  disabled={cell === 1}
                  onClick={() => {
                    const dr = r - pos.r;
                    const dc = c - pos.c;
                    if (Math.abs(dr) + Math.abs(dc) === 1) tryMove(dr, dc);
                  }}
                  aria-label={isGoal ? 'الجوهرة' : isLockedGate ? 'بوابة مقفلة' : cell === 1 ? 'جدار' : 'طريق'}
                  className={`w-13 h-13 sm:w-15 sm:h-15 rounded-xl flex items-center justify-center transition-all ${
                    cell === 1
                      ? 'bg-emerald-700 shadow-[inset_0_-5px_0_#064e3b] cursor-default'
                      : isGoal
                        ? 'bg-amber-300 shadow-[inset_0_-4px_0_#b45309] cursor-pointer'
                        : isLockedGate
                          ? 'bg-amber-600 text-white shadow-[inset_0_-4px_0_#78350f] cursor-pointer'
                          : 'bg-amber-50 hover:bg-amber-100 shadow-[inset_0_-3px_0_#d6d3d1] cursor-pointer'
                  }`}
                >
                  {isHero ? (
                    <OmaniAvatar avatarId={avatarId} size={42} />
                  ) : isGoal ? (
                    <Gem className="w-7 h-7" style={{ color: letter.gemColor }} />
                  ) : isLockedGate ? (
                    <Lock className="w-6 h-6" />
                  ) : null}
                </button>
              );
            }),
          )}
        </div>

        {/* Directional controls + gate quiz card */}
        <div className="w-full max-w-xs flex flex-col items-center gap-4">
          {activeGate ? (
            <div className="w-full rounded-2xl border-2 border-amber-400 bg-white p-5 text-center space-y-4 animate-celebration-pop">
              <p className="font-display text-base font-extrabold text-slate-900">
                {gateQuestions[activeGate.code].prompt}
              </p>
              {gateQuestions[activeGate.code].icon && (
                <div className="flex justify-center">
                  <WordIllustration icon={gateQuestions[activeGate.code].icon!} size="md" />
                </div>
              )}
              <div className="grid grid-cols-1 gap-2.5">
                {gateQuestions[activeGate.code].options.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => answerGate(opt)}
                    className="btn-3d rounded-xl border-2 border-teal-200 bg-teal-50 hover:bg-teal-100 py-2.5 font-display text-2xl font-extrabold text-slate-900 cursor-pointer"
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <p className="text-sm font-bold text-teal-950 text-center">
                حَرِّكِ الْبَطَلَ بِالْأَسْهُمِ أَوْ بِالضَّغْطِ عَلَى الْمُرَبَّعِ الْمُجَاوِرِ لَا يُوجَدُ وَقْتٌ مُحَدَّدٌ.
              </p>
              <div className="grid grid-cols-3 gap-2" dir="ltr">
                <div />
                <button
                  type="button"
                  onClick={() => tryMove(-1, 0)}
                  aria-label="أعلى"
                  className="btn-3d w-14 h-14 rounded-2xl bg-white border-2 border-teal-300 flex items-center justify-center text-teal-900 shadow-[0_4px_0_#0f766e] cursor-pointer"
                >
                  <ArrowUp className="w-6 h-6" />
                </button>
                <div />
                <button
                  type="button"
                  onClick={() => tryMove(0, 1)}
                  aria-label="يسار"
                  className="btn-3d w-14 h-14 rounded-2xl bg-white border-2 border-teal-300 flex items-center justify-center text-teal-900 shadow-[0_4px_0_#0f766e] cursor-pointer"
                >
                  <ArrowLeft className="w-6 h-6" />
                </button>
                <button
                  type="button"
                  onClick={() => tryMove(1, 0)}
                  aria-label="أسفل"
                  className="btn-3d w-14 h-14 rounded-2xl bg-white border-2 border-teal-300 flex items-center justify-center text-teal-900 shadow-[0_4px_0_#0f766e] cursor-pointer"
                >
                  <ArrowDown className="w-6 h-6" />
                </button>
                <button
                  type="button"
                  onClick={() => tryMove(0, -1)}
                  aria-label="يمين"
                  className="btn-3d w-14 h-14 rounded-2xl bg-white border-2 border-teal-300 flex items-center justify-center text-teal-900 shadow-[0_4px_0_#0f766e] cursor-pointer"
                >
                  <ArrowRight className="w-6 h-6" />
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      <ScaffoldBanner state={feedback} />
    </div>
  );
};

/* ============================================================================
   Game 11: حَدِيقَةُ الْكَلِمَاتِ (Blooming Word Garden)
   ============================================================================ */
export const WordGardenGame: React.FC<GameComponentProps> = ({
  letter,
  audioMap,
  initialStep = 0,
  onProgressStep,
  onComplete,
}) => {
  const rounds = useMemo(() => letter.words.slice(0, 4), [letter]);
  const [step, setStep] = useState(Math.min(initialStep, Math.max(0, rounds.length - 1)));
  const [planted, setPlanted] = useState<number[]>([]);
  const [bloomed, setBloomed] = useState<string[]>([]);
  const [wrongCount, setWrongCount] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [feedback, setFeedback] = useState<ScaffoldState>(null);

  const current = rounds[step];
  const seeds = useMemo(
    () => shuffleArray(current.syllables.map((s, idx) => ({ s, idx }))),
    [current],
  );

  const plantSeed = (idx: number) => {
    if (planted.includes(idx)) return;
    const expected = planted.length;
    if (idx === expected) {
      const next = [...planted, idx];
      setPlanted(next);
      audioEngine.playSfx('step');
      if (next.length === current.syllables.length) {
        const nextBloomed = [...bloomed, current.word];
        setBloomed(nextBloomed);
        audioEngine.playSfx('correct');
        void audioEngine.speak(current.word, audioMap[`word_${current.id}`]);
        setFeedback({ kind: 'correct', text: `أَزْهَرَتْ شَتْلَةُ «${current.word}»!` });
        window.setTimeout(() => {
          if (step + 1 >= rounds.length) {
            onComplete({
              correctCount: rounds.length,
              wrongCount,
              hintsUsed,
              starsEarned: wrongCount <= 1 ? 3 : wrongCount <= 3 ? 2 : 1,
            });
          } else {
            const ns = step + 1;
            setStep(ns);
            onProgressStep(ns);
            setPlanted([]);
            setFeedback(null);
          }
        }, 900);
      }
    } else {
      setWrongCount((w) => w + 1);
      setHintsUsed((h) => h + 1);
      audioEngine.playSfx('retry');
      setFeedback({ kind: 'hint', text: `ازْرَعِ الْبَذْرَةَ «${current.syllables[expected]}» أَوَّلًا.` });
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-3xl border border-green-200 bg-gradient-to-b from-sky-100 via-emerald-50 to-green-200 p-6 sm:p-7 space-y-6 text-center">
        {/* Bloomed flowers bed */}
        <div className="flex items-end justify-center gap-5 min-h-[78px]">
          {rounds.map((r, i) => {
            const hasFlower = i < bloomed.length;
            return (
              <div key={r.id} className="flex flex-col items-center gap-1">
                {hasFlower ? (
                  <div className="flex flex-col items-center animate-celebration-pop">
                    <Flower2 className="w-10 h-10 text-rose-500" />
                    <span className="text-xs font-bold text-green-950 arabic-reading">{r.word}</span>
                  </div>
                ) : (
                  <div className="w-8 h-8 rounded-full border-2 border-dashed border-green-500/50" />
                )}
                <div className="w-12 h-5 rounded-b-xl bg-amber-700" />
              </div>
            );
          })}
        </div>

        <div className="rounded-2xl bg-white border border-green-100 p-5 flex flex-col items-center gap-3">
          <WordIllustration icon={current.icon} alt={current.word} size="lg" />
          <p className="text-sm font-bold text-green-900">
            ازْرَعِ الْبُذُورَ بِالتَّرْتِيبِ لِتَنْمُوَ زَهْرَةُ الْكَلِمَةِ
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {current.syllables.map((s, i) => (
              <div
                key={i}
                className={`min-w-[78px] h-14 rounded-xl border-2 px-3 flex items-center justify-center font-display text-2xl font-extrabold arabic-reading ${
                  i < planted.length
                    ? 'border-green-500 bg-green-50 text-green-900'
                    : 'border-dashed border-amber-400 bg-amber-50/60 text-amber-400'
                }`}
              >
                {i < planted.length ? s : '؟'}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap justify-center gap-3 pt-2">
            {seeds.map((sd) => {
              const used = planted.includes(sd.idx);
              return (
                <button
                  key={sd.idx}
                  type="button"
                  disabled={used}
                  onClick={() => plantSeed(sd.idx)}
                  className={`btn-3d rounded-full px-6 py-3 font-display text-2xl font-extrabold arabic-reading cursor-pointer ${
                    used
                      ? 'opacity-25 bg-slate-200 text-slate-500 cursor-default'
                      : 'bg-green-600 hover:bg-green-500 text-white shadow-[0_4px_0_#166534]'
                  }`}
                >
                  {sd.s}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <ScaffoldBanner state={feedback} />
    </div>
  );
};

/* ============================================================================
   Game 12: مَتْجَرُ الْكَلِمَاتِ (Word Market Stall — Pick Product + Card)
   ============================================================================ */
export const WordShopGame: React.FC<GameComponentProps> = ({
  letter,
  audioMap,
  initialStep = 0,
  onProgressStep,
  onComplete,
}) => {
  const shelf = useMemo(() => letter.words.slice(0, 4), [letter]);
  const [step, setStep] = useState(Math.min(initialStep, Math.max(0, shelf.length - 1)));
  const [phase, setPhase] = useState<'item' | 'card'>('item');
  const [wrongCount, setWrongCount] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [feedback, setFeedback] = useState<ScaffoldState>(null);

  const order = shelf[step];
  const cardOrder = useMemo(() => shuffleArray(shelf), [shelf, step]);

  useEffect(() => {
    void audioEngine.speak(`أُرِيدُ شِرَاءَ ${order.word}`, audioMap[`word_${order.id}`]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const handlePickItem = (id: string) => {
    if (phase !== 'item') return;
    if (id === order.id) {
      audioEngine.playSfx('star');
      setPhase('card');
      setFeedback({ kind: 'correct', text: 'أَحْسَنْتَ! الْآنَ اخْتَرْ بِطَاقَةَ الِاسْمِ الْمُطَابِقَةَ لِلْمُنْتَجِ.' });
    } else {
      setWrongCount((w) => w + 1);
      setHintsUsed((h) => h + 1);
      audioEngine.playSfx('retry');
      setFeedback({ kind: 'hint', text: `الْمَطْلُوبُ هُوَ: «${order.word}».` });
    }
  };

  const handlePickCard = (id: string) => {
    if (phase !== 'card') return;
    if (id === order.id) {
      audioEngine.playSfx('correct');
      setFeedback({ kind: 'correct', text: `شُكْرًا لَكَ! سَلَّمْتَ طَلَبَ «${order.word}» بِنَجَاحٍ.` });
      window.setTimeout(() => {
        if (step + 1 >= shelf.length) {
          onComplete({
            correctCount: shelf.length,
            wrongCount,
            hintsUsed,
            starsEarned: wrongCount <= 1 ? 3 : wrongCount <= 3 ? 2 : 1,
          });
        } else {
          const ns = step + 1;
          setStep(ns);
          onProgressStep(ns);
          setPhase('item');
          setFeedback(null);
        }
      }, 750);
    } else {
      setWrongCount((w) => w + 1);
      setHintsUsed((h) => h + 1);
      audioEngine.playSfx('retry');
      setFeedback({ kind: 'hint', text: `تَلْمِيحٌ: تَبْدَأُ الْبِطَاقَةُ بِـ «${order.syllables[0]}».` });
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-3xl border border-orange-200 bg-gradient-to-b from-orange-50 to-amber-50 p-6 space-y-6">
        <div className="rounded-2xl bg-white border border-orange-200 p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-orange-600 text-white flex items-center justify-center">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-orange-800">
                {phase === 'item' ? 'الْخُطْوَةُ ١: اخْتَرِ الْمُنْتَجَ الْمُصَوَّرَ' : 'الْخُطْوَةُ ٢: اخْتَرِ بِطَاقَتَهُ الْقِرَائِيَّةَ'}
              </p>
              <p className="font-display text-xl font-extrabold text-slate-900">
                الطَّلَبُ: {phase === 'item' ? `«${order.word}»` : 'طَابِقْ بِطَاقَةَ الصُّورَةِ'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void audioEngine.speak(order.word, audioMap[`word_${order.id}`])}
            className="inline-flex items-center gap-2 rounded-xl bg-orange-100 hover:bg-orange-200 px-4 py-2 text-sm font-bold text-orange-950 cursor-pointer"
          >
            <Volume2 className="w-4 h-4" />
            <span>إِعَادَةُ الطَّلَبِ</span>
          </button>
        </div>

        {/* Store shelves */}
        {phase === 'item' ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {shelf.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => handlePickItem(w.id)}
                className="btn-3d rounded-2xl border-2 border-amber-200 bg-white hover:border-orange-400 p-5 flex flex-col items-center gap-2 shadow-[0_5px_0_#d97706] cursor-pointer"
              >
                <WordIllustration icon={w.icon} alt={w.word} customImageUrl={w.customImageUrl} size="xl" />
              </button>
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-center gap-2 text-emerald-800 font-bold text-sm">
              <CheckCircle2 className="w-4 h-4" />
              <span>الْمُنْتَجُ الْمُخْتَارُ:</span>
              <WordIllustration icon={order.icon} alt={order.word} size="sm" />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {cardOrder.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => handlePickCard(w.id)}
                  className="btn-3d rounded-2xl border-2 border-teal-200 bg-white hover:border-teal-500 py-4 px-3 font-display text-2xl font-extrabold text-slate-900 arabic-reading shadow-[0_4px_0_#0f766e] cursor-pointer"
                >
                  {w.word}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <ScaffoldBanner state={feedback} />
    </div>
  );
};
