import React from 'react';

export interface AvatarDefinition {
  id: string;
  name: string;
  role: 'boy' | 'girl';
  skin: string;
  cheeks: string;
  bgFrom: string;
  bgTo: string;
  primary: string;
  accent: string;
  pattern: string;
  hair: string;
}

export const OMANI_AVATARS: AvatarDefinition[] = [
  {
    id: 'salim',
    name: 'سَالِم',
    role: 'boy',
    skin: '#EBC29B',
    cheeks: '#F29A90',
    bgFrom: '#DBEAFE',
    bgTo: '#BAE6FD',
    primary: '#0F766E',
    accent: '#F59E0B',
    pattern: '#CCFBF1',
    hair: '#292524',
  },
  {
    id: 'maryam',
    name: 'مَرْيَم',
    role: 'girl',
    skin: '#F1CBA8',
    cheeks: '#F4979C',
    bgFrom: '#FCE7F3',
    bgTo: '#FDE68A',
    primary: '#BE185D',
    accent: '#F59E0B',
    pattern: '#FBCFE8',
    hair: '#27272A',
  },
  {
    id: 'hamad',
    name: 'حَمَد',
    role: 'boy',
    skin: '#DDA87B',
    cheeks: '#E88B7D',
    bgFrom: '#D1FAE5',
    bgTo: '#A7F3D0',
    primary: '#1D4ED8',
    accent: '#FBBF24',
    pattern: '#DBEAFE',
    hair: '#1C1917',
  },
  {
    id: 'aisha',
    name: 'عَائِشَة',
    role: 'girl',
    skin: '#E6B78E',
    cheeks: '#F0908E',
    bgFrom: '#CCFBF1',
    bgTo: '#BAE6FD',
    primary: '#0369A1',
    accent: '#FBBF24',
    pattern: '#E0F2FE',
    hair: '#292524',
  },
  {
    id: 'yusuf',
    name: 'يُوسُف',
    role: 'boy',
    skin: '#F2CEAD',
    cheeks: '#F59E9A',
    bgFrom: '#FEF3C7',
    bgTo: '#FED7AA',
    primary: '#9A3412',
    accent: '#FACC15',
    pattern: '#FFEDD5',
    hair: '#3F2E21',
  },
  {
    id: 'fatima',
    name: 'فَاطِمَة',
    role: 'girl',
    skin: '#DFAC80',
    cheeks: '#EC8D89',
    bgFrom: '#EDE9FE',
    bgTo: '#DDD6FE',
    primary: '#6D28D9',
    accent: '#F59E0B',
    pattern: '#EDE9FE',
    hair: '#1F2937',
  },
];

export function getAvatarById(id?: string): AvatarDefinition {
  return OMANI_AVATARS.find((a) => a.id === id) ?? OMANI_AVATARS[0];
}

interface OmaniAvatarProps {
  avatarId?: string;
  size?: number;
  className?: string;
}

