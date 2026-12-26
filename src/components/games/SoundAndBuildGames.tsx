import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, RotateCcw, Volume2 } from 'lucide-react';
import { audioEngine } from '../../utils/audio';
import { OmaniAvatar } from '../OmaniAvatar';
import { WordIllustration } from '../WordIllustration';
import { type GameComponentProps, ScaffoldBanner, type ScaffoldState, shuffleArray } from './types';

/* ============================================================================
   Game 4: جَزِيرَةُ الْأَصْوَاتِ (Sound Island — Audio Hop)
   ============================================================================ */
export const SoundIslandGame: React.FC<GameComponentProps> = ({
  letter,
  audioMap,
  avatarId,
  initialStep = 0,
  onProgressStep,
  onComplete,
}) => {
  const rounds = useMemo(() => shuffleArray(letter.sounds).slice(0, Math.min(6, letter.sounds.length)), [letter]);
  const [step, setStep] = useState(Math.min(initialStep, Math.max(0, rounds.length - 1)));
  const [heroIslandKey, setHeroIslandKey] = useState<string | null>(null);
  const [wrongCount, setWrongCount] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [tries, setTries] = useState(0);
  const [locked, setLocked] = useState(false);
  const [feedback, setFeedback] = useState<ScaffoldState>(null);

  const target = rounds[step];
  const choices = useMemo(() => {
    const others = shuffleArray(letter.sounds.filter((s) => s.key !== target.key)).slice(0, 3);
    return shuffleArray([target, ...others]);
  }, [letter, target]);

  const speakTarget = () => {
    void audioEngine.speak(target.speakText, audioMap[`sound_${target.key}`]);
  };

  useEffect(() => {
    speakTarget();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const handleJump = (choiceKey: string) => {
    if (locked) return;
    audioEngine.playSfx('jump');
    if (choiceKey === target.key) {
      setHeroIslandKey(choiceKey);
      setLocked(true);
      audioEngine.playSfx('correct');
      setFeedback({ kind: 'correct', text: `قَفْزَةٌ رَائِعَةٌ! هَذَا هُوَ الصَّوْتُ «${target.display}» (${target.label}).` });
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
          setHeroIslandKey(null);
          setTries(0);
          setLocked(false);
          setFeedback(null);
        }
      }, 850);
    } else {
      const nextW = wrongCount + 1;
      const nextT = tries + 1;
      setWrongCount(nextW);
      setTries(nextT);
      audioEngine.playSfx('retry');
      if (nextT === 1) {
        setFeedback({ kind: 'encourage', text: 'اسْتَمِعْ مَرَّةً أُخْرَى بِهُدُوءٍ قَبْلَ الْقَفْزِ!' });
        speakTarget();
      } else if (nextT === 2) {
        setHintsUsed((h) => h + 1);
        setFeedback({ kind: 'hint', text: `تَلْمِيحٌ: الصَّوْتُ الْمَطْلُوبُ هُوَ ${target.vowelMarkName}.` });
      } else {
        setFeedback({ kind: 'example', text: `اقْفِزْ إِلَى الْجَزِيرَةِ الْمُضِيئَةِ «${target.display}».` });
      }
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-3xl border border-cyan-200 bg-gradient-to-b from-sky-200 via-cyan-100 to-teal-200 p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 bg-white rounded-2xl p-4 border border-cyan-100">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={speakTarget}
              className="btn-3d inline-flex items-center gap-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white px-5 py-3 font-display text-base font-bold shadow-[0_4px_0_#0e7490] cursor-pointer"
            >
              <Volume2 className="w-5 h-5" />
              <span>اسْتَمِعْ إِلَى الصَّوْتِ</span>
            </button>
            <div>
              <p className="font-display text-lg font-extrabold text-slate-900">
                اخْتَرْ: {target.label}
              </p>
              <p className="text-xs text-slate-500">{target.vowelMarkName}</p>
            </div>
          </div>
          <span className="text-sm font-bold text-cyan-900 tabular-nums">
            {step + 1} / {rounds.length}
          </span>
        </div>

        {/* Floating lagoon islands */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 pt-6 pb-2">
          {choices.map((ch) => {
            const heroHere = heroIslandKey === ch.key;
            const cue = tries >= 3 && ch.key === target.key;
            return (
              <button
                key={ch.key}
                type="button"
                disabled={locked}
                onClick={() => handleJump(ch.key)}
                className="relative flex flex-col items-center cursor-pointer group pt-8"
              >
                {heroHere && (
                  <div className="absolute -top-4 z-10 animate-celebration-pop">
                    <OmaniAvatar avatarId={avatarId} size={58} />
                  </div>
                )}
                <div
                  className={`btn-3d w-full rounded-[2rem] border-2 px-4 py-6 text-center transition-all ${
                    heroHere
                      ? 'border-emerald-500 bg-emerald-500 text-white shadow-[0_8px_0_#065f46]'
                      : cue
                        ? 'border-amber-500 bg-amber-50 text-slate-900 ring-4 ring-amber-300 shadow-[0_8px_0_#b45309]'
                        : 'border-emerald-300 bg-white text-slate-900 hover:border-teal-500 shadow-[0_8px_0_#0d9488]'
                  }`}
                >
                  <span className="font-display text-4xl sm:text-5xl font-extrabold arabic-reading">
                    {ch.display}
                  </span>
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
   Game 5: مَصْنَعُ الْمَقَاطِعِ (Syllable Assembly Factory)
   ============================================================================ */
export const SyllableFactoryGame: React.FC<GameComponentProps> = ({
  letter,
  audioMap,
  initialStep = 0,
  onProgressStep,
  onComplete,
}) => {
  const rounds = useMemo(() => letter.words.filter((w) => w.syllables.length >= 2).slice(0, 5), [letter]);
  const [step, setStep] = useState(Math.min(initialStep, Math.max(0, rounds.length - 1)));
  const [pickedIds, setPickedIds] = useState<number[]>([]);
  const [wrongCount, setWrongCount] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [tries, setTries] = useState(0);
  const [assembled, setAssembled] = useState(false);
  const [feedback, setFeedback] = useState<ScaffoldState>(null);

  const current = rounds[step];
  const beltBlocks = useMemo(
    () => shuffleArray(current.syllables.map((text, origIdx) => ({ text, origIdx }))),
    [current],
  );

  const handlePickBlock = (origIdx: number) => {
    if (assembled || pickedIds.includes(origIdx)) return;
    const expectedIdx = pickedIds.length;
    if (origIdx === expectedIdx) {
      const next = [...pickedIds, origIdx];
      setPickedIds(next);
      audioEngine.playSfx('step');
      if (next.length === current.syllables.length) {
        setAssembled(true);
        audioEngine.playSfx('correct');
        void audioEngine.speak(current.word, audioMap[`word_${current.id}`]);
        setFeedback({ kind: 'correct', text: `أَنْتَجَ الْمَصْنَعُ كَلِمَةَ: «${current.word}»!` });
        window.setTimeout(() => {
          if (step + 1 >= rounds.length) {
            onComplete({
              correctCount: rounds.length,
              wrongCount,
              hintsUsed,
              starsEarned: wrongCount <= 1 ? 3 : wrongCount <= 3 ? 2 : 1,
            });
          } else {
            const nextStep = step + 1;
            setStep(nextStep);
            onProgressStep(nextStep);
            setPickedIds([]);
            setTries(0);
            setAssembled(false);
            setFeedback(null);
          }
        }, 1000);
      }
    } else {
      const nextW = wrongCount + 1;
      const nextT = tries + 1;
      setWrongCount(nextW);
      setTries(nextT);
      audioEngine.playSfx('retry');
      const needed = current.syllables[expectedIdx];
      if (nextT === 1) {
        setFeedback({ kind: 'encourage', text: 'رَتِّبِ الْمَقَاطِعَ مِنَ الْيَمِينِ إِلَى الْيَسَارِ بِحَسَبِ النُّطْقِ.' });
      } else if (nextT === 2) {
        setHintsUsed((h) => h + 1);
        setFeedback({ kind: 'hint', text: `تَلْمِيحٌ: الْمَقْطَعُ التَّالِي هُوَ «${needed}».` });
      } else {
        setFeedback({ kind: 'example', text: `تَرْتِيبُ الْكَلِمَةِ: ${current.syllables.join(' + ')} = ${current.word}` });
      }
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-3xl border border-orange-200 bg-gradient-to-b from-amber-50 via-orange-50 to-slate-100 p-6 sm:p-7 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <WordIllustration icon={current.icon} alt={current.word} customImageUrl={current.customImageUrl} size="lg" />
            <div>
              <p className="text-xs font-semibold text-orange-800">اخْتَرِ الْمَقَاطِعَ بِالتَّرْتِيبِ لِتَكْوِينِ الْكَلِمَةِ</p>
              <button
                type="button"
                onClick={() => void audioEngine.speak(current.word, audioMap[`word_${current.id}`])}
                className="mt-1.5 inline-flex items-center gap-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white px-4 py-2 text-sm font-bold cursor-pointer"
              >
                <Volume2 className="w-4 h-4" />
                <span>اسْتَمِعْ لِلْكَلِمَةِ</span>
              </button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPickedIds([])}
              className="p-2 rounded-xl border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
              aria-label="إعادة الترتيب"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <span className="text-sm font-bold text-slate-700 tabular-nums">
              {step + 1} / {rounds.length}
            </span>
          </div>
        </div>

        {/* Assembly output slots */}
        <div className="rounded-2xl border-2 border-slate-200 bg-white p-5 flex flex-wrap items-center justify-center gap-3 min-h-[104px]">
          {assembled ? (
            <div className="inline-flex items-center gap-3 animate-celebration-pop">
              <CheckCircle2 className="w-8 h-8 text-emerald-600" />
              <span className="font-display text-4xl sm:text-5xl font-extrabold text-emerald-800 arabic-reading">
                {current.word}
              </span>
            </div>
          ) : (
            current.syllables.map((syl, i) => {
              const filled = i < pickedIds.length;
              return (
                <div
                  key={i}
                  className={`min-w-[84px] h-18 rounded-2xl border-2 px-4 flex items-center justify-center font-display text-3xl font-extrabold arabic-reading ${
                    filled
                      ? 'border-emerald-400 bg-emerald-50 text-emerald-900'
                      : i === pickedIds.length
                        ? 'border-dashed border-orange-500 bg-orange-50/70 text-orange-400'
                        : 'border-dashed border-slate-300 bg-slate-50 text-slate-300'
                  }`}
                >
                  {filled ? syl : i + 1}
                </div>
              );
            })
          )}
        </div>

        {/* Conveyor belt */}
        <div className="rounded-2xl bg-slate-800 p-5 border-t-4 border-b-8 border-slate-900">
          <div className="flex flex-wrap items-center justify-center gap-4">
            {beltBlocks.map((b) => {
              const used = pickedIds.includes(b.origIdx);
              const isNextCue = tries >= 2 && b.origIdx === pickedIds.length;
              return (
                <button
                  key={b.origIdx}
                  type="button"
                  disabled={used || assembled}
                  onClick={() => handlePickBlock(b.origIdx)}
                  className={`btn-3d min-w-[92px] h-18 rounded-2xl px-5 font-display text-3xl font-extrabold arabic-reading cursor-pointer transition-all ${
                    used
                      ? 'opacity-20 bg-slate-600 text-slate-400 cursor-default'
                      : isNextCue
                        ? 'bg-amber-400 text-slate-950 ring-4 ring-yellow-200 shadow-[0_5px_0_#b45309]'
                        : 'bg-orange-500 hover:bg-orange-400 text-white shadow-[0_5px_0_#9a3412]'
                  }`}
                >
                  {b.text}
                </button>
              );
            })}
          </div>
          <div className="mt-4 flex justify-around" aria-hidden="true">
            {[0, 1, 2, 3, 4, 5].map((r) => (
              <div key={r} className="w-4 h-4 rounded-full bg-slate-500 border-2 border-slate-300" />
            ))}
          </div>
        </div>
      </div>

      <ScaffoldBanner state={feedback} />
    </div>
  );
};

/* ============================================================================
   Game 7: سِلَالُ الْكَلِمَاتِ (Word Sorting Baskets — Drag & Drop + Tap!)
   ============================================================================ */
export const WordBasketsGame: React.FC<GameComponentProps> = ({ letter, audioMap, onComplete }) => {
  const { baskets, items } = useMemo(() => {
    if (letter.specialMode === 'taa_pair') {
      const b = [
        { key: 'open_ta', title: 'تَاءٌ مَفْتُوحَةٌ (ت / ـت)' },
        { key: 'marbuta_ta', title: 'تَاءٌ مَرْبُوطَةٌ (ة / ـة)' },
      ];
      return {
        baskets: b,
        items: shuffleArray(letter.words.slice(0, 6)).map((w) => ({
          word: w,
          bucket: w.specialCategory === 'marbuta_ta' ? 'marbuta_ta' : 'open_ta',
        })),
      };
    }
    if (letter.nonConnecting) {
      const b = [
        { key: 'isolated', title: `مُنْفَصِلٌ (${letter.forms[0].glyph})` },
        { key: 'connected_right', title: `مُتَّصِلٌ بِمَا قَبْلَهُ (${letter.forms[1].glyph})` },
      ];
      return {
        baskets: b,
        items: shuffleArray(letter.words.slice(0, 6)).map((w) => ({
          word: w,
          bucket: w.formKey === 'connected_right' ? 'connected_right' : 'isolated',
        })),
      };
    }
    if (letter.specialMode === 'hamza_carriers') {
      const b = [
        { key: 'on_alif', title: 'عَلَى الْأَلِفِ (أ / إ / ـأ)' },
        { key: 'on_line', title: 'مُنْفَرِدَةٌ عَلَى السَّطْرِ (ء)' },
      ];
      return {
        baskets: b,
        items: shuffleArray(letter.words.slice(0, 6)).map((w) => ({
          word: w,
          bucket: w.formKey === 'on_line' ? 'on_line' : 'on_alif',
        })),
      };
    }
    // General connecting letters: sort by position (أول الكلمة vs وسط أو آخر الكلمة)
    const b = [
      { key: 'start', title: `أَوَّلُ الْكَلِمَةِ (${letter.forms[0]?.glyph ?? letter.isolated})` },
      { key: 'later', title: 'وَسَطُ أَوْ آخِرُ الْكَلِمَةِ' },
    ];
    return {
      baskets: b,
      items: shuffleArray(letter.words.slice(0, 6)).map((w) => ({
        word: w,
        bucket: w.formKey === 'initial' ? 'start' : 'later',
      })),
    };
  }, [letter]);

  const [placed, setPlaced] = useState<Record<string, string[]>>({});
  const [selectedWordId, setSelectedWordId] = useState<string | null>(items[0]?.word.id ?? null);
  const [dragWordId, setDragWordId] = useState<string | null>(null);
  const [wrongCount, setWrongCount] = useState(0);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [tries, setTries] = useState(0);
  const [feedback, setFeedback] = useState<ScaffoldState>(null);

  const placedIds = new Set(Object.values(placed).flat());
  const remaining = items.filter((it) => !placedIds.has(it.word.id));

  const placeInBasket = (wordId: string, basketKey: string) => {
    const entry = items.find((i) => i.word.id === wordId);
    if (!entry || placedIds.has(wordId)) return;

    if (entry.bucket === basketKey) {
      const nextPlaced = {
        ...placed,
        [basketKey]: [...(placed[basketKey] ?? []), wordId],
      };
      setPlaced(nextPlaced);
      setTries(0);
      audioEngine.playSfx('correct');
      setFeedback({ kind: 'correct', text: `أَحْسَنْتَ! «${entry.word.word}» فِي السَّلَّةِ الصَّحِيحَةِ.` });
      const nextRem = items.find((i) => i.word.id !== wordId && !placedIds.has(i.word.id));
      setSelectedWordId(nextRem?.word.id ?? null);
      if (!nextRem) {
        window.setTimeout(() => {
          onComplete({
            correctCount: items.length,
            wrongCount,
            hintsUsed,
            starsEarned: wrongCount <= 1 ? 3 : wrongCount <= 3 ? 2 : 1,
          });
        }, 650);
      }
    } else {
      const nextW = wrongCount + 1;
      const nextT = tries + 1;
      setWrongCount(nextW);
      setTries(nextT);
      audioEngine.playSfx('retry');
      const rightBasket = baskets.find((b) => b.key === entry.bucket);
      if (nextT === 1) {
        setFeedback({ kind: 'encourage', text: `تَأَمَّلْ كَلِمَةَ «${entry.word.word}» وَجَرِّبِ السَّلَّةَ الْأُخْرَى.` });
      } else {
        setHintsUsed((h) => h + 1);
        setFeedback({ kind: 'hint', text: `تَلْمِيحٌ: كَلِمَةُ «${entry.word.word}» تَنْتَمِي إِلَى سَلَّةِ «${rightBasket?.title ?? ''}».` });
      }
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-3xl border border-emerald-200 bg-gradient-to-b from-lime-50 to-emerald-50 p-6 space-y-6">
        <p className="font-display text-lg font-bold text-slate-900 text-center">
          اسْحَبْ كُلَّ كَلِمَةٍ إِلَى السَّلَّةِ الْمُنَاسِبَةِ — أَوِ اضْغَطْ عَلَى الْكَلِمَةِ ثُمَّ عَلَى السَّلَّةِ
        </p>

        {/* Unsorted word cards */}
        <div className="flex flex-wrap items-center justify-center gap-3 min-h-[84px]">
          {remaining.map(({ word }) => {
            const isSel = selectedWordId === word.id;
            return (
              <button
                key={word.id}
                type="button"
                draggable
                onDragStart={() => {
                  setDragWordId(word.id);
                  setSelectedWordId(word.id);
                }}
                onDragEnd={() => setDragWordId(null)}
                onClick={() => {
                  audioEngine.playSfx('click');
                  void audioEngine.speak(word.word, audioMap[`word_${word.id}`]);
                  setSelectedWordId(word.id);
                  setTries(0);
                }}
                className={`btn-3d inline-flex items-center gap-2.5 rounded-2xl border-2 px-4 py-2.5 cursor-grab active:cursor-grabbing ${
                  isSel
                    ? 'border-amber-500 bg-amber-50 ring-4 ring-amber-200 scale-104'
                    : 'border-slate-200 bg-white hover:border-emerald-400 shadow-[0_3px_0_#cbd5e1]'
                }`}
              >
                <WordIllustration icon={word.icon} alt={word.word} size="sm" />
                <span className="font-display text-2xl font-extrabold text-slate-900 arabic-reading">
                  {word.word}
                </span>
              </button>
            );
          })}
        </div>

        {/* Woven classification baskets */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          {baskets.map((basket) => {
            const inBasket = (placed[basket.key] ?? [])
              .map((id) => items.find((i) => i.word.id === id)?.word)
              .filter(Boolean);
            return (
              <div
                key={basket.key}
                role="button"
                tabIndex={0}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const id = dragWordId || selectedWordId;
                  if (id) placeInBasket(id, basket.key);
                  setDragWordId(null);
                }}
                onClick={() => {
                  if (selectedWordId) placeInBasket(selectedWordId, basket.key);
                }}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && selectedWordId) {
                    e.preventDefault();
                    placeInBasket(selectedWordId, basket.key);
                  }
                }}
                className="rounded-b-[2.2rem] rounded-t-xl border-4 border-amber-600/70 bg-amber-100/80 hover:bg-amber-100 p-5 min-h-[175px] flex flex-col items-center gap-3 transition-colors cursor-pointer"
              >
                <div className="w-full rounded-xl bg-amber-700 text-white py-2 px-3 text-center font-display text-base sm:text-lg font-extrabold">
                  {basket.title}
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {inBasket.length === 0 ? (
                    <span className="text-xs font-semibold text-amber-900/60 mt-5">
                      ضَعِ الْكَلِمَاتِ هُنَا
                    </span>
                  ) : (
                    inBasket.map((w) => (
                      <span
                        key={w!.id}
                        className="rounded-xl bg-white border border-emerald-300 px-3 py-1 font-display text-lg font-bold text-emerald-900 arabic-reading"
                      >
                        {w!.word}
                      </span>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <ScaffoldBanner state={feedback} />
    </div>
  );
};

/* ============================================================================
   Game 8: جِسْرُ الْكَلِمَاتِ النَّاقِصَةِ (Missing-Letter Sky Bridge)
   ============================================================================ */
export const MissingBridgeGame: React.FC<GameComponentProps> = ({
  letter,
  audioMap,
  avatarId,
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

  const current = rounds[step];
  const options = useMemo(
    () => shuffleArray(Array.from(new Set([current.missingAnswer, ...current.distractorLetters]))),
    [current],
  );

  const handleChoose = (opt: string) => {
    if (locked) return;
    if (opt === current.missingAnswer) {
      setLocked(true);
      audioEngine.playSfx('correct');
      void audioEngine.speak(current.word, audioMap[`word_${current.id}`]);
      setFeedback({ kind: 'correct', text: `اِكْتَمَلَتْ قِطْعَةُ الْجِسْرِ! «${current.word}».` });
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
      }, 800);
    } else {
      const nextW = wrongCount + 1;
      const nextT = tries + 1;
      setWrongCount(nextW);
      setTries(nextT);
      audioEngine.playSfx('retry');
      if (nextT === 1) {
        setFeedback({ kind: 'encourage', text: 'حَاوِلْ مَرَّةً أُخْرَى! أَيُّ قِطْعَةٍ تُكْمِلُ الْكَلِمَةَ؟' });
      } else if (nextT === 2) {
        setHintsUsed((h) => h + 1);
        setFeedback({ kind: 'hint', text: `تَلْمِيحٌ: اسْتَمِعْ إِلَى الْكَلِمَةِ وَانْظُرْ لِمَوْضِعِ الْفَرَاغِ فِي «${current.missingPrompt}».` });
      } else {
        setFeedback({ kind: 'example', text: `الْإِجَابَةُ الصَّحِيحَةُ هِيَ (${current.missingAnswer}) لِتُصْبِحَ «${current.word}».` });
      }
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-3xl border border-amber-200 bg-gradient-to-b from-sky-100 via-amber-50 to-cyan-200 p-6 sm:p-7 space-y-6">
        {/* Visual bridge planks with crossing Omani hero */}
        <div className="flex items-end justify-between gap-2 pt-4">
          <div className="w-12 h-14 rounded-t-xl bg-emerald-600 shrink-0" />
          <div className="flex-1 grid gap-2" style={{ gridTemplateColumns: `repeat(${rounds.length}, minmax(0, 1fr))` }}>
            {rounds.map((r, i) => {
              const built = i < step || (i === step && locked);
              const heroAt = i === step;
              return (
                <div key={r.id} className="flex flex-col items-center gap-1">
                  <div className="h-12 flex items-end justify-center">
                    {heroAt && <OmaniAvatar avatarId={avatarId} size={46} />}
                  </div>
                  <div
                    className={`w-full h-5 rounded-md border-2 transition-all ${
                      built
                        ? 'bg-amber-600 border-amber-800 shadow-xs'
                        : 'bg-white/40 border-dashed border-amber-700/40'
                    }`}
                  />
                </div>
              );
            })}
          </div>
          <div className="w-12 h-14 rounded-t-xl bg-amber-500 flex items-center justify-center font-display text-white font-extrabold shrink-0">
            ★
          </div>
        </div>

        {/* Prompt card */}
        <div className="rounded-2xl bg-white border border-slate-200 p-6 flex flex-col items-center gap-4 text-center">
          <WordIllustration icon={current.icon} alt={current.word} customImageUrl={current.customImageUrl} size="lg" />
          <p className="font-display text-4xl sm:text-5xl font-extrabold text-slate-900 arabic-reading">
            {locked ? current.word : current.missingPrompt}
          </p>
          <button
            type="button"
            onClick={() => void audioEngine.speak(current.word, audioMap[`word_${current.id}`])}
            className="inline-flex items-center gap-1.5 text-sm font-bold text-teal-800 hover:underline cursor-pointer"
          >
            <Volume2 className="w-4 h-4" />
            <span>سَمَاعُ الْكَلِمَةِ</span>
          </button>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {options.map((opt) => {
              const cue = tries >= 3 && opt === current.missingAnswer;
              return (
                <button
                  key={opt}
                  type="button"
                  disabled={locked}
                  onClick={() => handleChoose(opt)}
                  className={`btn-3d min-w-[84px] h-18 rounded-2xl border-2 px-5 font-display text-3xl font-extrabold cursor-pointer ${
                    cue
                      ? 'border-amber-500 bg-amber-100 text-slate-900 ring-4 ring-amber-300'
                      : 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-slate-900 shadow-[0_4px_0_#d97706]'
                  }`}
                >
                  {opt}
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
