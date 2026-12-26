import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  Blocks,
  BookOpen,
  CheckCircle2,
  Compass,
  Crown,
  Gem,
  Lock,
  Printer,
  Puzzle,
  Star,
  UserRoundPen,
  Volume2,
} from 'lucide-react';
import { LETTERS_LIST } from '../data/letters/index';
import { ADAPTIVE_LEVEL_INFO, BADGE_DEFINITIONS, SKILL_LABELS } from '../data/units';
import { updateStudentAvatar } from '../services/api';
import type { AppSettings, LetterId, LetterOverride, SkillKey, StudentProfile } from '../types';
import { formatArabicDate, toArabicDigits } from '../utils/arabic';
import { audioEngine } from '../utils/audio';
import { getLetterLockReason, getLockedLetterMessage } from '../utils/progression';
import { OMANI_AVATARS, OmaniAvatar } from './OmaniAvatar';

interface TreasuresRoomProps {
  student: StudentProfile;
  settings: AppSettings;
  overrides: Partial<Record<LetterId, LetterOverride>>;
  onStudentUpdated: (next: StudentProfile) => void;
  onSelectLetter: (letterId: LetterId) => void;
  onBackToMap: () => void;
}

const SKILL_KEYS: SkillKey[] = [
  'visual_recognition',
  'letter_forms',
  'sound_discrimination',
  'syllable_synthesis',
  'word_reading',
];

function renderBadgeIcon(
  icon: 'compass' | 'volume' | 'blocks' | 'book' | 'puzzle' | 'crown',
  className = 'w-7 h-7',
) {
  switch (icon) {
    case 'compass': return <Compass className={className} />;
    case 'volume': return <Volume2 className={className} />;
    case 'blocks': return <Blocks className={className} />;
    case 'book': return <BookOpen className={className} />;
    case 'puzzle': return <Puzzle className={className} />;
    case 'crown': return <Crown className={className} />;
  }
}