/** Crisp illustrated Omani cartoon child avatar (kumma + dishdasha / embroidered shayla + dress). */
export const OmaniAvatar: React.FC<OmaniAvatarProps> = ({ avatarId, size = 64, className = '' }) => {
  const av = getAvatarById(avatarId);
  const gradId = `av_bg_${av.id}_${size}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      role="img"
      aria-label={`شخصية ${av.name}`}
      className={`shrink-0 rounded-full select-none ${className}`}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={av.bgFrom} />
          <stop offset="100%" stopColor={av.bgTo} />
        </linearGradient>
      </defs>

      <circle cx="60" cy="60" r="58" fill={`url(#${gradId})`} stroke="#FFFFFF" strokeWidth="4" />

      {av.role === 'girl' ? (
        <>
          {/* Outer draped Omani shayla */}
          <path
            d="M24 68 C22 34 38 18 60 18 C82 18 98 34 96 68 L100 112 C84 118 36 118 20 112 Z"
            fill={av.primary}
          />
          {/* Embroidered gold edge */}
          <path
            d="M28 66 C27 38 41 24 60 24 C79 24 93 38 92 66"
            fill="none"
            stroke={av.accent}
            strokeWidth="3.5"
            strokeDasharray="6 4"
            strokeLinecap="round"
          />
          {/* Dress bodice */}
          <path d="M26 112 C30 92 43 86 60 86 C77 86 90 92 94 112 Z" fill={av.primary} />
          <path d="M46 89 L60 104 L74 89" fill="none" stroke={av.accent} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="60" cy="95" r="3" fill={av.pattern} />
          {/* Neck */}
          <rect x="52" y="79" width="16" height="12" rx="6" fill={av.skin} />
          {/* Face */}
          <circle cx="60" cy="59" r="26" fill={av.skin} />
          {/* Subtle peeking hair arc */}
          <path d="M36 52 C40 36 80 36 84 52 C74 44 46 44 36 52 Z" fill={av.hair} />
          {/* Small gold floral forehead gem */}
          <circle cx="60" cy="36" r="3.2" fill={av.accent} />
        </>
      ) : (
        <>
          {/* Omani ivory Dishdasha shoulders */}
          <path d="M20 114 C25 90 40 84 60 84 C80 84 95 90 100 114 Z" fill="#FFFFFF" />
          <path d="M48 85 C53 91 67 91 72 85" fill="none" stroke={av.primary} strokeWidth="3.5" strokeLinecap="round" />
          {/* Traditional Omani Furakha tassel */}
          <path d="M60 90 L66 105" stroke={av.accent} strokeWidth="3" strokeLinecap="round" />
          <circle cx="66.5" cy="106.5" r="3.2" fill={av.primary} />
          {/* Neck */}
          <rect x="52" y="77" width="16" height="12" rx="6" fill={av.skin} />
          {/* Ears */}
          <circle cx="33" cy="61" r="5.5" fill={av.skin} />
          <circle cx="87" cy="61" r="5.5" fill={av.skin} />
          {/* Face */}
          <circle cx="60" cy="59" r="26" fill={av.skin} />
          {/* Short dark hair rim */}
          <path d="M34 53 C35 42 44 37 60 37 C76 37 85 42 86 53 C78 46 42 46 34 53 Z" fill={av.hair} />
          {/* Embroidered Omani Kumma */}
          <path
            d="M34 48 L36 30 C37 22 47 18 60 18 C73 18 83 22 84 30 L86 48 Z"
            fill="#FFFFFF"
            stroke={av.primary}
            strokeWidth="2.5"
          />
          <rect x="35.5" y="34" width="49" height="8" rx="3" fill={av.primary} />
          <circle cx="45" cy="38" r="2.2" fill={av.accent} />
          <circle cx="55" cy="38" r="2.2" fill={av.pattern} />
          <circle cx="65" cy="38" r="2.2" fill={av.accent} />
          <circle cx="75" cy="38" r="2.2" fill={av.pattern} />
          <path d="M40 27 L48 25 L56 28 L64 25 L72 28 L80 26" fill="none" stroke={av.primary} strokeWidth="2.2" strokeLinecap="round" />
        </>
      )}

      {/* Bright friendly cartoon eyes */}
      <ellipse cx="49" cy="58" rx="4.2" ry="4.8" fill="#1E293B" />
      <ellipse cx="71" cy="58" rx="4.2" ry="4.8" fill="#1E293B" />
      <circle cx="50.6" cy="56.2" r="1.6" fill="#FFFFFF" />
      <circle cx="72.6" cy="56.2" r="1.6" fill="#FFFFFF" />

      {/* Warm brows */}
      <path d="M43 50 Q49 47 54 50" fill="none" stroke={av.hair} strokeWidth="2.3" strokeLinecap="round" />
      <path d="M66 50 Q71 47 77 50" fill="none" stroke={av.hair} strokeWidth="2.3" strokeLinecap="round" />

      {/* Rosy cheeks */}
      <ellipse cx="41" cy="66" rx="4.8" ry="2.8" fill={av.cheeks} opacity="0.65" />
      <ellipse cx="79" cy="66" rx="4.8" ry="2.8" fill={av.cheeks} opacity="0.65" />

      {/* Joyful smile */}
      <path d="M51 69 Q60 77 69 69" fill="none" stroke="#7C2D12" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
};
