import React, { useMemo, useRef, useState } from 'react';
import { Gem, Search, Star, Volume2 } from 'lucide-react';
import { splitArabicClusters, toArabicDigits } from '../../utils/arabic';
import { audioEngine } from '../../utils/audio';
import { WordIllustration } from '../WordIllustration';
import { type GameComponentProps, ScaffoldBanner, type ScaffoldState, shuffleArray } from './types';

/* ============================================================================
   Game 1: صَائِدُ الْفُقَّاعَاتِ السِّحْرِيَّةِ (Magic Bubble Catcher)
   ============================================================================ */
export const BubblesGame: React.FC<GameComponentProps> = ({ letter, audioMap, onComplete }) => {
  const targetGoal = 6;
  const bubbles = useMemo(() => {
    const targets = Array.from({ length: targetGoal }, (_, i) => {
      const charChoice = letter.matchChars[i % letter.matchChars.length];
      return { id: `t_${i}`, glyph: charChoice, isTarget: true };
    });
    const distractors = Array.from({ length: 6 }, (_, i) => ({
      id: `d_${i}`,
      glyph: letter.distractorPool[i % letter.distractorPool.length],
      isTarget: false,
    }));
    return shuffleArray([...targets, ...distractors]).map((item, idx) => ({
      ...item,
      delay: (idx % 5) * 0.45,
      tint: [
        'from-white via-sky-100 to-cyan-200 border-cyan-300',
        'from-white via-teal-50 to-emerald-200 border-emerald-300',
        'from-white via-blue-50 to-indigo-200 border-indigo-300',
        'from-white via-amber-50 to-sky-100 border-sky-300',
      ][idx % 4],
    }));
  }, [letter]);

  const [popped, setPopped] = useState<string[]>([]);
  const [shaken, setShaken] = useState<string | null>(null);
  const [wrongCount, setWrongCount] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [streakWrong, setStreakWrong] = useState(0);
  const [feedback, setFeedback] = useState<ScaffoldState>(null);
  const finishedRef = useRef(false);

  const handlePop = (id: string, isTarget: boolean) => {
    if (finishedRef.current || popped.includes(id)) return;
    if (isTarget) {
      const nextPopped = [...popped, id];
      setPopped(nextPopped);
      setStreakWrong(0);
      audioEngine.playSfx('star');
      setFeedback({ kind: 'correct', text: `أَحْسَنْتَ! فَجَّرْتَ فُقَّاعَةَ حَرْفِ ${letter.name}!` });
      if (nextPopped.length >= targetGoal) {
        finishedRef.current = true;
        window.setTimeout(() => {
          onComplete({
            correctCount: targetGoal,
            wrongCount,
            hintsUsed,
            starsEarned: wrongCount <= 1 ? 3 : wrongCount <= 4 ? 2 : 1,
          });
        }, 600);
      }
    } else {
      const nextWrong = wrongCount + 1;
      const nextStreak = streakWrong + 1;
      setWrongCount(nextWrong);
      setStreakWrong(nextStreak);
      setShaken(id);
      audioEngine.playSfx('retry');
      window.setTimeout(() => setShaken(null), 420);

      if (nextStreak === 1) {
        setFeedback({ kind: 'encourage', text: `مُحَاوَلَةٌ لَطِيفَةٌ! ابْحَثْ عَنْ حَرْفِ ${letter.name} بِهُدُوءٍ.` });
      } else if (nextStreak === 2) {
        setHintsUsed((h) => h + 1);
        setFeedback({ kind: 'hint', text: `تَلْمِيحٌ: ${letter.orthographyNote}` });
      } else {
        setFeedback({
          kind: 'example',
          text: `انْظُرْ إِلَى الْحَرْفِ الْمَطْلُوبِ الْمُحَاطِ بِالْإِطَارِ الذَّهَبِيِّ: (${letter.matchChars.join(' / ')}).`,
        });
      }
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void audioEngine.speak(`فَجِّرِ الْفُقَّاعَاتِ الَّتِي تَحْمِلُ حَرْفَ ${letter.name}`, audioMap.letter)}
            className="w-11 h-11 rounded-xl bg-sky-100 text-sky-800 hover:bg-sky-200 flex items-center justify-center cursor-pointer"
            aria-label="استماع للتعليمة"
          >
            <Volume2 className="w-5 h-5" />
          </button>
          <p className="font-display text-lg sm:text-xl font-bold text-slate-900">
            فَجِّرْ كُلَّ فُقَّاعَةٍ تَحْمِلُ حَرْفَ{' '}
            <span className="font-extrabold text-2xl px-1" style={{ color: letter.accentHex }}>
              ({letter.matchChars.slice(0, 2).join(' / ')})
            </span>
          </p>
        </div>
        <span className="text-sm font-bold text-teal-800 tabular-nums">
          {toArabicDigits(popped.length)} / {toArabicDigits(targetGoal)} نُجُومٍ
        </span>
      </div>

      {/* Sunlit interactive sky stage */}
      <div className="relative overflow-hidden rounded-3xl border border-sky-200 bg-gradient-to-b from-sky-200 via-sky-100 to-cyan-50 p-6 sm:p-8 min-h-[340px]">
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-4 sm:gap-6 place-items-center">
          {bubbles.map((b) => {
            const isPopped = popped.includes(b.id);
            const showHighlightHint = !isPopped && b.isTarget && streakWrong >= 3;
            return (
              <button
                key={b.id}
                type="button"
                disabled={isPopped}
                onClick={() => handlePop(b.id, b.isTarget)}
                style={{ animationDelay: `${b.delay}s` }}
                className={`relative w-22 h-22 sm:w-26 sm:h-26 rounded-full flex items-center justify-center transition-all cursor-pointer select-none ${
                  isPopped
                    ? 'scale-90 opacity-90 bg-amber-100 border-2 border-amber-300 cursor-default'
                    : `animate-kingdom-float bg-gradient-to-br ${b.tint} border-2 shadow-[0_10px_22px_rgba(2,132,199,0.22),inset_0_-8px_14px_rgba(255,255,255,0.65)] hover:scale-108 active:scale-95`
                } ${shaken === b.id ? 'translate-x-2 border-rose-400' : ''} ${
                  showHighlightHint ? 'ring-4 ring-amber-400' : ''
                }`}
              >
                {!isPopped && (
                  <span
                    aria-hidden="true"
                    className="absolute top-2.5 right-4 w-5 h-3 rounded-full bg-white/85 -rotate-25"
                  />
                )}
                {isPopped ? (
                  <Star className="w-11 h-11 fill-amber-400 text-amber-500 animate-celebration-pop" />
                ) : (
                  <span className="font-display text-4xl sm:text-5xl font-extrabold text-slate-900">
                    {b.glyph}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <ScaffoldBanner state={feedback} />
    </div>
  );
};

/* ============================================================================
   Game 2: مَنْجَمُ الْجَوَاهِرِ (Gem Mine — Authentic Form Matching)
   ============================================================================ */
export const GemMineGame: React.FC<GameComponentProps> = ({ letter, onComplete }) => {
  const gems = useMemo(() => shuffleArray(letter.forms.map((f) => ({ ...f }))), [letter]);
  const [selectedKey, setSelectedKey] = useState<string | null>(gems[0]?.key ?? null);
  const [matchedKeys, setMatchedKeys] = useState<string[]>([]);
  const [wrongCount, setWrongCount] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [triesOnCurrent, setTriesOnCurrent] = useState(0);
  const [feedback, setFeedback] = useState<ScaffoldState>(null);
  const doneRef = useRef(false);

  const handleSelectPedestal = (targetKey: string) => {
    if (doneRef.current || !selectedKey || matchedKeys.includes(targetKey)) return;
    const targetForm = letter.forms.find((f) => f.key === targetKey);
    if (!targetForm) return;

    if (selectedKey === targetKey) {
      const nextMatched = [...matchedKeys, targetKey];
      setMatchedKeys(nextMatched);
      setTriesOnCurrent(0);
      audioEngine.playSfx('gem');
      setFeedback({
        kind: 'correct',
        text: `تَوَهَّجَتِ الْجَوْهَرَةُ! (${targetForm.glyph}) هُوَ شَكْلُ ${targetForm.label} مِثْلُ «${targetForm.exampleWord}».`,
      });
      const remaining = gems.find((g) => !nextMatched.includes(g.key));
      setSelectedKey(remaining?.key ?? null);
      if (nextMatched.length === letter.forms.length) {
        doneRef.current = true;
        window.setTimeout(() => {
          onComplete({
            correctCount: letter.forms.length,
            wrongCount,
            hintsUsed,
            starsEarned: wrongCount === 0 ? 3 : wrongCount <= 2 ? 2 : 1,
          });
        }, 700);
      }
    } else {
      const nextW = wrongCount + 1;
      const nextT = triesOnCurrent + 1;
      setWrongCount(nextW);
      setTriesOnCurrent(nextT);
      audioEngine.playSfx('retry');
      const activeForm = letter.forms.find((f) => f.key === selectedKey);
      if (nextT === 1) {
        setFeedback({ kind: 'encourage', text: 'قَرِيبٌ جِدًّا! انْظُرْ إِلَى اتِّجَاهِ ذِرَاعِ الْحَرْفِ عَلَى الْجَوْهَرَةِ.' });
      } else if (nextT === 2) {
        setHintsUsed((h) => h + 1);
        setFeedback({ kind: 'hint', text: `تَلْمِيحٌ: ${activeForm?.hint ?? ''}.` });
      } else {
        setFeedback({
          kind: 'example',
          text: `مِثَالٌ: الْجَوْهَرَةُ (${activeForm?.glyph}) تَذْهَبُ إِلَى مَوْضِعِ «${activeForm?.label}» كَمَا فِي «${activeForm?.exampleWord}».`,
        });
      }
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-3xl bg-gradient-to-b from-slate-900 via-indigo-950 to-slate-900 p-6 sm:p-7 text-white space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-display text-lg font-bold text-amber-200">
            اخْتَرْ جَوْهَرَةً ثُمَّ ضَعْهَا فَوْقَ الْقَاعِدَةِ الْمُنَاسِبَةِ لِشَكْلِ الْحَرْفِ
          </p>
          <span className="text-xs font-bold text-cyan-200 tabular-nums">
            {matchedKeys.length} / {letter.forms.length} جَوَاهِرَ مُضِيئَةً
          </span>
        </div>

        {/* Unmatched crystal gems */}
        <div className="flex flex-wrap items-center justify-center gap-4">
          {gems.map((g) => {
            const isDone = matchedKeys.includes(g.key);
            const isSel = selectedKey === g.key;
            return (
              <button
                key={g.key}
                type="button"
                disabled={isDone}
                onClick={() => {
                  audioEngine.playSfx('click');
                  setSelectedKey(g.key);
                  setTriesOnCurrent(0);
                }}
                className={`btn-3d min-w-[112px] h-24 rounded-2xl border-2 flex flex-col items-center justify-center gap-1 px-4 cursor-pointer transition-all ${
                  isDone
                    ? 'opacity-25 border-slate-700 bg-slate-800 cursor-default'
                    : isSel
                      ? 'border-amber-400 bg-amber-400/20 ring-4 ring-amber-400/40 scale-105'
                      : 'border-cyan-400/40 bg-slate-800/80 hover:border-cyan-300'
                }`}
              >
                <Gem className="w-5 h-5" style={{ color: letter.gemColor }} />
                <span className="font-display text-3xl font-extrabold text-white">{g.glyph}</span>
              </button>
            );
          })}
        </div>

        {/* Cavern stone pedestals */}
        <div className={`grid gap-4 ${letter.forms.length === 2 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'}`}>
          {letter.forms.map((form) => {
            const isLit = matchedKeys.includes(form.key);
            const hintGlow = !isLit && triesOnCurrent >= 3 && selectedKey === form.key;
            return (
              <button
                key={form.key}
                type="button"
                disabled={isLit}
                onClick={() => handleSelectPedestal(form.key)}
                className={`rounded-2xl border-2 p-5 text-center transition-all cursor-pointer flex flex-col items-center gap-2 ${
                  isLit
                    ? 'border-emerald-400 bg-emerald-950/60 shadow-[0_0_25px_rgba(16,185,129,0.28)] cursor-default'
                    : hintGlow
                      ? 'border-amber-400 bg-amber-950/50 ring-2 ring-amber-400'
                      : 'border-dashed border-slate-500 bg-slate-800/50 hover:border-amber-300 hover:bg-slate-800'
                }`}
              >
                <span className="font-display text-base font-bold text-white">{form.label}</span>
                <span className="text-sm text-cyan-200 arabic-reading">مِثَالٌ: {form.exampleWord}</span>
                <div
                  className={`mt-2 w-16 h-16 rounded-2xl flex items-center justify-center font-display text-3xl font-extrabold ${
                    isLit ? 'bg-emerald-500 text-white' : 'bg-slate-900/70 text-slate-500'
                  }`}
                >
                  {isLit ? form.glyph : '؟'}
                </div>
              </button>
            );
          })}
        </div>

        {letter.nonConnecting && (
          <p className="text-center text-xs text-amber-200 font-medium">
            {letter.orthographyNote}
          </p>
        )}
      </div>

      <ScaffoldBanner state={feedback} />
    </div>
  );
};

/* ============================================================================
   Game 3: قِطَارُ الْحُرُوفِ الْعَجِيبُ (Wonder Letter Train)
   ============================================================================ */
export const LetterTrainGame: React.FC<GameComponentProps> = ({
  letter,
  audioMap,
  initialStep = 0,
  onProgressStep,
  onComplete,
}) => {
  const rounds = useMemo(() => letter.words.slice(0, 5), [letter]);
  const [step, setStep] = useState(Math.min(initialStep, Math.max(0, rounds.length - 1)));
  const [wrongCount, setWrongCount] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [tries, setTries] = useState(0);
  const [locked, setLocked] = useState(false);
  const [feedback, setFeedback] = useState<ScaffoldState>(null);

  const currentWord = rounds[step];
  const progressPct = Math.round(((step) / rounds.length) * 100);

  const handlePickCar = (formKey: string) => {
    if (locked || !currentWord) return;
    if (formKey === currentWord.formKey) {
      setLocked(true);
      audioEngine.playSfx('correct');
      const formLabel = letter.forms.find((f) => f.key === formKey)?.label ?? '';
      setFeedback({ kind: 'correct', text: `مُمْتَازٌ! تَقَدَّمَ الْقِطَارُ — ${formLabel}.` });
      window.setTimeout(() => {
        if (step + 1 >= rounds.length) {
          onComplete({
            correctCount: rounds.length,
            wrongCount,
            hintsUsed,
            starsEarned: wrongCount === 0 ? 3 : wrongCount <= 2 ? 2 : 1,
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
      const correctForm = letter.forms.find((f) => f.key === currentWord.formKey);
      if (nextT === 1) {
        setFeedback({ kind: 'encourage', text: 'لَاحِظْ مَوْقِعَ الْحَرْفِ دَاخِلَ الْكَلِمَةِ وَحَاوِلْ ثَانِيَةً.' });
      } else if (nextT === 2) {
        setHintsUsed((h) => h + 1);
        setFeedback({ kind: 'hint', text: `تَلْمِيحٌ: ${correctForm?.hint ?? ''}.` });
      } else {
        setFeedback({
          kind: 'example',
          text: `الْعَرَبَةُ الصَّحِيحَةُ هِيَ (${correctForm?.glyph}) — ${correctForm?.label}.`,
        });
      }
    }
  };

  const carColors = ['bg-rose-600 shadow-[0_5px_0_#9f1239]', 'bg-blue-600 shadow-[0_5px_0_#1e40af]', 'bg-emerald-600 shadow-[0_5px_0_#065f46]', 'bg-amber-500 shadow-[0_5px_0_#b45309]'];

  return (
    <div className="space-y-5">
      <div className="rounded-3xl border border-emerald-200 bg-gradient-to-b from-sky-100 via-sky-50 to-emerald-100 p-6 space-y-6">
        {/* Word cargo sign */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center gap-4">
            <WordIllustration icon={currentWord.icon} alt={currentWord.word} customImageUrl={currentWord.customImageUrl} size="lg" />
            <div>
              <p className="text-xs font-semibold text-slate-500">
                اخْتَرِ الْعَرَبَةَ الَّتِي تَحْمِلُ شَكْلَ حَرْفِ {letter.name} فِي:
              </p>
              <p className="font-display text-4xl font-extrabold text-slate-900 arabic-reading mt-1">
                {currentWord.word}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => void audioEngine.speak(currentWord.word, audioMap[`word_${currentWord.id}`])}
              className="inline-flex items-center gap-2 rounded-xl bg-sky-100 hover:bg-sky-200 px-4 py-2.5 text-sm font-bold text-sky-900 cursor-pointer"
            >
              <Volume2 className="w-4 h-4" />
              <span>اسْتَمِعْ</span>
            </button>
            <span className="text-sm font-bold text-slate-600 tabular-nums">
              {step + 1} / {rounds.length}
            </span>
          </div>
        </div>

        {/* Train visual progress rail */}
        <div className="space-y-1.5">
          <div className="relative h-8 flex items-center">
            <div className="w-full h-2 rounded-full bg-amber-900/20" />
            <div
              className="absolute right-0 h-2 rounded-full bg-emerald-600 transition-all duration-500"
              style={{ width: `${Math.max(progressPct, 8)}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-xs font-bold text-emerald-900">
            <span>الْمَحَطَّةُ الْأُولَى</span>
            <span>مَحَطَّةُ الْفَوْزِ</span>
          </div>
        </div>

        {/* Train carriages */}
        <div className="flex flex-wrap items-end justify-center gap-4 pt-2">
          {/* Locomotive engine nose (leading right side for RTL travel) */}
          <div className="hidden sm:flex flex-col items-center shrink-0" aria-hidden="true">
            <div className="w-20 h-22 rounded-t-2xl rounded-br-3xl bg-teal-800 border-b-4 border-amber-400 flex flex-col items-center justify-center text-white relative">
              <div className="absolute -top-5 right-3 w-5 h-6 rounded-t bg-slate-800" />
              <div className="w-9 h-7 rounded bg-amber-200" />
            </div>
            <div className="flex gap-3 -mt-2">
              <div className="w-6 h-6 rounded-full bg-slate-800 border-2 border-amber-300" />
              <div className="w-6 h-6 rounded-full bg-slate-800 border-2 border-amber-300" />
            </div>
          </div>

          {letter.forms.map((form, idx) => {
            const highlight = tries >= 3 && form.key === currentWord.formKey;
            return (
              <button
                key={form.key}
                type="button"
                disabled={locked}
                onClick={() => handlePickCar(form.key)}
                className="group flex flex-col items-center cursor-pointer disabled:opacity-75"
              >
                <div
                  className={`btn-3d min-w-[130px] rounded-2xl px-4 py-4 text-white flex flex-col items-center gap-1 ${
                    carColors[idx % carColors.length]
                  } ${highlight ? 'ring-4 ring-yellow-300' : ''}`}
                >
                  <span className="font-display text-3xl sm:text-4xl font-extrabold">{form.glyph}</span>
                  <span className="text-[11px] font-bold opacity-95 text-center leading-tight">
                    {form.label}
                  </span>
                </div>
                <div className="flex gap-8 -mt-1.5" aria-hidden="true">
                  <div className="w-6 h-6 rounded-full bg-slate-800 border-2 border-slate-300" />
                  <div className="w-6 h-6 rounded-full bg-slate-800 border-2 border-slate-300" />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <ScaffoldBanner state={feedback} />
    </div>
  );
};

/* ============================================================================
   Game 6: الْمُحَقِّقُ اللُّغَوِيُّ الصَّغِيرُ (Little Linguistic Detective)
   ============================================================================ */
export const DetectiveGame: React.FC<GameComponentProps> = ({
  letter,
  audioMap,
  initialStep = 0,
  onProgressStep,
  onComplete,
}) => {
  const rounds = useMemo(() => {
    const items = letter.words.slice(0, 5);
    return items.map((w) => ({
      id: w.id,
      word: w.word,
      icon: w.icon,
      customImageUrl: w.customImageUrl,
      clusters: splitArabicClusters(w.word, letter.matchChars),
    }));
  }, [letter]);

  const [step, setStep] = useState(Math.min(initialStep, Math.max(0, rounds.length - 1)));
  const [foundIndices, setFoundIndices] = useState<number[]>([]);
  const [lensPos, setLensPos] = useState<{ x: number; y: number } | null>(null);
  const [wrongCount, setWrongCount] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [tries, setTries] = useState(0);
  const [locked, setLocked] = useState(false);
  const [feedback, setFeedback] = useState<ScaffoldState>(null);

  const current = rounds[step];
  const targetIndices = current.clusters.filter((c) => c.isTarget).map((c) => c.index);

  const handleInspectClick = (idx: number, isTarget: boolean) => {
    if (locked || foundIndices.includes(idx)) return;
    if (isTarget) {
      const nextFound = [...foundIndices, idx];
      setFoundIndices(nextFound);
      audioEngine.playSfx('star');
      setFeedback({ kind: 'correct', text: `بَرَاعَةٌ يَا مُحَقِّقُ! وَجَدْتَ حَرْفَ ${letter.name}.` });
      if (nextFound.length >= targetIndices.length) {
        setLocked(true);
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
            setFoundIndices([]);
            setTries(0);
            setLocked(false);
            setFeedback(null);
          }
        }, 700);
      }
    } else {
      const nextW = wrongCount + 1;
      const nextT = tries + 1;
      setWrongCount(nextW);
      setTries(nextT);
      audioEngine.playSfx('retry');
      if (nextT === 1) {
        setFeedback({ kind: 'encourage', text: 'حَرِّكِ الْعَدَسَةَ بِهُدُوءٍ وَاخْتَرْ حَرْفَ الدَّرْسِ فَقَطْ.' });
      } else if (nextT === 2) {
        setHintsUsed((h) => h + 1);
        setFeedback({ kind: 'hint', text: `تَلْمِيحٌ: ابْحَثْ عَنْ (${letter.matchChars.join(' / ')}) — يُوجَدُ ${toArabicDigits(targetIndices.length)} فِي هَذِهِ الْكَلِمَةِ.` });
      } else {
        setFeedback({ kind: 'example', text: 'انْظُرْ إِلَى الْبِطَاقَةِ الْمُضِيئَةِ بِالْأَصْفَرِ، اضْغَطْ عَلَيْهَا!' });
      }
    }
  };

  return (
    <div className="space-y-5">
      <div
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          setLensPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
        }}
        onPointerLeave={() => setLensPos(null)}
        className="relative overflow-hidden rounded-3xl border border-indigo-200 bg-gradient-to-b from-indigo-50 via-white to-amber-50 p-6 sm:p-8 text-center space-y-6"
      >
        {lensPos && (
          <div
            aria-hidden="true"
            className="pointer-events-none hidden sm:flex absolute w-20 h-20 rounded-full border-4 border-amber-500/70 bg-amber-200/15 items-center justify-center -translate-x-1/2 -translate-y-1/2"
            style={{ left: lensPos.x, top: lensPos.y }}
          >
            <Search className="w-5 h-5 text-amber-600/40" />
          </div>
        )}

        <div className="flex items-center justify-between text-sm font-bold text-slate-600">
          <span>
            اكْشِفْ حَرْفَ {letter.name} ({toArabicDigits(foundIndices.length)} / {toArabicDigits(targetIndices.length)})
          </span>
          <span className="tabular-nums">{step + 1} / {rounds.length}</span>
        </div>

        <div className="flex flex-col items-center gap-3">
          <WordIllustration icon={current.icon} alt={current.word} customImageUrl={current.customImageUrl} size="lg" />
          <div className="flex items-center gap-2">
            <p className="font-display text-3xl font-extrabold text-slate-900 arabic-reading">
              {current.word}
            </p>
            <button
              type="button"
              onClick={() => void audioEngine.speak(current.word, audioMap[`word_${current.id}`])}
              aria-label="استماع للكلمة"
              className="p-2 rounded-xl bg-indigo-100 text-indigo-800 hover:bg-indigo-200 cursor-pointer"
            >
              <Volume2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        <p className="text-xs font-semibold text-slate-500">
          اضْغَطْ عَلَى بِطَاقَةِ حَرْفِ {letter.name} فِي تَحْلِيلِ الْكَلِمَةِ أَدْنَاهُ:
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3">
          {current.clusters.map((c) => {
            const isFound = foundIndices.includes(c.index);
            const showCue = !isFound && c.isTarget && tries >= 3;
            return (
              <button
                key={c.index}
                type="button"
                disabled={isFound}
                onClick={() => handleInspectClick(c.index, c.isTarget)}
                className={`btn-3d w-18 h-20 sm:w-20 sm:h-22 rounded-2xl border-2 font-display text-4xl font-extrabold flex items-center justify-center cursor-pointer transition-all ${
                  isFound
                    ? 'border-emerald-500 bg-emerald-500 text-white scale-105'
                    : showCue
                      ? 'border-amber-500 bg-amber-100 text-slate-900 ring-4 ring-amber-300'
                      : 'border-slate-200 bg-white text-slate-900 hover:border-indigo-400 shadow-[0_4px_0_#cbd5e1]'
                }`}
              >
                {c.text}
              </button>
            );
          })}
        </div>
      </div>

      <ScaffoldBanner state={feedback} />
    </div>
  );
};
