import React, { useState } from 'react';
import {
  Award,
  CheckCircle2,
  Compass,
  Gem,
  Lock,
  Music,
  Play,
  Sparkles,
  Star,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { applyLetterOverride, LETTERS_MAP } from '../data/letters/index';
import { ADAPTIVE_LEVEL_INFO, SKILL_LABELS, UNITS } from '../data/units';
import type { AppSettings, GameId, LetterId, LetterOverride, ReviewId, StudentProfile } from '../types';
import { toArabicDigits } from '../utils/arabic';
import { audioEngine } from '../utils/audio';
import { UNIT_IMAGES } from '../utils/mediaAssets';
import {
  getLetterLockReason,
  getLockedLetterMessage,
  isLetterUnlockedForStudent,
  isUnitReviewUnlockedForStudent,
} from '../utils/progression';
import { OmaniAvatar } from './OmaniAvatar';

interface KingdomMapProps {
  student: StudentProfile;
  settings: AppSettings;
  overrides: Partial<Record<LetterId, LetterOverride>>;
  sfxMuted: boolean;
  musicMuted: boolean;
  onToggleSfx: () => void;
  onToggleMusic: () => void;
  onSelectLetter: (letterId: LetterId, initialGame?: GameId) => void;
  onSelectReview: (reviewId: ReviewId) => void;
  onOpenTreasures: () => void;
  onLogout: () => void;
}

export const KingdomMap: React.FC<KingdomMapProps> = ({
  student,
  settings,
  overrides,
  sfxMuted,
  musicMuted,
  onToggleSfx,
  onToggleMusic,
  onSelectLetter,
  onSelectReview,
  onOpenTreasures,
  onLogout,
}) => {
  const [unitFilter, setUnitFilter] = useState<'all' | 'unit1' | 'unit2' | 'unit3' | 'unit4'>('all');
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const visibleUnits = unitFilter === 'all' ? UNITS : UNITS.filter((u) => u.id === unitFilter);
  const levelInfo = ADAPTIVE_LEVEL_INFO[student.adaptiveLevel];
  const kingdomLightPercent = Math.round((student.masteredLettersCount / 20) * 100);

  // Adaptive short-review suggestion when student has any skill below threshold
  const firstWeakSkill = student.weakSkills[0];
  const suggestedLetterForWeak =
    firstWeakSkill
      ? (Object.values(student.letterProgress).find(
          (lp) =>
            lp.bestAssessmentMastery !== null &&
            !lp.mastered &&
            isLetterUnlockedForStudent(lp.letterId, student.letterProgress, overrides),
        )?.letterId ??
          (isLetterUnlockedForStudent('ba', student.letterProgress, overrides) ? 'ba' : null))
      : null;

  const scrollToReviews = () => {
    setUnitFilter('all');
    const el = document.getElementById('unit-review-unit1');
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <span className="font-display text-xl font-extrabold text-teal-900 whitespace-nowrap shrink-0">
            {settings.appTitle}
          </span>

          <nav className="hidden md:flex items-center gap-6 text-sm font-semibold text-slate-600">
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="text-teal-800 border-b-2 border-teal-700 py-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              الْخَرِيطَةُ
            </button>
            <button
              type="button"
              onClick={() => {
                audioEngine.playSfx('click');
                onOpenTreasures();
              }}
              className="hover:text-teal-800 transition-colors py-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              كُنُوزِي
            </button>
            <button
              type="button"
              onClick={scrollToReviews}
              className="hover:text-teal-800 transition-colors py-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              الْمُرَاجَعَاتُ
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="hover:text-rose-700 transition-colors py-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              خُرُوجٌ
            </button>
          </nav>

          <button
            type="button"
            onClick={() => {
              audioEngine.playSfx('click');
              onOpenTreasures();
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 px-4 py-2 text-sm font-bold text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trophy className="w-4 h-4" />
            <span>غُرْفَةُ كُنُوزِي</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 py-7 sm:py-9 space-y-8">
        {/* Hero Progress Banner — visual story of restoring the 20 gems */}
        <section className="rounded-3xl bg-gradient-to-l from-teal-900 via-cyan-900 to-sky-900 text-white p-6 sm:p-8 shadow-sm">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-center gap-4 sm:gap-5">
              <OmaniAvatar avatarId={student.avatarId} size={82} className="shadow-md" />
              <div>
                <p className="text-xs sm:text-sm text-cyan-200 font-medium">
                  <span>{levelInfo.title}</span>
                  <span className="mx-2" aria-hidden="true">·</span>
                  <span>{student.grade}</span>
                  {student.section && student.section !== 'غير مُسنَد' && (
                    <>
                      <span className="mx-2" aria-hidden="true">·</span>
                      <span>{student.section}</span>
                    </>
                  )}
                </p>
                <h1 className="mt-1 font-display text-2xl sm:text-3xl font-extrabold text-white text-balance">
                  مَرْحَبًا يَا {student.name} — هَيَّا نُضِيءُ جُزُرَ الْمَمْلَكَةِ
                </h1>
                <p className="mt-1 text-sm text-cyan-100/90">
                  {student.masteredLettersCount === 0
                    ? 'ابْدَأْ بِجَزِيرَةِ حَرْفِ الْبَاءِ لِاسْتِعَادَةِ أَوَّلِ جَوْهَرَةٍ!'
                    : student.masteredLettersCount === 20
                      ? 'مُبَارَكٌ! اسْتَعَدْتَ جَمِيعَ الْجَوَاهِرِ الْعِشْرِينَ وَأَضَأْتَ الْمَمْلَكَةَ بِالْكَامِلِ!'
                      : `اسْتَعَدْتَ ${toArabicDigits(student.masteredLettersCount)} مِنْ أَصْلِ ٢٠ جَوْهَرَةً لُغَوِيَّةً. وَاصِلِ الْمُغَامَرَةَ!`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-6 sm:gap-8 shrink-0 border-t lg:border-t-0 lg:border-r border-white/15 pt-4 lg:pt-0 lg:pr-7">
              <div className="text-center">
                <p className="text-xs text-cyan-200">الْجَوَاهِرُ</p>
                <p className="mt-1 font-display text-2xl font-extrabold tabular-nums">
                  {student.masteredLettersCount} / 20
                </p>
              </div>
              <div className="text-center">
                <p className="text-xs text-cyan-200">النُّجُومُ</p>
                <p className="mt-1 font-display text-2xl font-extrabold text-amber-300 tabular-nums">
                  {student.totalStars}
                </p>
              </div>
              <div className="text-center">
                <p className="text-xs text-cyan-200">نُورُ الْمَمْلَكَةِ</p>
                <p className="mt-1 font-display text-2xl font-extrabold text-emerald-300 tabular-nums">
                  {kingdomLightPercent}%
                </p>
              </div>
            </div>
          </div>

          <div className="mt-5 h-3 w-full rounded-full bg-white/15 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-l from-amber-300 via-amber-400 to-emerald-400 transition-all duration-500"
              style={{ width: `${Math.max(kingdomLightPercent, 3)}%` }}
            />
          </div>

          {/* Mobile quick links + audio toggle */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-white/10">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleSfx}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                {sfxMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                <span>{sfxMuted ? 'الصوت مكتوم' : 'الأصوات مفعّلة'}</span>
              </button>
              <button
                type="button"
                onClick={onToggleMusic}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-semibold text-white transition-colors cursor-pointer"
              >
                <Music className="w-3.5 h-3.5" />
                <span>{musicMuted ? 'الموسيقى متوقفة' : 'الموسيقى تعمل'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onLogout}
              className="md:hidden text-xs font-semibold text-cyan-100 underline underline-offset-4 cursor-pointer"
            >
              تبديل الطالب / خروج
            </button>
          </div>
        </section>

        {/* Adaptive Review Quest when a student has a skill needing extra practice */}
        {firstWeakSkill && suggestedLetterForWeak && (
          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-bold text-amber-800">تَدْرِيبٌ مُقْتَرَحٌ لَكَ</p>
              <h2 className="mt-0.5 font-display text-lg font-extrabold text-slate-900">
                مُغَامَرَةٌ قَصِيرَةٌ لِتَقْوِيَةِ: {SKILL_LABELS[firstWeakSkill].title}
              </h2>
              <p className="text-sm text-slate-700">
                اخْتَرْنَا لَكَ تَحَدِّيًا مُمْتِعًا فِي عَالَمِ حَرْفِ {LETTERS_MAP[suggestedLetterForWeak].name} لِتَرْفَعَ إِتْقَانَكَ بِهُدُوءٍ وَبِدُونِ تَوَقُّفٍ.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onSelectLetter(
                  suggestedLetterForWeak,
                  SKILL_LABELS[firstWeakSkill].recommendedGames[0],
                )
              }
              className="btn-3d inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 px-5 py-2.5 font-display text-sm font-extrabold text-slate-950 shadow-[0_3px_0_#b45309] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-4 h-4" />
              <span>ابْدَأِ الْمُرَاجَعَةَ</span>
            </button>
          </section>
        )}

        {/* Interactive Realm Filter Controls */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <div className="inline-flex items-center gap-1 rounded-xl bg-slate-200/75 p-1">
            {[
              { id: 'all' as const, label: 'كُلُّ الْمَحَاوِرِ (٢٠)' },
              { id: 'unit1' as const, label: '١. هُنَا أَعِيشُ' },
              { id: 'unit2' as const, label: '٢. هُنَا أَتَعَلَّمُ' },
              { id: 'unit3' as const, label: '٣. أَنَا نَظِيفٌ' },
              { id: 'unit4' as const, label: '٤. هَذَا غِذَائِي' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  audioEngine.playSfx('click');
                  setUnitFilter(tab.id);
                }}
                className={`rounded-lg px-3.5 py-2 text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  unitFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Four Curriculum Realm Chapters (Exact Omani «أُحِبُّ لُغَتِي» Order) */}
        <div className="space-y-12">
          {visibleUnits.map((unit) => {
            const unitMastered = unit.letterIds.filter((lid) => student.letterProgress[lid]?.mastered).length;
            const reviewDone = student.completedReviews[unit.reviewId];
            const imgSrc = UNIT_IMAGES[unit.id];

            return (
              <section key={unit.id} className="space-y-5">
                {/* Realm Illustrated Header */}
                <div className="relative overflow-hidden rounded-3xl border border-slate-200 bg-white grid grid-cols-1 lg:grid-cols-12 items-stretch">
                  <div className="lg:col-span-5 relative min-h-[210px] bg-sky-100">
                    {!failedImages[unit.id] ? (
                      <img
                        src={imgSrc}
                        alt={unit.worldSubtitle}
                        referrerPolicy="no-referrer"
                        onError={() => setFailedImages((prev) => ({ ...prev, [unit.id]: true }))}
                        className="w-full h-full lg:h-full object-cover"
                      />
                    ) : (
                      <div className={`w-full h-full flex items-center justify-center ${unit.softBg}`}>
                        <Compass className={`w-14 h-14 ${unit.accentText}`} />
                      </div>
                    )}
                  </div>
                  <div className="lg:col-span-7 p-6 sm:p-7 flex flex-col justify-between gap-4">
                    <div>
                      <p className="text-xs font-semibold text-slate-500">
                        <span>{unit.worldSubtitle}</span>
                        <span className="mx-2" aria-hidden="true">·</span>
                        <span>{unit.bookReference}</span>
                      </p>
                      <h2 className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
                        {unit.title}
                      </h2>
                      <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                        {unitMastered === unit.letterIds.length
                          ? 'أَضَأْتَ جَمِيعَ جُزُرِ هَذَا الْمِحْوَرِ بِبَرَاعَةٍ!'
                          : `اكْتَشِفْ حُرُوفَ الْمِحْوَرِ بِالتَّرْتِيبِ وَاجْمَعْ جَوَاهِرَهَا (${toArabicDigits(unitMastered)} مِنْ ${toArabicDigits(unit.letterIds.length)} مُتْقَنَةٌ).`}
                      </p>
                    </div>

                    <div className="flex items-center gap-4">
                      <div className="flex-1 h-2.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${unit.accentBg} transition-all duration-500`}
                          style={{ width: `${Math.round((unitMastered / unit.letterIds.length) * 100)}%` }}
                        />
                      </div>
                      <span className="text-sm font-bold text-slate-700 tabular-nums shrink-0">
                        {unitMastered} / {unit.letterIds.length}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Letter Island Stations Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {unit.letterIds.map((lid) => {
                    const letter = applyLetterOverride(LETTERS_MAP[lid], overrides[lid]);
                    const prog = student.letterProgress[lid];
                    const lockReason = getLetterLockReason(lid, student.letterProgress, overrides);
                    const isUnlocked = lockReason === null;
                    const isMastered = Boolean(prog?.mastered);
                    const hasStarted = (prog?.completedGames.length ?? 0) > 0 || (prog?.assessmentAttempts ?? 0) > 0;
                    const displayStars = isMastered
                      ? 3
                      : (prog?.gameStars ?? 0) >= 6
                        ? 2
                        : (prog?.gameStars ?? 0) >= 1
                          ? 1
                          : 0;

                    return (
                      <button
                        key={lid}
                        type="button"
                        disabled={!isUnlocked}
                        onClick={() => {
                          if (!isUnlocked) return;
                          audioEngine.playSfx('step');
                          onSelectLetter(lid);
                        }}
                        className={`group relative text-right rounded-2xl border-2 p-5 transition-all flex flex-col justify-between gap-4 ${
                          !isUnlocked
                            ? 'border-slate-200 bg-slate-100/80 text-slate-400 cursor-not-allowed'
                            : isMastered
                              ? 'btn-3d border-emerald-400 bg-white shadow-[0_5px_0_#10b981] cursor-pointer'
                              : hasStarted
                                ? 'btn-3d border-amber-300 bg-white shadow-[0_5px_0_#f59e0b] cursor-pointer'
                                : 'btn-3d border-slate-200 bg-white hover:border-teal-400 shadow-[0_4px_0_#cbd5e1] cursor-pointer'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div
                            className={`w-16 h-16 rounded-2xl flex items-center justify-center font-display text-4xl font-extrabold transition-transform ${
                              !isUnlocked
                                ? 'bg-slate-200 text-slate-400'
                                : 'text-white shadow-[inset_0_-4px_0_rgba(15,23,42,0.2)] group-hover:scale-105'
                            }`}
                            style={isUnlocked ? { backgroundColor: letter.accentHex } : undefined}
                          >
                            {letter.isolated}
                          </div>

                          <div className="flex flex-col items-end gap-1">
                            <span className="text-xs font-semibold text-slate-500 tabular-nums">
                              الْمَحَطَّةُ {toArabicDigits(letter.order)}
                            </span>
                            {!isUnlocked ? (
                              <Lock className="w-5 h-5 text-slate-400" aria-label="مغلق" />
                            ) : isMastered ? (
                              <Award className="w-6 h-6 text-amber-500" aria-label="وسام الإتقان" />
                            ) : (
                              <Gem
                                className="w-5 h-5 opacity-40"
                                style={{ color: letter.gemColor }}
                                aria-hidden="true"
                              />
                            )}
                          </div>
                        </div>

                        <div>
                          <h3 className="font-display text-xl font-extrabold text-slate-900">
                            {letter.name}
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5">
                            <span>{letter.sourcePageArabic}</span>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span>{letter.gemName}</span>
                          </p>
                        </div>

                        <div className="space-y-2 pt-2 border-t border-slate-100">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-0.5" aria-label={`${displayStars} من ٣ نجوم`}>
                              {[1, 2, 3].map((n) => (
                                <Star
                                  key={n}
                                  className={`w-4 h-4 ${
                                    n <= displayStars
                                      ? 'fill-amber-400 text-amber-500'
                                      : 'text-slate-200'
                                  }`}
                                />
                              ))}
                            </div>
                            <span className="text-xs font-bold text-slate-700 tabular-nums">
                              {prog?.completionPercent ?? 0}%
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 text-xs font-semibold">
                            {!isUnlocked && lockReason ? (
                              <span className="text-slate-600">{getLockedLetterMessage(lid, lockReason)}</span>
                            ) : isMastered ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>مُتْقَنٌ ({prog.bestAssessmentMastery}%)</span>
                              </span>
                            ) : hasStarted ? (
                              <span className="text-amber-700">
                                قَيْدَ الْمُغَامَرَةِ · {prog.completedGames.length} تَحَدِّيَاتٍ
                              </span>
                            ) : (
                              <span className="text-teal-700">جَاهِزٌ لِلِاسْتِكْشَافِ</span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Comprehensive Unit Review Adventure Gate */}
                {(() => {
                  const reviewUnlocked = isUnitReviewUnlockedForStudent(
                    unit.letterIds,
                    student.letterProgress,
                  );
                  return (
                    <div
                      id={`unit-review-${unit.id}`}
                      className={`rounded-2xl border px-5 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 ${
                        reviewUnlocked
                          ? 'border-slate-200 bg-white'
                          : 'border-slate-200 bg-slate-100/80 text-slate-500'
                      }`}
                    >
                      <div className="flex items-center gap-3.5">
                        <div
                          className="w-11 h-11 rounded-xl flex items-center justify-center text-white shrink-0"
                          style={{ backgroundColor: reviewUnlocked ? unit.gemColor : '#94A3B8' }}
                        >
                          {reviewUnlocked ? <Sparkles className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
                        </div>
                        <div>
                          <h3 className={`font-display text-base sm:text-lg font-extrabold ${reviewUnlocked ? 'text-slate-900' : 'text-slate-600'}`}>
                            مُغَامَرَةُ الْمُرَاجَعَةِ الشَّامِلَةِ — {unit.title}
                          </h3>
                          <p className="text-xs sm:text-sm text-slate-600 tabular-nums">
                            {!reviewUnlocked
                              ? 'تُفْتَحُ بَعْدَ إِتْقَانِ جَمِيعِ حُرُوفِ هَذَا الْمِحْوَرِ بِالتَّرْتِيبِ.'
                              : reviewDone
                                ? `أُكْمِلَتْ بِإِتْقَانِ ${reviewDone.bestMastery}% · ${reviewDone.stars} نُجُومٍ`
                                : 'تَحَدٍّ جَامِعٌ لِجَمِيعِ حُرُوفِ الْمِحْوَرِ بَعْدَ التَّدَرُّبِ عَلَيْهَا.'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!reviewUnlocked}
                        onClick={() => {
                          if (!reviewUnlocked) return;
                          audioEngine.playSfx('start');
                          onSelectReview(unit.reviewId);
                        }}
                        className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold whitespace-nowrap shrink-0 ${
                          reviewUnlocked
                            ? 'btn-3d bg-slate-900 hover:bg-slate-800 text-white shadow-[0_3px_0_#334155] cursor-pointer'
                            : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        {reviewUnlocked ? <Play className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                        <span>
                          {!reviewUnlocked
                            ? 'مُغْلَقَةٌ'
                            : reviewDone
                              ? 'إِعَادَةُ الْمُرَاجَعَةِ'
                              : 'ابْدَأِ الْمُرَاجَعَةَ'}
                        </span>
                      </button>
                    </div>
                  );
                })()}
              </section>
            );
          })}
        </div>
      </main>
    </div>
  );
};
