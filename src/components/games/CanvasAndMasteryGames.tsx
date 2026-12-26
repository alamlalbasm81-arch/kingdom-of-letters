import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Eraser,
  Eye,
  EyeOff,
  Gem,
  Info,
  Lock,
  Star,
  Volume2,
} from 'lucide-react';
import { buildLetterAssessment } from '../../data/questionBuilder';
import type { AttemptAnswerSubmission, LetterData, QuizQuestion } from '../../types';
import { audioEngine } from '../../utils/audio';
import { HighlightedArabicWord } from '../HighlightedArabicWord';
import { getAvatarById } from '../OmaniAvatar';
import { WordIllustration } from '../WordIllustration';
import { type GameComponentProps, type GameCompletionStats, ScaffoldBanner, type ScaffoldState } from './types';

/* ============================================================================
   Game 13: الْقَلَمُ السِّحْرِيُّ (Guided Letter Tracing Board — Honest Guidance)
   ============================================================================ */
const INK_COLORS = ['#0F766E', '#1D4ED8', '#B45309', '#BE123C', '#6D28D9'];

export const MagicPenGame: React.FC<GameComponentProps> = ({ letter, audioMap, onComplete }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);
  const [ink, setInk] = useState(letter.accentHex || INK_COLORS[0]);
  const [showGuide, setShowGuide] = useState(true);
  const [strokeCount, setStrokeCount] = useState(0);
  const [pointsDrawn, setPointsDrawn] = useState(0);

  const getCanvasPt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handleDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    lastPtRef.current = getCanvasPt(e);
    setStrokeCount((s) => s + 1);
  };

  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !lastPtRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const pt = getCanvasPt(e);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 18;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(lastPtRef.current.x, lastPtRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPtRef.current = pt;
    setPointsDrawn((p) => p + 1);
  };

  const handleUp = () => {
    drawingRef.current = false;
    lastPtRef.current = null;
  };

  const clearBoard = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    setStrokeCount(0);
    setPointsDrawn(0);
    audioEngine.playSfx('click');
  };

  const canFinish = strokeCount >= 1 && pointsDrawn >= 10;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {INK_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setInk(c)}
              aria-label="لون القلم"
              className={`w-9 h-9 rounded-full border-2 cursor-pointer transition-transform ${
                ink === c ? 'border-slate-900 scale-110' : 'border-white shadow-xs'
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void audioEngine.speak(letter.traceGuide.strokes[0]?.label ?? letter.orthographyNote, audioMap.letter)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-100 text-sky-900 px-3 py-2 text-xs font-bold hover:bg-sky-200 cursor-pointer"
          >
            <Volume2 className="w-4 h-4" />
            <span>إِرْشَادٌ صَوْتِيٌّ</span>
          </button>
          <button
            type="button"
            onClick={() => setShowGuide((g) => !g)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white text-slate-700 px-3 py-2 text-xs font-bold hover:bg-slate-50 cursor-pointer"
          >
            {showGuide ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            <span>{showGuide ? 'إِخْفَاءُ الْمَسَارِ' : 'إِظْهَارُ الْمَسَارِ'}</span>
          </button>
          <button
            type="button"
            onClick={clearBoard}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white text-slate-700 px-3 py-2 text-xs font-bold hover:bg-slate-50 cursor-pointer"
          >
            <Eraser className="w-4 h-4" />
            <span>مَسْحٌ</span>
          </button>
        </div>
      </div>

      {/* Ruled Arabic tracing pad */}
      <div className="relative mx-auto w-full max-w-xl aspect-[4/3] rounded-3xl border-2 border-sky-200 bg-[#FFFDF7] overflow-hidden touch-none select-none shadow-inner">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
          {/* Upper soft guide line */}
          <line x1="0" y1="26" x2="100" y2="26" stroke="#CBD5E1" strokeWidth="0.4" strokeDasharray="2 2" />
          {/* Primary baseline (خط الأساس) */}
          <line x1="0" y1={letter.traceGuide.baselineY} x2="100" y2={letter.traceGuide.baselineY} stroke="#0284C7" strokeWidth="0.7" />
          {/* Lower descender guide line */}
          <line x1="0" y1="84" x2="100" y2="84" stroke="#CBD5E1" strokeWidth="0.4" strokeDasharray="2 2" />
        </svg>

        {showGuide && (
          <>
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <span
                className="font-display font-extrabold text-slate-200/80 select-none"
                style={{ fontSize: 'clamp(10rem, 24vw, 15rem)', lineHeight: 1 }}
              >
                {letter.isolated}
              </span>
            </div>
            <svg viewBox="0 0 100 100" className="absolute inset-0 w-full h-full pointer-events-none">
              <defs>
                <marker id="trace-arrow" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#059669" />
                </marker>
              </defs>
              {letter.traceGuide.strokes.map((st, idx) => (
                <g key={idx}>
                  <path
                    d={st.d}
                    fill="none"
                    stroke="#0EA5E9"
                    strokeWidth="2.1"
                    strokeDasharray="3.2 2.4"
                    strokeLinecap="round"
                  />
                  <line
                    x1={st.startX}
                    y1={st.startY}
                    x2={st.startX + (st.dirX - st.startX) * 0.55}
                    y2={st.startY + (st.dirY - st.startY) * 0.55}
                    stroke="#059669"
                    strokeWidth="2.2"
                    markerEnd="url(#trace-arrow)"
                  />
                  <circle cx={st.startX} cy={st.startY} r="3.8" fill="#059669" stroke="#FFFFFF" strokeWidth="1" />
                  <text
                    x={st.startX}
                    y={st.startY + 1.4}
                    textAnchor="middle"
                    fill="#FFFFFF"
                    fontSize="4.2"
                    fontWeight="bold"
                  >
                    {idx + 1}
                  </text>
                </g>
              ))}
              {letter.traceGuide.dots?.map((dot, i) => (
                <circle key={i} cx={dot.cx} cy={dot.cy} r={dot.r ?? 4} fill="none" stroke="#0EA5E9" strokeWidth="1.6" strokeDasharray="2 1.5" />
              ))}
            </svg>
          </>
        )}

        <canvas
          ref={canvasRef}
          width={800}
          height={600}
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={handleUp}
          className="relative z-10 w-full h-full cursor-crosshair"
        />

        <span className="pointer-events-none absolute bottom-2 left-3 text-xs font-bold text-sky-700">
          خَطُّ الْأَسَاسِ (الْأَزْرَقُ)
        </span>
        <span className="pointer-events-none absolute top-2 right-3 text-xs font-bold text-emerald-700">
          ابْدَأْ مِنَ النُّقْطَةِ الْخَضْرَاءِ (1)
        </span>
      </div>

      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs sm:text-sm text-slate-700 flex items-start gap-2.5">
        <Info className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
        <div>
          <p className="font-bold text-slate-900">{letter.traceGuide.strokes[0]?.label}</p>
          <p className="mt-0.5">{letter.traceGuide.guidanceNote}</p>
          <p className="mt-1 text-xs text-slate-500">
            مُلَاحَظَةٌ تَرْبَوِيَّةٌ: مَسَارُ الْكِتَابَةِ إِرْشَادِيٌّ لِلتَّدْرِيبِ فَقَطْ وَلَا يُقَيِّمُ التَّطْبِيقُ جَوْدَةَ الْخَطِّ آلِيًّا.
          </p>
        </div>
      </div>

      <div className="flex justify-center">
        <button
          type="button"
          disabled={!canFinish}
          onClick={() => {
            audioEngine.playSfx('victory');
            onComplete({ correctCount: 1, wrongCount: 0, hintsUsed: 0, starsEarned: 3 });
          }}
          className="btn-3d inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 px-7 py-3 font-display text-lg font-extrabold text-white shadow-[0_4px_0_#065f46] cursor-pointer disabled:cursor-not-allowed"
        >
          <CheckCircle2 className="w-5 h-5" />
          <span>أَنْهَيْتُ التَّدَرُّبَ عَلَى كِتَابَةِ الْحَرْفِ</span>
        </button>
      </div>
    </div>
  );
};

/* ============================================================================
   Game 14: الْمُغَامِرُ وَجَمْعُ النُّجُومِ (Real Side-Scrolling 2D Platformer)
   ============================================================================ */
interface PlatformRect { x: number; y: number; w: number; h: number }
interface StarPickup { id: number; x: number; y: number; collected: boolean }
interface ChestNode { id: number; x: number; y: number; opened: boolean }

const WORLD_WIDTH = 1920;
const CANVAS_W = 860;
const CANVAS_H = 390;

const PLATFORMS: PlatformRect[] = [
  { x: 0, y: 332, w: 1920, h: 64 },
  { x: 200, y: 256, w: 150, h: 24 },
  { x: 420, y: 212, w: 170, h: 24 },
  { x: 690, y: 256, w: 160, h: 24 },
  { x: 960, y: 214, w: 170, h: 24 },
  { x: 1230, y: 256, w: 170, h: 24 },
  { x: 1470, y: 212, w: 160, h: 24 },
];

const BOUNCE_PADS = [
  { x: 375, y: 316, w: 40, h: 16 },
  { x: 910, y: 316, w: 40, h: 16 },
  { x: 1425, y: 316, w: 40, h: 16 },
];

export const PlatformerGame: React.FC<GameComponentProps> = ({ letter, avatarId, onComplete }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const keysRef = useRef({ left: false, right: false, jump: false });
  const av = useMemo(() => getAvatarById(avatarId), [avatarId]);

  const chestQuestions = useMemo(() => {
    const qs = buildLetterAssessment(letter);
    return [qs[0], qs[2] ?? qs[1], qs[4] ?? qs[3] ?? qs[0]].filter(Boolean);
  }, [letter]);

  const stateRef = useRef<{
    px: number;
    py: number;
    vx: number;
    vy: number;
    onGround: boolean;
    facing: 1 | -1;
    camX: number;
    stars: StarPickup[];
    chests: ChestNode[];
    done: boolean;
    paused: boolean;
  }>({
    px: 64,
    py: 270,
    vx: 0,
    vy: 0,
    onGround: false,
    facing: 1,
    camX: 0,
    stars: [
      { id: 1, x: 245, y: 218, collected: false },
      { id: 2, x: 295, y: 218, collected: false },
      { id: 3, x: 475, y: 174, collected: false },
      { id: 4, x: 530, y: 174, collected: false },
      { id: 5, x: 760, y: 218, collected: false },
      { id: 6, x: 1045, y: 174, collected: false },
      { id: 7, x: 1310, y: 218, collected: false },
      { id: 8, x: 1550, y: 174, collected: false },
    ],
    chests: [
      { id: 0, x: 590, y: 288, opened: false },
      { id: 1, x: 1120, y: 288, opened: false },
      { id: 2, x: 1600, y: 288, opened: false },
    ],
    done: false,
    paused: false,
  });

  const [hudStars, setHudStars] = useState(0);
  const [hudChests, setHudChests] = useState(0);
  const [activeChestId, setActiveChestId] = useState<number | null>(null);
  const chestStatsRef = useRef({ wrong: 0, hints: 0 });
  const [chestFeedback, setChestFeedback] = useState<ScaffoldState>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', ' '].includes(e.key)) e.preventDefault();
      if (e.key === 'ArrowLeft' || e.key === 'a') keysRef.current.left = true;
      if (e.key === 'ArrowRight' || e.key === 'd') keysRef.current.right = true;
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === ' ') keysRef.current.jump = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a') keysRef.current.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd') keysRef.current.right = false;
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === ' ') keysRef.current.jump = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  useEffect(() => {
    let rafId = 0;
    let last = performance.now();
    let elapsed = 0;

    const draw = (ctx: CanvasRenderingContext2D) => {
      const st = stateRef.current;
      // Bright sky gradient
      const sky = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
      sky.addColorStop(0, '#7DD3FC');
      sky.addColorStop(0.65, '#E0F2FE');
      sky.addColorStop(1, '#CCFBF1');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Soft parallax clouds
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      for (let i = 0; i < 6; i += 1) {
        const cx = ((i * 340 - st.camX * 0.3) % (CANVAS_W + 260) + (CANVAS_W + 260)) % (CANVAS_W + 260) - 100;
        const cy = 58 + (i % 3) * 32;
        ctx.beginPath();
        ctx.arc(cx, cy, 24, 0, Math.PI * 2);
        ctx.arc(cx + 22, cy - 8, 28, 0, Math.PI * 2);
        ctx.arc(cx + 46, cy, 22, 0, Math.PI * 2);
        ctx.fill();
      }

      // Distant soft hills
      ctx.fillStyle = '#86EFAC';
      for (let i = 0; i < 5; i += 1) {
        const hx = i * 440 - st.camX * 0.45;
        ctx.beginPath();
        ctx.arc(hx + 180, 352, 165, Math.PI, 0);
        ctx.fill();
      }

      ctx.save();
      ctx.translate(-st.camX, 0);

      // Grassy platforms
      for (const p of PLATFORMS) {
        ctx.fillStyle = '#92400E';
        ctx.beginPath();
        ctx.roundRect(p.x, p.y + 8, p.w, p.h - 8, 8);
        ctx.fill();
        ctx.fillStyle = '#16A34A';
        ctx.beginPath();
        ctx.roundRect(p.x, p.y, p.w, 14, 7);
        ctx.fill();
      }

      // Friendly golden bounce pads
      for (const bp of BOUNCE_PADS) {
        ctx.fillStyle = '#F59E0B';
        ctx.beginPath();
        ctx.roundRect(bp.x, bp.y, bp.w, bp.h, 6);
        ctx.fill();
        ctx.fillStyle = '#FEF3C7';
        ctx.fillRect(bp.x + 6, bp.y + 3, bp.w - 12, 4);
      }

      // Collectible spinning stars
      for (const s of st.stars) {
        if (s.collected) continue;
        const bob = Math.sin(elapsed * 4 + s.id) * 4;
        ctx.fillStyle = '#FBBF24';
        ctx.strokeStyle = '#B45309';
        ctx.lineWidth = 2;
        ctx.beginPath();
        const rOuter = 13;
        const rInner = 6;
        for (let k = 0; k < 10; k += 1) {
          const r = k % 2 === 0 ? rOuter : rInner;
          const a = (k * Math.PI) / 5 - Math.PI / 2;
          const sx = s.x + Math.cos(a) * r;
          const sy = s.y + bob + Math.sin(a) * r;
          if (k === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Mystery question chests (and glowing barrier shimmer while locked)
      for (const ch of st.chests) {
        if (!ch.opened) {
          ctx.fillStyle = 'rgba(245, 158, 11, 0.16)';
          ctx.fillRect(ch.x + 20, 60, 12, 232);
        }
        ctx.fillStyle = ch.opened ? '#10B981' : '#B45309';
        ctx.beginPath();
        ctx.roundRect(ch.x, ch.y, 52, 44, 8);
        ctx.fill();
        ctx.fillStyle = ch.opened ? '#6EE7B7' : '#F59E0B';
        ctx.fillRect(ch.x, ch.y + 16, 52, 8);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 20px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(ch.opened ? '✓' : '؟', ch.x + 26, ch.y + 37);
      }

      // Goal fairytale castle at end of course (x = 1745)
      ctx.fillStyle = '#F7ECD8';
      ctx.fillRect(1745, 204, 130, 128);
      ctx.fillRect(1735, 168, 36, 164);
      ctx.fillRect(1849, 168, 36, 164);
      ctx.fillStyle = '#0E7490';
      ctx.beginPath();
      ctx.arc(1810, 204, 42, Math.PI, 0);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(1753, 168, 20, Math.PI, 0);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(1867, 168, 20, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#7C4A21';
      ctx.beginPath();
      ctx.roundRect(1786, 262, 48, 70, [24, 24, 0, 0]);
      ctx.fill();
      ctx.fillStyle = '#F59E0B';
      ctx.font = '800 32px "Baloo Bhaijaan 2", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(letter.isolated, 1810, 244);

      // Student's Omani hero character sprite
      const cx = st.px + 20;
      const topY = st.py;
      // Body robe
      ctx.fillStyle = av.role === 'boy' ? '#FFFFFF' : av.primary;
      ctx.beginPath();
      ctx.roundRect(st.px + 5, topY + 24, 30, 28, 10);
      ctx.fill();
      ctx.strokeStyle = av.accent;
      ctx.lineWidth = 2;
      ctx.stroke();
      // Legs
      const stride = Math.abs(st.vx) > 20 && st.onGround ? Math.sin(elapsed * 16) * 4 : 0;
      ctx.fillStyle = '#334155';
      ctx.fillRect(st.px + 10, topY + 50, 7, 10 + stride * 0.4);
      ctx.fillRect(st.px + 23, topY + 50, 7, 10 - stride * 0.4);
      // Head
      ctx.fillStyle = av.skin;
      ctx.beginPath();
      ctx.arc(cx, topY + 15, 14, 0, Math.PI * 2);
      ctx.fill();
      // Kumma or Shayla
      ctx.fillStyle = av.primary;
      ctx.beginPath();
      ctx.arc(cx, topY + 10, 14, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = av.accent;
      ctx.fillRect(cx - 12, topY + 6, 24, 3);
      // Eye
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(cx + st.facing * 5, topY + 15, 2.3, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    };

    const stepLoop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      elapsed += dt;

      const st = stateRef.current;
      if (!st.paused && !st.done) {
        const speed = 265;
        if (keysRef.current.right) {
          st.vx = speed;
          st.facing = 1;
        } else if (keysRef.current.left) {
          st.vx = -speed;
          st.facing = -1;
        } else {
          st.vx *= 0.78;
        }

        if (keysRef.current.jump && st.onGround) {
          st.vy = -560;
          st.onGround = false;
          audioEngine.playSfx('jump');
        }

        st.vy += 1280 * dt;
        st.px += st.vx * dt;
        const prevBottom = st.py + 60;
        st.py += st.vy * dt;

        // World bounds
        st.px = Math.max(12, Math.min(WORLD_WIDTH - 64, st.px));

        // Block moving past an unopened question chest until answered
        for (const ch of st.chests) {
          if (!ch.opened && st.px + 40 >= ch.x - 4) {
            st.px = ch.x - 44;
            st.vx = 0;
            st.paused = true;
            keysRef.current = { left: false, right: false, jump: false };
            setChestFeedback(null);
            setActiveChestId(ch.id);
            audioEngine.playSfx('click');
            break;
          }
        }

        // Platform landing collisions
        st.onGround = false;
        for (const p of PLATFORMS) {
          const withinX = st.px + 34 > p.x && st.px + 6 < p.x + p.w;
          const nextBottom = st.py + 60;
          if (withinX && st.vy >= 0 && prevBottom <= p.y + 12 && nextBottom >= p.y) {
            st.py = p.y - 60;
            st.vy = 0;
            st.onGround = true;
          }
        }

        // Friendly spring pads
        for (const bp of BOUNCE_PADS) {
          if (st.px + 32 > bp.x && st.px + 8 < bp.x + bp.w && st.py + 60 >= bp.y && st.py + 60 <= bp.y + 20) {
            st.vy = -700;
            st.onGround = false;
            audioEngine.playSfx('jump');
          }
        }

        // Star pickups
        let pickedNow = false;
        for (const s of st.stars) {
          if (!s.collected) {
            const dx = st.px + 20 - s.x;
            const dy = st.py + 28 - s.y;
            if (dx * dx + dy * dy < 34 * 34) {
              s.collected = true;
              pickedNow = true;
              audioEngine.playSfx('star');
            }
          }
        }
        if (pickedNow) {
          setHudStars(st.stars.filter((s) => s.collected).length);
        }

        // Reach castle finish door
        if (st.px >= 1745 && st.chests.every((c) => c.opened)) {
          st.done = true;
          audioEngine.playSfx('victory');
          const collectedCount = st.stars.filter((s) => s.collected).length;
          onComplete({
            correctCount: st.chests.length,
            wrongCount: chestStatsRef.current.wrong,
            hintsUsed: chestStatsRef.current.hints,
            starsEarned: collectedCount >= 6 ? 3 : collectedCount >= 3 ? 2 : 1,
          });
        }

        // Smooth camera follow
        const targetCam = Math.max(0, Math.min(WORLD_WIDTH - CANVAS_W, st.px - CANVAS_W * 0.34));
        st.camX += (targetCam - st.camX) * Math.min(1, dt * 8);
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) draw(ctx);
      }

      rafId = window.requestAnimationFrame(stepLoop);
    };

    rafId = window.requestAnimationFrame(stepLoop);
    return () => window.cancelAnimationFrame(rafId);
  }, [av, letter.isolated, onComplete]);

  const activeQuestion = activeChestId !== null ? chestQuestions[activeChestId] : null;

  const handleChestAnswer = (opt: string) => {
    if (!activeQuestion || activeChestId === null) return;
    if (opt === activeQuestion.correctAnswer) {
      audioEngine.playSfx('chest');
      const chest = stateRef.current.chests.find((c) => c.id === activeChestId);
      if (chest) chest.opened = true;
      setHudChests(stateRef.current.chests.filter((c) => c.opened).length);
      setActiveChestId(null);
      stateRef.current.paused = false;
    } else {
      chestStatsRef.current.wrong += 1;
      chestStatsRef.current.hints += 1;
      audioEngine.playSfx('retry');
      setChestFeedback({ kind: 'hint', text: `تَلْمِيحٌ: ${activeQuestion.hint}` });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-bold text-slate-700">
        <span>تَحَرَّكْ نَحْوَ الْقَلْعَةِ وَافْتَحْ صَنَادِيقَ الْأَسْئِلَةِ الثَّلَاثَةَ</span>
        <div className="flex items-center gap-4 tabular-nums">
          <span className="inline-flex items-center gap-1 text-amber-700">
            <Star className="w-4 h-4 fill-amber-400 text-amber-500" />
            {hudStars} / 8
          </span>
          <span className="inline-flex items-center gap-1 text-teal-800">
            <Lock className="w-4 h-4" />
            {hudChests} / 3 صَنَادِيقَ
          </span>
        </div>
      </div>

      <div className="relative overflow-hidden rounded-3xl border-2 border-sky-200 bg-sky-100 select-none">
        <canvas ref={canvasRef} width={CANVAS_W} height={CANVAS_H} className="w-full h-auto block" />

        {activeQuestion && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/60 p-4">
            <div className="w-full max-w-md rounded-3xl bg-white p-5 sm:p-6 shadow-2xl border border-amber-300 space-y-4 text-center animate-celebration-pop">
              <p className="text-xs font-bold text-amber-700">صُنْدُوقُ السُّؤَالِ {(activeChestId ?? 0) + 1}</p>
              <h3 className="font-display text-lg sm:text-xl font-extrabold text-slate-900">
                {activeQuestion.prompt}
              </h3>
              {activeQuestion.displayWord && (
                <p className="font-display text-3xl font-extrabold text-teal-900 arabic-reading">
                  {activeQuestion.displayWord}
                </p>
              )}
              <div className="grid grid-cols-2 gap-2.5">
                {activeQuestion.options.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => handleChestAnswer(opt)}
                    className="btn-3d rounded-xl border-2 border-sky-200 bg-sky-50 hover:bg-sky-100 py-3 font-display text-2xl font-extrabold text-slate-900 cursor-pointer"
                  >
                    {opt}
                  </button>
                ))}
              </div>
              <ScaffoldBanner state={chestFeedback} />
            </div>
          </div>
        )}
      </div>

      {/* Tactile touch + desktop mouse movement bar */}
      <div className="flex items-center justify-between gap-4 pt-1 select-none touch-none" dir="ltr">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onPointerDown={() => { keysRef.current.left = true; }}
            onPointerUp={() => { keysRef.current.left = false; }}
            onPointerLeave={() => { keysRef.current.left = false; }}
            onPointerCancel={() => { keysRef.current.left = false; }}
            aria-label="تحرك يسارًا"
            className="btn-3d w-16 h-14 rounded-2xl bg-white border-2 border-slate-300 flex items-center justify-center text-slate-800 shadow-[0_4px_0_#94a3b8] cursor-pointer"
          >
            <ArrowLeft className="w-6 h-6" />
          </button>
          <button
            type="button"
            onPointerDown={() => { keysRef.current.right = true; }}
            onPointerUp={() => { keysRef.current.right = false; }}
            onPointerLeave={() => { keysRef.current.right = false; }}
            onPointerCancel={() => { keysRef.current.right = false; }}
            aria-label="تحرك يمينًا"
            className="btn-3d w-16 h-14 rounded-2xl bg-emerald-600 border-2 border-emerald-700 flex items-center justify-center text-white shadow-[0_4px_0_#065f46] cursor-pointer"
          >
            <ArrowRight className="w-6 h-6" />
          </button>
        </div>

        <p className="hidden sm:block text-xs text-slate-500" dir="rtl">
          تُدْعَمُ أَسْهُمُ لَوْحَةِ الْمَفَاتِيحِ وَزِرُّ الْمَسَافَةِ لِلْقَفْزِ (سير آمن بلا خسارة نجوم)
        </p>

        <button
          type="button"
          onPointerDown={() => { keysRef.current.jump = true; }}
          onPointerUp={() => { keysRef.current.jump = false; }}
          onPointerLeave={() => { keysRef.current.jump = false; }}
          onPointerCancel={() => { keysRef.current.jump = false; }}
          aria-label="اقفز"
          className="btn-3d px-7 h-14 rounded-2xl bg-amber-500 border-2 border-amber-600 inline-flex items-center gap-2 font-display text-lg font-extrabold text-slate-950 shadow-[0_4px_0_#b45309] cursor-pointer"
        >
          <ArrowUp className="w-5 h-5" />
          <span>اقْفِزْ</span>
        </button>
      </div>
    </div>
  );
};

/* ============================================================================
   Game 15 & Summative/Review Engine: بَوَّابَةُ الْإِتْقَانِ الْكُبْرَى
   ============================================================================ */
interface AdaptiveQuizRunnerProps {
  questions: QuizQuestion[];
  accentHex?: string;
  matchChars?: string[];
  gemName?: string;
  initialStep?: number;
  isGateThemed?: boolean;
  onProgressStep?: (step: number) => void;
  onComplete: (stats: GameCompletionStats) => void;
}

export const AdaptiveQuizRunner: React.FC<AdaptiveQuizRunnerProps> = ({
  questions,
  accentHex = '#D97706',
  matchChars = [],
  gemName = 'الْجَوْهَرَةُ',
  initialStep = 0,
  isGateThemed = true,
  onProgressStep,
  onComplete,
}) => {
  const [step, setStep] = useState(Math.min(initialStep, Math.max(0, questions.length - 1)));
  const [inFollowUp, setInFollowUp] = useState(false);
  const [firstAnswer, setFirstAnswer] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const [qHints, setQHints] = useState(0);
  const [locked, setLocked] = useState(false);
  const [feedback, setFeedback] = useState<ScaffoldState>(null);

  const answersRef = useRef<AttemptAnswerSubmission[]>([]);
  const totalsRef = useRef({ correct: 0, wrong: 0, hints: 0, firstTryNoHint: 0 });
  const finishedRef = useRef(false);

  const q = questions[step];

  useEffect(() => {
    if (q?.speakPrompt && !inFollowUp) {
      void audioEngine.speak(q.speakPrompt);
    }
  }, [step, inFollowUp, q]);

  if (!q) return null;

  const activePrompt = inFollowUp && q.followUp ? q.followUp.prompt : q.prompt;
  const activeOptions = inFollowUp && q.followUp ? q.followUp.options : q.options;
  const activeCorrect = inFollowUp && q.followUp ? q.followUp.correctAnswer : q.correctAnswer;
  const activeWord = inFollowUp && q.followUp ? q.followUp.displayWord : q.displayWord;
  const activeIcon = inFollowUp && q.followUp ? q.followUp.displayIcon : q.displayIcon;

  const advanceToNext = () => {
    if (step + 1 >= questions.length) {
      if (finishedRef.current) return;
      finishedRef.current = true;
      const pct = questions.length > 0 ? Math.round((totalsRef.current.firstTryNoHint / questions.length) * 100) : 0;
      const stars = pct >= 90 ? 3 : pct >= 70 ? 2 : 1;
      onComplete({
        correctCount: totalsRef.current.correct,
        wrongCount: totalsRef.current.wrong,
        hintsUsed: totalsRef.current.hints,
        starsEarned: stars,
        answers: answersRef.current,
      });
    } else {
      const next = step + 1;
      setStep(next);
      onProgressStep?.(next);
      setInFollowUp(false);
      setFirstAnswer(null);
      setTries(0);
      setQHints(0);
      setLocked(false);
      setFeedback(null);
    }
  };

  const handleSelect = (option: string) => {
    if (locked || finishedRef.current) return;

    if (inFollowUp) {
      if (option === activeCorrect) {
        setLocked(true);
        audioEngine.playSfx('correct');
        setFeedback({ kind: 'correct', text: 'رَائِعٌ! تَعَلَّمْتَ الْمَهَارَةَ وَأَتْقَنْتَ السُّؤَالَ الْمُشَابِهَ.' });
        window.setTimeout(advanceToNext, 750);
      } else {
        audioEngine.playSfx('retry');
        setFeedback({ kind: 'hint', text: q.followUp?.hint ?? q.hint });
      }
      return;
    }

    const recordedFirst = firstAnswer ?? option;
    if (firstAnswer === null) setFirstAnswer(option);
    const nextTries = tries + 1;
    setTries(nextTries);

    if (option === q.correctAnswer) {
      setLocked(true);
      audioEngine.playSfx('correct');
      totalsRef.current.correct += 1;
      if (recordedFirst === q.correctAnswer && qHints === 0) {
        totalsRef.current.firstTryNoHint += 1;
      }
      answersRef.current.push({
        questionId: q.id,
        skill: q.skill,
        firstAnswer: recordedFirst,
        finalAnswer: option,
        attemptsCount: nextTries,
        hintsUsed: qHints,
      });

      // After a worked teaching example (3+ tries), present a parallel practice item measuring the same skill
      if (nextTries >= 3 && q.followUp) {
        setFeedback({ kind: 'correct', text: 'أَحْسَنْتَ! لِنُجَرِّبْ سُؤَالًا مُشَابِهًا لِنُؤَكِّدَ الْفَهْمَ.' });
        window.setTimeout(() => {
          setInFollowUp(true);
          setLocked(false);
          setFeedback(null);
        }, 850);
      } else {
        setFeedback({ kind: 'correct', text: 'إِجَابَةٌ صَحِيحَةٌ وَمُتَمَيِّزَةٌ!' });
        window.setTimeout(advanceToNext, 750);
      }
    } else {
      totalsRef.current.wrong += 1;
      audioEngine.playSfx('retry');
      if (nextTries === 1) {
        // Attempt 1: Gentle warm encouragement
        setFeedback({ kind: 'encourage', text: 'مُحَاوَلَةٌ جَمِيلَةٌ! فَكِّرْ بِهُدُوءٍ وَحَاوِلْ مَرَّةً أُخْرَى.' });
      } else if (nextTries === 2) {
        // Attempt 2: Visual / audio hint
        setQHints((h) => h + 1);
        totalsRef.current.hints += 1;
        setFeedback({ kind: 'hint', text: `تَلْمِيحٌ: ${q.hint}` });
        void audioEngine.speak(q.hint);
      } else {
        // Attempt 3+: Simplified teaching example
        setFeedback({ kind: 'example', text: `مِثَالٌ تَعْلِيمِيٌّ: ${q.example}` });
      }
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {/* Progress lock runes above the mastery gate */}
      <div className="rounded-3xl border-2 border-slate-200 bg-white p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            {questions.map((item, i) => (
              <div
                key={item.id}
                className={`h-3 rounded-full transition-all ${
                  i < step
                    ? 'w-7 bg-emerald-500'
                    : i === step
                      ? 'w-10'
                      : 'w-5 bg-slate-200'
                }`}
                style={i === step ? { backgroundColor: accentHex } : undefined}
              />
            ))}
          </div>
          <span className="text-sm font-bold text-slate-600 tabular-nums">
            {inFollowUp ? 'تَدْرِيبٌ تَعْزِيزِيٌّ' : `السُّؤَالُ ${step + 1} مِنْ ${questions.length}`}
          </span>
        </div>

        {isGateThemed && (
          <div className="flex items-center justify-center gap-2 text-xs font-bold text-amber-800">
            <Gem className="w-4 h-4" style={{ color: accentHex }} />
            <span>افْتَحْ أَقْفَالَ الْبَوَّابَةِ لِاسْتِعَادَةِ {gemName}</span>
          </div>
        )}

        <div className="text-center space-y-4">
          <div className="flex items-center justify-center gap-2.5">
            <h3 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 leading-relaxed">
              {activePrompt}
            </h3>
            {q.speakPrompt && !inFollowUp && (
              <button
                type="button"
                onClick={() => void audioEngine.speak(q.speakPrompt!)}
                aria-label="إعادة الاستماع للسؤال"
                className="w-11 h-11 rounded-xl bg-sky-100 hover:bg-sky-200 text-sky-900 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <Volume2 className="w-5 h-5" />
              </button>
            )}
          </div>

          {activeIcon && (
            <div className="flex justify-center">
              <WordIllustration icon={activeIcon} size="xl" />
            </div>
          )}

          {activeWord && (
            <p className="text-4xl sm:text-5xl font-extrabold text-slate-900">
              {matchChars.length > 0 && tries >= 2 ? (
                <HighlightedArabicWord word={activeWord} matchChars={matchChars} highlightColor={accentHex} />
              ) : (
                <span className="arabic-reading">{activeWord}</span>
              )}
            </p>
          )}

          {!inFollowUp && q.displaySyllables && (
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              {q.displaySyllables.map((syl, i) => (
                <React.Fragment key={i}>
                  <span className="rounded-2xl border-2 border-amber-300 bg-amber-50 px-5 py-3 font-display text-3xl font-extrabold text-slate-900 arabic-reading">
                    {syl}
                  </span>
                  {i < q.displaySyllables!.length - 1 && (
                    <span className="font-display text-2xl font-extrabold text-slate-400">+</span>
                  )}
                </React.Fragment>
              ))}
            </div>
          )}
        </div>

        <div className={`grid gap-3.5 pt-2 ${activeOptions.length <= 2 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2'}`}>
          {activeOptions.map((opt) => {
            const cue = !inFollowUp && tries >= 3 && opt === activeCorrect;
            return (
              <button
                key={opt}
                type="button"
                disabled={locked}
                onClick={() => handleSelect(opt)}
                className={`btn-3d rounded-2xl border-2 px-4 py-4 font-display text-2xl sm:text-3xl font-extrabold arabic-reading cursor-pointer transition-all disabled:opacity-75 ${
                  cue
                    ? 'border-amber-500 bg-amber-100 text-slate-950 ring-4 ring-amber-300'
                    : 'border-slate-200 bg-slate-50 hover:bg-white hover:border-teal-500 text-slate-900 shadow-[0_4px_0_#cbd5e1]'
                }`}
              >
                {opt}
              </button>
            );
          })}
        </div>

        <ScaffoldBanner state={feedback} />
      </div>
    </div>
  );
};

export const MasteryGateGame: React.FC<GameComponentProps> = ({
  letter,
  initialStep = 0,
  onProgressStep,
  onComplete,
}) => {
  const questions = useMemo(() => buildLetterAssessment(letter).slice(0, 5), [letter]);
  return (
    <AdaptiveQuizRunner
      questions={questions}
      accentHex={letter.accentHex}
      matchChars={letter.matchChars}
      gemName={letter.gemName}
      initialStep={initialStep}
      isGateThemed
      onProgressStep={onProgressStep}
      onComplete={onComplete}
    />
  );
};
