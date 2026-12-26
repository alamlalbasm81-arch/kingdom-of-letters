import React, { useState } from 'react';
import { isSafeMediaUrl } from '../utils/arabic';

const ICON_CATALOG: Record<string, { symbol: string; bg: string; ring: string; label: string }> = {
  house: { symbol: '🏡', bg: 'from-emerald-50 to-teal-100', ring: 'border-emerald-200', label: 'بيت' },
  door: { symbol: '🚪', bg: 'from-amber-50 to-orange-100', ring: 'border-amber-200', label: 'باب' },
  orange: { symbol: '🍊', bg: 'from-orange-50 to-amber-100', ring: 'border-orange-200', label: 'برتقال' },
  girl: { symbol: '👧🏽', bg: 'from-rose-50 to-pink-100', ring: 'border-rose-200', label: 'بنت' },
  child: { symbol: '🧒🏽', bg: 'from-sky-50 to-blue-100', ring: 'border-sky-200', label: 'طفل' },
  rope: { symbol: '🪢', bg: 'from-amber-50 to-yellow-100', ring: 'border-amber-200', label: 'حبل' },
  desk: { symbol: '🪑', bg: 'from-stone-100 to-amber-100', ring: 'border-stone-200', label: 'مكتب' },
  book: { symbol: '📖', bg: 'from-blue-50 to-indigo-100', ring: 'border-blue-200', label: 'كتاب' },
  milk: { symbol: '🥛', bg: 'from-sky-50 to-slate-100', ring: 'border-sky-200', label: 'لبن وحليب' },
  toy: { symbol: '🧸', bg: 'from-amber-50 to-rose-100', ring: 'border-amber-200', label: 'لعبة' },
  lemon: { symbol: '🍋', bg: 'from-yellow-50 to-lime-100', ring: 'border-yellow-200', label: 'ليمون' },
  pencil: { symbol: '✏️', bg: 'from-amber-50 to-sky-100', ring: 'border-amber-200', label: 'قلم' },
  camel: { symbol: '🐪', bg: 'from-amber-50 to-orange-100', ring: 'border-amber-200', label: 'جمل' },
  moon: { symbol: '🌙', bg: 'from-indigo-50 to-sky-100', ring: 'border-indigo-200', label: 'هلال وقمر' },
  water: { symbol: '💧', bg: 'from-cyan-50 to-sky-100', ring: 'border-cyan-200', label: 'ماء' },
  banana: { symbol: '🍌', bg: 'from-yellow-50 to-amber-100', ring: 'border-yellow-200', label: 'موز' },
  key: { symbol: '🔑', bg: 'from-amber-50 to-yellow-100', ring: 'border-amber-200', label: 'مفتاح' },
  sun: { symbol: '☀️', bg: 'from-amber-50 to-orange-100', ring: 'border-amber-200', label: 'شمس' },
  flag: { symbol: '🇴🇲', bg: 'from-emerald-50 to-rose-50', ring: 'border-emerald-200', label: 'علم عمان' },
  heart: { symbol: '❤️', bg: 'from-rose-50 to-red-100', ring: 'border-rose-200', label: 'أم' },
  desert: { symbol: '🏜️', bg: 'from-amber-50 to-orange-100', ring: 'border-amber-200', label: 'رمل' },
  pomegranate: { symbol: '🍎', bg: 'from-rose-50 to-red-100', ring: 'border-rose-200', label: 'رمان' },
  feather: { symbol: '🪶', bg: 'from-sky-50 to-teal-100', ring: 'border-sky-200', label: 'ريشة' },
  flower: { symbol: '🌸', bg: 'from-pink-50 to-rose-100', ring: 'border-pink-200', label: 'وردة وزهرة' },
  notebook: { symbol: '📓', bg: 'from-blue-50 to-sky-100', ring: 'border-blue-200', label: 'دفتر' },
  bear: { symbol: '🐻', bg: 'from-amber-50 to-stone-200', ring: 'border-amber-200', label: 'دب' },
  rooster: { symbol: '🐓', bg: 'from-orange-50 to-yellow-100', ring: 'border-orange-200', label: 'ديك' },
  school: { symbol: '🏫', bg: 'from-blue-50 to-amber-100', ring: 'border-blue-200', label: 'مدرسة' },
  hand: { symbol: '✋🏽', bg: 'from-amber-50 to-orange-100', ring: 'border-amber-200', label: 'يد' },
  fish: { symbol: '🐟', bg: 'from-cyan-50 to-blue-100', ring: 'border-cyan-200', label: 'سمكة' },
  clock: { symbol: '⏰', bg: 'from-sky-50 to-indigo-100', ring: 'border-sky-200', label: 'ساعة' },
  turtle: { symbol: '🐢', bg: 'from-emerald-50 to-lime-100', ring: 'border-emerald-200', label: 'سلحفاة' },
  mosque: { symbol: '🕌', bg: 'from-teal-50 to-amber-100', ring: 'border-teal-200', label: 'مسجد' },
  bell: { symbol: '🔔', bg: 'from-amber-50 to-yellow-100', ring: 'border-amber-200', label: 'جرس' },
  ball: { symbol: '⚽', bg: 'from-slate-50 to-emerald-100', ring: 'border-slate-200', label: 'كرة' },
  cup: { symbol: '🥤', bg: 'from-sky-50 to-cyan-100', ring: 'border-sky-200', label: 'كوب' },
  library: { symbol: '📚', bg: 'from-indigo-50 to-amber-100', ring: 'border-indigo-200', label: 'مكتبة' },
  window: { symbol: '🪟', bg: 'from-sky-50 to-blue-100', ring: 'border-sky-200', label: 'شباك' },
  palm: { symbol: '🌴', bg: 'from-emerald-50 to-lime-100', ring: 'border-emerald-200', label: 'نخلة' },
  lamp: { symbol: '💡', bg: 'from-yellow-50 to-amber-100', ring: 'border-yellow-200', label: 'نور' },
  star: { symbol: '⭐', bg: 'from-amber-50 to-yellow-100', ring: 'border-amber-200', label: 'نجمة' },
  toothbrush: { symbol: '🪥', bg: 'from-cyan-50 to-sky-100', ring: 'border-cyan-200', label: 'فرشاة' },
  butterfly: { symbol: '🦋', bg: 'from-sky-50 to-indigo-100', ring: 'border-sky-200', label: 'فراشة' },
  elephant: { symbol: '🐘', bg: 'from-slate-100 to-sky-100', ring: 'border-slate-200', label: 'فيل' },
  towel: { symbol: '🧺', bg: 'from-cyan-50 to-teal-100', ring: 'border-cyan-200', label: 'منشفة' },
  sparkles: { symbol: '🫧', bg: 'from-cyan-50 to-blue-100', ring: 'border-cyan-200', label: 'نظيف' },
  sheep: { symbol: '🐑', bg: 'from-slate-50 to-emerald-100', ring: 'border-slate-200', label: 'خروف' },
  dates: { symbol: '🌴', bg: 'from-amber-50 to-orange-100', ring: 'border-amber-200', label: 'تمر' },
  berry: { symbol: '🫐', bg: 'from-indigo-50 to-blue-100', ring: 'border-indigo-200', label: 'توت' },
  sink: { symbol: '🚰', bg: 'from-cyan-50 to-sky-100', ring: 'border-cyan-200', label: 'حوض' },
  whale: { symbol: '🐳', bg: 'from-sky-50 to-blue-100', ring: 'border-sky-200', label: 'حوت' },
  wave: { symbol: '🌊', bg: 'from-cyan-50 to-blue-100', ring: 'border-cyan-200', label: 'بحر' },
  salt: { symbol: '🧂', bg: 'from-slate-50 to-cyan-100', ring: 'border-slate-200', label: 'ملح' },
  apple: { symbol: '🍎', bg: 'from-red-50 to-rose-100', ring: 'border-red-200', label: 'تفاح' },
  boat: { symbol: '⛵', bg: 'from-sky-50 to-cyan-100', ring: 'border-sky-200', label: 'قارب' },
  cat: { symbol: '🐱', bg: 'from-amber-50 to-orange-100', ring: 'border-amber-200', label: 'قط' },
  scissors: { symbol: '✂️', bg: 'from-slate-100 to-sky-100', ring: 'border-slate-200', label: 'مقص' },
  plate: { symbol: '🍽️', bg: 'from-teal-50 to-sky-100', ring: 'border-teal-200', label: 'طبق' },
  shop: { symbol: '🏪', bg: 'from-amber-50 to-teal-100', ring: 'border-amber-200', label: 'سوق' },
  oil: { symbol: '🫒', bg: 'from-lime-50 to-emerald-100', ring: 'border-lime-200', label: 'زيت' },
  carrot: { symbol: '🥕', bg: 'from-orange-50 to-amber-100', ring: 'border-orange-200', label: 'جزر' },
  garden: { symbol: '🌻', bg: 'from-emerald-50 to-yellow-100', ring: 'border-emerald-200', label: 'مزرعة' },
  bread: { symbol: '🥖', bg: 'from-amber-50 to-yellow-100', ring: 'border-amber-200', label: 'خبز' },
  stethoscope: { symbol: '🩺', bg: 'from-sky-50 to-teal-100', ring: 'border-sky-200', label: 'طبيب' },
  bird: { symbol: '🐦', bg: 'from-sky-50 to-cyan-100', ring: 'border-sky-200', label: 'طائر' },
  rain: { symbol: '🌧️', bg: 'from-sky-100 to-blue-100', ring: 'border-sky-200', label: 'مطر' },
  comb: { symbol: '🪮', bg: 'from-cyan-50 to-amber-100', ring: 'border-cyan-200', label: 'مشط' },
  rug: { symbol: '🧶', bg: 'from-orange-50 to-rose-100', ring: 'border-orange-200', label: 'بساط' },
  rabbit: { symbol: '🐇', bg: 'from-stone-50 to-emerald-100', ring: 'border-stone-200', label: 'أرنب' },
  rice: { symbol: '🍚', bg: 'from-amber-50 to-stone-100', ring: 'border-amber-200', label: 'أرز' },
  pear: { symbol: '🍐', bg: 'from-lime-50 to-green-100', ring: 'border-lime-200', label: 'إجاص' },
  kettle: { symbol: '🫖', bg: 'from-amber-50 to-cyan-100', ring: 'border-amber-200', label: 'إبريق' },
  salad: { symbol: '🥗', bg: 'from-green-50 to-emerald-100', ring: 'border-green-200', label: 'غذاء صحي' },
  cheese: { symbol: '🧀', bg: 'from-yellow-50 to-amber-100', ring: 'border-yellow-200', label: 'جبن' },
  tree: { symbol: '🌳', bg: 'from-emerald-50 to-green-100', ring: 'border-emerald-200', label: 'شجرة' },
  snowflake: { symbol: '❄️', bg: 'from-sky-50 to-cyan-100', ring: 'border-sky-200', label: 'ثلج' },
  chicken: { symbol: '🍗', bg: 'from-orange-50 to-amber-100', ring: 'border-orange-200', label: 'دجاج' },
  bowl: { symbol: '🥣', bg: 'from-amber-50 to-orange-100', ring: 'border-amber-200', label: 'وعاء' },
  peach: { symbol: '🍑', bg: 'from-orange-50 to-rose-100', ring: 'border-orange-200', label: 'خوخ' },
  beans: { symbol: '🫘', bg: 'from-amber-50 to-stone-200', ring: 'border-amber-200', label: 'فول' },
  bucket: { symbol: '🪣', bg: 'from-cyan-50 to-sky-100', ring: 'border-cyan-200', label: 'دلو' },
  melon: { symbol: '🍈', bg: 'from-lime-50 to-amber-100', ring: 'border-lime-200', label: 'شمام' },
  tea: { symbol: '🍵', bg: 'from-amber-50 to-emerald-100', ring: 'border-amber-200', label: 'شاي' },
  apricot: { symbol: '🍑', bg: 'from-amber-50 to-orange-100', ring: 'border-amber-200', label: 'مشمش' },
  nest: { symbol: '🪹', bg: 'from-amber-50 to-lime-100', ring: 'border-amber-200', label: 'عش' },
  grapes: { symbol: '🍇', bg: 'from-purple-50 to-violet-100', ring: 'border-purple-200', label: 'عنب' },
  honey: { symbol: '🍯', bg: 'from-amber-50 to-yellow-100', ring: 'border-amber-200', label: 'عسل' },
  mint: { symbol: '🌿', bg: 'from-emerald-50 to-green-100', ring: 'border-emerald-200', label: 'نعناع' },
  envelope: { symbol: '✉️', bg: 'from-sky-50 to-amber-100', ring: 'border-sky-200', label: 'ظرف' },
  umbrella: { symbol: '☂️', bg: 'from-sky-50 to-indigo-100', ring: 'border-sky-200', label: 'مظلة' },
  lunchbox: { symbol: '🍱', bg: 'from-emerald-50 to-amber-100', ring: 'border-emerald-200', label: 'حافظ' },
};