const EvolvingPalaceSvg: React.FC<{ masteredCount: number }> = ({ masteredCount }) => {
  const tier =
    masteredCount >= 20
      ? 5
      : masteredCount >= 13
        ? 4
        : masteredCount >= 8
          ? 3
          : masteredCount >= 4
            ? 2
            : masteredCount >= 1
              ? 1
              : 0;

  const tierTitle = [
    'أَسَاسُ الْقَصْرِ السِّحْرِيِّ (٠ جَوَاهِرَ)',
    'بَوَّابَةُ النُّورِ الْأُولَى (١–٣ جَوَاهِرَ)',
    'أَبْرَاجُ الْحَدِيقَةِ الْمُضِيئَةِ (٤–٧ جَوَاهِرَ)',
    'قِبَابُ الْقَارِئِ الْمَاهِرِ (٨–١٢ جَوْهَرَةً)',
    'الْقَلْعَةُ الذَّهَبِيَّةُ السَّاطِعَةُ (١٣–١٩ جَوْهَرَةً)',
    'قَصْرُ التَّاجِ الْمَكْتَمِلُ (٢٠ / ٢٠ جَوْهَرَةً)',
  ][tier];

  return (
    <div className="space-y-2 text-center">
      <svg
        viewBox="0 0 560 270"
        className="w-full h-auto rounded-2xl border border-sky-100"
        role="img"
        aria-label={tierTitle}
      >
        <defs>
          <linearGradient id="palaceSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={tier >= 4 ? '#0284C7' : '#38BDF8'} />
            <stop offset="68%" stopColor={tier >= 3 ? '#BAE6FD' : '#E0F2FE'} />
            <stop offset="100%" stopColor="#FEF3C7" />
          </linearGradient>
          <linearGradient id="islandRock" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#B45309" />
            <stop offset="100%" stopColor="#78350F" />
          </linearGradient>
          <linearGradient id="castleWall" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFFBEB" />
            <stop offset="100%" stopColor="#F3E2C3" />
          </linearGradient>
        </defs>

        <rect width="560" height="270" fill="url(#palaceSky)" />

        {/* Radiant halo when near/complete */}
        {tier >= 4 && (
          <circle cx="280" cy="128" r={tier === 5 ? 105 : 82} fill="#FDE68A" opacity="0.32" />
        )}

        {/* Soft clouds */}
        <g fill="#FFFFFF" opacity="0.88">
          <circle cx="88" cy="64" r="19" />
          <circle cx="108" cy="58" r="23" />
          <circle cx="130" cy="66" r="17" />
          <circle cx="436" cy="58" r="18" />
          <circle cx="456" cy="52" r="24" />
          <circle cx="480" cy="60" r="17" />
        </g>

        {/* Floating grassy island */}
        <path d="M96 205 Q280 264 464 205 L432 232 Q280 268 128 232 Z" fill="url(#islandRock)" />
        <ellipse cx="280" cy="204" rx="194" ry="24" fill="#16A34A" />
        <ellipse cx="280" cy="200" rx="176" ry="17" fill="#22C55E" />

        {/* Waterfall unlocked at tier 2 */}
        {tier >= 2 && (
          <path d="M356 210 Q368 238 362 270 L344 270 Q348 238 340 212 Z" fill="#38BDF8" opacity="0.82" />
        )}

        {/* Side wing walls unlocked at tier 2 */}
        {tier >= 2 && (
          <g>
            <rect x="148" y="138" width="66" height="62" rx="4" fill="url(#castleWall)" stroke="#D6BE96" strokeWidth="2" />
            <rect x="346" y="138" width="66" height="62" rx="4" fill="url(#castleWall)" stroke="#D6BE96" strokeWidth="2" />
            <path d="M144 138 Q181 102 218 138 Z" fill="#0E7490" />
            <path d="M342 138 Q379 102 416 138 Z" fill="#0E7490" />
            <rect x="173" y="156" width="16" height="24" rx="8" fill={tier >= 3 ? '#FBBF24' : '#334155'} />
            <rect x="371" y="156" width="16" height="24" rx="8" fill={tier >= 3 ? '#FBBF24' : '#334155'} />
          </g>
        )}

        {/* Tall royal flank towers unlocked at tier 3 */}
        {tier >= 3 && (
          <g>
            <rect x="122" y="110" width="38" height="92" rx="4" fill="url(#castleWall)" stroke="#D6BE96" strokeWidth="2" />
            <rect x="400" y="110" width="38" height="92" rx="4" fill="url(#castleWall)" stroke="#D6BE96" strokeWidth="2" />
            <path d="M118 110 Q141 78 164 110 Z" fill="#D97706" />
            <path d="M396 110 Q419 78 442 110 Z" fill="#D97706" />
            <line x1="141" y1="78" x2="141" y2="58" stroke="#92400E" strokeWidth="2.5" />
            <polygon points="141,58 162,65 141,72" fill="#EF4444" />
            <line x1="419" y1="78" x2="419" y2="58" stroke="#92400E" strokeWidth="2.5" />
            <polygon points="419,58 440,65 419,72" fill="#10B981" />
          </g>
        )}

        {/* Central keep — always present, richly detailed from tier 1 upward */}
        <rect x="208" y={tier >= 1 ? 108 : 148} width="144" height={tier >= 1 ? 94 : 54} rx="6" fill="url(#castleWall)" stroke="#C7AC7E" strokeWidth="2" />

        {/* Central dome unlocked at tier 1, upgraded with golden finial at tier 4 */}
        {tier >= 1 ? (
          <g>
            <path d="M222 108 Q280 42 338 108 Z" fill={tier >= 4 ? '#0F766E' : '#0891B2'} />
            <circle cx="280" cy="64" r="7" fill="#F59E0B" />
            <line x1="280" y1="57" x2="280" y2="40" stroke="#B45309" strokeWidth="3" />
          </g>
        ) : (
          <g fill="#E5D0AC">
            <rect x="214" y="138" width="20" height="12" rx="2" />
            <rect x="248" y="138" width="20" height="12" rx="2" />
            <rect x="292" y="138" width="20" height="12" rx="2" />
            <rect x="326" y="138" width="20" height="12" rx="2" />
          </g>
        )}

        {/* Glowing arched door */}
        <path
          d="M254 202 L254 162 Q280 138 306 162 L306 202 Z"
          fill={tier >= 1 ? '#F59E0B' : '#7C4A21'}
          stroke="#92400E"
          strokeWidth="2.5"
        />
        {tier >= 1 && (
          <path d="M262 200 L262 166 Q280 148 298 166 L298 200 Z" fill="#FEF3C7" opacity="0.7" />
        )}

        {/* Blooming garden trees */}
        <g>
          <rect x="178" y="182" width="7" height="20" fill="#78350F" />
          <circle cx="181" cy="176" r="14" fill="#15803D" />
          <rect x="380" y="182" width="7" height="20" fill="#78350F" />
          <circle cx="383" cy="176" r="14" fill="#15803D" />
          {tier >= 3 && (
            <>
              <circle cx="176" cy="173" r="3" fill="#F43F5E" />
              <circle cx="187" cy="178" r="3" fill="#FBBF24" />
              <circle cx="378" cy="173" r="3" fill="#FBBF24" />
              <circle cx="389" cy="178" r="3" fill="#F43F5E" />
            </>
          )}
        </g>

        {/* Crown floating above the completed palace */}
        {tier === 5 && (
          <path
            d="M258 34 L264 16 L280 26 L296 16 L302 34 Z"
            fill="#F59E0B"
            stroke="#B45309"
            strokeWidth="2"
          />
        )}

        {/* Sparkling gem dots along arch matching recovered count */}
        {LETTERS_LIST.slice(0, masteredCount).map((l, i) => {
          const angle = Math.PI + ((i + 0.5) / 20) * Math.PI;
          const x = 280 + Math.cos(angle) * 212;
          const y = 198 + Math.sin(angle) * 145;
          return <circle key={l.id} cx={x} cy={y} r="5.5" fill={l.gemColor} stroke="#FFFFFF" strokeWidth="1.5" />;
        })}
      </svg>
      <p className="font-display text-sm font-bold text-teal-900">{tierTitle}</p>
    </div>
  );
};