export const AVAILABLE_WORD_ICONS = Object.keys(ICON_CATALOG);

interface WordIllustrationProps {
  icon: string;
  alt?: string;
  customImageUrl?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_MAP = {
  sm: 'w-12 h-12 text-2xl rounded-xl',
  md: 'w-16 h-16 text-4xl rounded-2xl',
  lg: 'w-22 h-22 text-5xl rounded-2xl',
  xl: 'w-28 h-28 text-6xl rounded-3xl',
};

export const WordIllustration: React.FC<WordIllustrationProps> = ({
  icon,
  alt,
  customImageUrl,
  size = 'md',
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const entry = ICON_CATALOG[icon] ?? {
    symbol: '📘',
    bg: 'from-sky-50 to-blue-100',
    ring: 'border-sky-200',
    label: alt || 'صورة تعليمية',
  };

  if (customImageUrl && isSafeMediaUrl(customImageUrl) && !imgFailed) {
    return (
      <div
        className={`relative overflow-hidden border bg-gradient-to-br ${entry.bg} ${entry.ring} ${SIZE_MAP[size]} flex items-center justify-center shrink-0 ${className}`}
      >
        <img
          src={customImageUrl}
          alt={alt || entry.label}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      role="img"
      aria-label={alt || entry.label}
      className={`border bg-gradient-to-br ${entry.bg} ${entry.ring} ${SIZE_MAP[size]} flex items-center justify-center shrink-0 shadow-[inset_0_-3px_0_rgba(15,23,42,0.06)] select-none ${className}`}
    >
      <span className="leading-none drop-shadow-xs">{entry.symbol}</span>
    </div>
  );
};