export const TreasuresRoom: React.FC<TreasuresRoomProps> = ({
  student,
  settings,
  overrides,
  onStudentUpdated,
  onSelectLetter,
  onBackToMap,
}) => {
  const [editingAvatar, setEditingAvatar] = useState(false);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [selectedCertTitle, setSelectedCertTitle] = useState<string>(() => {
    const firstEarned = BADGE_DEFINITIONS.find((b) => student.badges.includes(b.id));
    return firstEarned ? firstEarned.title : 'شَهَادَةُ بَطَلِ مَمْلَكَةِ الْحُرُوفِ';
  });

  const levelInfo = ADAPTIVE_LEVEL_INFO[student.adaptiveLevel];
  const todayLabel = useMemo(() => formatArabicDate(new Date().toISOString()), []);

  const certificateChoices = useMemo(() => {
    const base = [{ id: 'general', title: 'شَهَادَةُ بَطَلِ مَمْلَكَةِ الْحُرُوفِ' }];
    BADGE_DEFINITIONS.forEach((b) => {
      if (student.badges.includes(b.id)) {
        base.push({ id: b.id, title: b.title });
      }
    });
    return base;
  }, [student.badges]);

  const handleChooseAvatar = async (avatarId: string) => {
    if (savingAvatar) return;
    setSavingAvatar(true);
    audioEngine.playSfx('star');
    try {
      const res = await updateStudentAvatar(avatarId);
      onStudentUpdated(res.student);
      setEditingAvatar(false);
    } catch {
      // leave current avatar untouched on failure
    } finally {
      setSavingAvatar(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 no-print">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => {
              audioEngine.playSfx('click');
              onBackToMap();
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3.5 py-2 text-sm font-bold text-slate-800 cursor-pointer whitespace-nowrap"
          >
            <ArrowRight className="w-4 h-4" />
            <span>خَرِيطَةُ الْمَمْلَكَةِ</span>
          </button>

          <h1 className="font-display text-lg sm:text-xl font-extrabold text-teal-900">
            غُرْفَةُ كُنُوزِي وَإِنْجَازَاتِي
          </h1>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-600 px-4 py-2 text-sm font-bold text-white cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span className="hidden sm:inline">طِبَاعَةُ الشَّهَادَةِ</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 py-7 space-y-8">
        {/* Profile summary + palace growth */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch no-print">
          <div className="lg:col-span-5 rounded-3xl border border-slate-200 bg-white p-6 flex flex-col justify-between gap-5">
            <div className="flex items-center gap-4">
              <OmaniAvatar avatarId={student.avatarId} size={86} className="shadow-sm" />
              <div>
                <p className="text-xs font-bold text-teal-800">{levelInfo.title}</p>
                <h2 className="font-display text-2xl font-extrabold text-slate-900">
                  {student.name}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">{levelInfo.description}</p>
                <button
                  type="button"
                  onClick={() => setEditingAvatar((v) => !v)}
                  className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-sky-800 hover:underline cursor-pointer"
                >
                  <UserRoundPen className="w-3.5 h-3.5" />
                  <span>{editingAvatar ? 'إغلاق الشخصيات' : 'تغيير الشخصية'}</span>
                </button>
              </div>
            </div>

            {editingAvatar && (
              <div className="grid grid-cols-3 gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3">
                {OMANI_AVATARS.map((av) => (
                  <button
                    key={av.id}
                    type="button"
                    disabled={savingAvatar}
                    onClick={() => void handleChooseAvatar(av.id)}
                    className={`rounded-xl border-2 p-2 flex flex-col items-center gap-1 cursor-pointer bg-white ${
                      student.avatarId === av.id ? 'border-amber-500' : 'border-slate-200'
                    }`}
                  >
                    <OmaniAvatar avatarId={av.id} size={48} />
                    <span className="text-xs font-bold text-slate-800">{av.name}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-3 gap-3 border-t border-slate-100 pt-4 text-center">
              <div className="rounded-2xl bg-amber-50 p-3">
                <Star className="w-5 h-5 fill-amber-400 text-amber-500 mx-auto" />
                <p className="mt-1 font-display text-xl font-extrabold text-slate-900 tabular-nums">
                  {student.totalStars}
                </p>
                <p className="text-[11px] font-semibold text-slate-600">النُّجُومُ</p>
              </div>
              <div className="rounded-2xl bg-emerald-50 p-3">
                <Gem className="w-5 h-5 text-emerald-600 mx-auto" />
                <p className="mt-1 font-display text-xl font-extrabold text-slate-900 tabular-nums">
                  {student.masteredLettersCount} / 20
                </p>
                <p className="text-[11px] font-semibold text-slate-600">الْجَوَاهِرُ</p>
              </div>
              <div className="rounded-2xl bg-sky-50 p-3">
                <Award className="w-5 h-5 text-sky-600 mx-auto" />
                <p className="mt-1 font-display text-xl font-extrabold text-slate-900 tabular-nums">
                  {student.badges.length} / {BADGE_DEFINITIONS.length}
                </p>
                <p className="text-[11px] font-semibold text-slate-600">الْأَوْسِمَةُ</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-3xl border border-slate-200 bg-white p-6 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-xl font-extrabold text-slate-900">
                قَصْرُ الْقَارِئِ الصَّغِيرِ
              </h2>
              <span className="text-xs font-bold text-slate-500 tabular-nums">
                التَّقَدُّمُ الْعَامُّ: {student.overallProgressPercent}%
              </span>
            </div>
            <EvolvingPalaceSvg masteredCount={student.masteredLettersCount} />
          </div>
        </section>

        {/* 20-Gem Vault in exact curriculum order */}
        <section className="rounded-3xl border border-slate-200 bg-white p-6 space-y-4 no-print">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-extrabold text-slate-900">
                خَزِينَةُ الْجَوَاهِرِ الْعِشْرِينَ
              </h2>
              <p className="text-sm text-slate-600">
                كُلَّمَا أَتْقَنْتَ حَرْفًا فِي «أَتَحَدَّى نَفْسِي» أَضَاءَتْ جَوْهَرَتُهُ هُنَا.
              </p>
            </div>
            <span className="font-display text-base font-extrabold text-teal-800 tabular-nums">
              {toArabicDigits(student.masteredLettersCount)} مِنْ ٢٠
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3">
            {LETTERS_LIST.map((letter) => {
              const prog = student.letterProgress[letter.id];
              const lit = Boolean(prog?.mastered);
              const lockReason = getLetterLockReason(letter.id, student.letterProgress, overrides);
              const isUnlocked = lockReason === null;
              return (
                <button
                  key={letter.id}
                  type="button"
                  disabled={!isUnlocked}
                  onClick={() => {
                    if (!isUnlocked) return;
                    onSelectLetter(letter.id);
                  }}
                  className={`relative rounded-2xl border-2 p-3.5 text-center space-y-1.5 transition-all ${
                    !isUnlocked
                      ? 'border-slate-200 bg-slate-100/80 text-slate-400 cursor-not-allowed'
                      : lit
                        ? 'border-emerald-300 bg-emerald-50/40 hover:scale-[1.02] cursor-pointer'
                        : 'border-dashed border-slate-200 bg-slate-50 text-slate-500 hover:border-teal-300 cursor-pointer'
                  }`}
                >
                  {!isUnlocked && (
                    <Lock className="w-3.5 h-3.5 text-slate-400 absolute top-2.5 left-2.5" aria-label="مغلق" />
                  )}
                  <div
                    className="mx-auto w-12 h-12 rounded-2xl flex items-center justify-center font-display text-2xl font-extrabold"
                    style={
                      lit
                        ? { backgroundColor: letter.gemColor, color: '#FFFFFF' }
                        : isUnlocked
                          ? { backgroundColor: letter.accentHex, color: '#FFFFFF', opacity: 0.78 }
                          : { backgroundColor: '#E2E8F0', color: '#94A3B8' }
                    }
                  >
                    {letter.isolated}
                  </div>
                  <p className={`font-display text-sm font-extrabold ${lit || isUnlocked ? 'text-slate-900' : 'text-slate-500'}`}>
                    {letter.name}
                  </p>
                  <p className="text-[11px] font-semibold leading-tight">
                    {!isUnlocked && lockReason
                      ? getLockedLetterMessage(letter.id, lockReason)
                      : lit
                        ? `${prog?.bestAssessmentMastery ?? 100}% · مُتْقَنٌ`
                        : 'جَاهِزٌ لِلِاسْتِكْشَافِ'}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Earned honors & badges */}
        <section className="space-y-4 no-print">
          <h2 className="font-display text-xl font-extrabold text-slate-900">
            الْأَوْسِمَةُ وَتَاجُ الْقَارِئِ الْمُبْدِعِ
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {BADGE_DEFINITIONS.map((badge) => {
              const earned = student.badges.includes(badge.id);
              return (
                <div
                  key={badge.id}
                  className={`rounded-2xl border-2 p-5 flex items-start gap-4 ${
                    earned ? 'border-amber-300 bg-white' : 'border-slate-200 bg-slate-100/70 opacity-80'
                  }`}
                >
                  <div
                    className="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 text-white"
                    style={{ backgroundColor: earned ? badge.color : '#94A3B8' }}
                  >
                    {renderBadgeIcon(badge.icon)}
                  </div>
                  <div className="space-y-1 flex-1 min-w-0">
                    <h3 className="font-display text-base font-extrabold text-slate-900">
                      {badge.title}
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{badge.conditionText}</p>
                    {earned ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCertTitle(badge.title);
                          window.setTimeout(() => window.print(), 120);
                        }}
                        className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>مُكْتَسَبٌ — اطْبَعِ الشَّهَادَةَ</span>
                      </button>
                    ) : (
                      <p className="text-xs font-semibold text-slate-500">قَيْدَ السَّعْيِ</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Core skill bars */}
        <section className="rounded-3xl border border-slate-200 bg-white p-6 space-y-4 no-print">
          <h2 className="font-display text-xl font-extrabold text-slate-900">
            مَهَارَاتِي الْقِرَائِيَّةُ وَالْكِتَابِيَّةُ
          </h2>
          <div className="space-y-4">
            {SKILL_KEYS.map((key) => {
              const val = student.skillScores[key];
              const pct = val ?? 0;
              const barColor =
                val === null
                  ? 'bg-slate-200'
                  : val >= settings.masteryThreshold
                    ? 'bg-emerald-500'
                    : val >= 60
                      ? 'bg-amber-400'
                      : 'bg-orange-500';
              return (
                <div key={key} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm font-bold">
                    <span className="text-slate-800">{SKILL_LABELS[key].title}</span>
                    <span className="text-slate-700 tabular-nums">
                      {val === null ? 'لَمْ يُقَسْ بَعْدُ' : `${val}%`}
                    </span>
                  </div>
                  <div className="h-3 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Printable formal Arabic appreciation certificate */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 no-print">
            <div>
              <h2 className="font-display text-xl font-extrabold text-slate-900">
                شَهَادَةُ التَّقْدِيرِ وَالتَّكْرِيمِ
              </h2>
              <p className="text-sm text-slate-600">
                اخْتَرْ عُنْوَانَ الشَّهَادَةِ وَاطْبَعْهَا أَوِ احْفَظْهَا كَمَلَفِّ PDF.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedCertTitle}
                onChange={(e) => setSelectedCertTitle(e.target.value)}
                aria-label="اختيار عنوان الشهادة"
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-bold text-slate-800"
              >
                {certificateChoices.map((c) => (
                  <option key={c.id} value={c.title}>
                    {c.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => window.print()}
                className="btn-3d inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 px-5 py-2.5 font-display text-sm font-extrabold text-slate-950 shadow-[0_3px_0_#b45309] cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-4 h-4" />
                <span>طِبَاعَةٌ / حِفْظُ PDF</span>
              </button>
            </div>
          </div>

          <div className="rounded-3xl border-[10px] border-double border-amber-500 bg-gradient-to-b from-amber-50/70 via-white to-teal-50/40 p-8 sm:p-12 text-center shadow-sm">
            <div className="border-2 border-teal-800/25 rounded-2xl p-6 sm:p-10 space-y-5">
              <div className="space-y-1">
                <p className="text-sm font-bold text-teal-900">{settings.schoolName}</p>
                <p className="text-xs font-semibold text-slate-600">
                  مِنَصَّةُ {settings.appTitle} — {settings.gradeLabel}
                  {student.section && student.section !== 'غير مُسنَد' ? ` (${student.section})` : ''}
                </p>
              </div>

              <div className="mx-auto w-16 h-16 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center border border-amber-300">
                <Crown className="w-9 h-9" />
              </div>

              <h3 className="font-display text-3xl sm:text-4xl font-extrabold text-amber-700">
                {selectedCertTitle}
              </h3>

              <p className="text-base sm:text-lg text-slate-700">
                تَتَشَرَّفُ الْمَدْرَسَةُ بِمَنْحِ هَذِهِ الشَّهَادَةِ لِلبَطَلِ الْمُبْدِعِ:
              </p>

              <p className="font-display text-3xl sm:text-4xl font-extrabold text-teal-950 border-b-2 border-amber-300 inline-block pb-2 px-8">
                {student.name}
              </p>

              <p className="mx-auto max-w-xl text-sm sm:text-base text-slate-700 leading-relaxed">
                تَقْدِيرًا لِاجْتِهَادِهِ وَتَمَيُّزِهِ فِي مُغَامَرَاتِ اللُّغَةِ الْعَرَبِيَّةِ «أُحِبُّ لُغَتِي»، حَيْثُ اسْتَعَادَ{' '}
                <strong>{toArabicDigits(student.masteredLettersCount)}</strong> مِنْ أَصْلِ ٢٠ جَوْهَرَةً لُغَوِيَّةً وَجَمَعَ{' '}
                <strong>{toArabicDigits(student.totalStars)}</strong> نَجْمَةً تَحْفِيزِيَّةً.
              </p>

              <div className="pt-6 grid grid-cols-2 gap-6 max-w-lg mx-auto text-sm">
                <div>
                  <p className="text-xs text-slate-500">إِعْدَادُ وَإِشْرَافُ الْمُعَلِّمَتَيْنِ</p>
                  <p className="mt-1 font-display text-lg font-extrabold text-slate-900">
                    {settings.teacherName}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">التَّارِيخُ</p>
                  <p className="mt-1 font-display text-base font-bold text-slate-900">
                    {todayLabel}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
