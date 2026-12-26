import { isSafeMediaUrl } from './arabic';

export type SoundEffectType =
  | 'click'
  | 'start'
  | 'star'
  | 'correct'
  | 'retry'
  | 'chest'
  | 'gem'
  | 'step'
  | 'jump'
  | 'victory';

const PREF_SFX_KEY = 'kingdom_pref_sfx_muted';
const PREF_MUSIC_KEY = 'kingdom_pref_music_muted';

class KingdomAudioEngine {
  private ctx: AudioContext | null = null;
  private sfxMuted = false;
  private musicMuted = true;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private activeAudioEl: HTMLAudioElement | null = null;
  private voices: SpeechSynthesisVoice[] = [];

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        this.sfxMuted = window.localStorage.getItem(PREF_SFX_KEY) === '1';
        const storedMusic = window.localStorage.getItem(PREF_MUSIC_KEY);
        this.musicMuted = storedMusic === null ? true : storedMusic === '1';
      } catch {
        // Ignore storage restrictions
      }
      if ('speechSynthesis' in window) {
        const load = () => {
          this.voices = window.speechSynthesis.getVoices();
        };
        load();
        window.speechSynthesis.onvoiceschanged = load;
      }
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public isSfxMuted(): boolean {
    return this.sfxMuted;
  }

  public isMusicMuted(): boolean {
    return this.musicMuted;
  }

  public setSfxMuted(muted: boolean): void {
    this.sfxMuted = muted;
    try {
      window.localStorage.setItem(PREF_SFX_KEY, muted ? '1' : '0');
    } catch {
      // ignore
    }
    if (muted) {
      this.stopSpeech();
    }
  }

  public setMusicMuted(muted: boolean): void {
    this.musicMuted = muted;
    try {
      window.localStorage.setItem(PREF_MUSIC_KEY, muted ? '1' : '0');
    } catch {
      // ignore
    }
    if (muted) {
      this.stopMusic();
    } else {
      this.startMusic();
    }
  }

  private playTone(
    freq: number,
    startOffset: number,
    duration: number,
    gainPeak: number,
    type: OscillatorType = 'sine',
    endFreq?: number,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  public playSfx(effect: SoundEffectType): void {
    if (this.sfxMuted) return;
    switch (effect) {
      case 'click':
        this.playTone(580, 0, 0.075, 0.09, 'triangle', 720);
        break;
      case 'step':
        this.playTone(440, 0, 0.09, 0.08, 'sine', 550);
        break;
      case 'jump':
        this.playTone(320, 0, 0.16, 0.1, 'sine', 640);
        break;
      case 'start':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
          this.playTone(f, i * 0.08, 0.25, 0.11, 'triangle');
        });
        break;
      case 'star':
        this.playTone(880, 0, 0.12, 0.11, 'sine');
        this.playTone(1318.5, 0.07, 0.22, 0.12, 'triangle');
        break;
      case 'correct':
        this.playTone(523.25, 0, 0.14, 0.11, 'triangle');
        this.playTone(659.25, 0.08, 0.16, 0.12, 'triangle');
        this.playTone(783.99, 0.16, 0.28, 0.13, 'sine');
        break;
      case 'retry':
        // Gentle reassuring soft wood bounce — never harsh for young learners
        this.playTone(360, 0, 0.14, 0.08, 'sine', 300);
        this.playTone(310, 0.11, 0.16, 0.06, 'sine', 330);
        break;
      case 'chest':
        [440, 554.37, 659.25, 880, 1108.73].forEach((f, i) => {
          this.playTone(f, i * 0.065, 0.26, 0.1, 'triangle');
        });
        break;
      case 'gem':
        [587.33, 739.99, 880, 1174.66, 1479.98].forEach((f, i) => {
          this.playTone(f, i * 0.08, 0.36, 0.11, 'sine');
        });
        break;
      case 'victory': {
        const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
        const times = [0, 0.1, 0.2, 0.32, 0.48, 0.6];
        notes.forEach((f, i) => {
          this.playTone(f, times[i], i === 5 ? 0.55 : 0.22, 0.13, 'triangle');
        });
        break;
      }
    }
  }

  public startMusic(): void {
    if (this.musicMuted || this.musicTimer !== null || typeof window === 'undefined') return;
    // Soft cheerful pentatonic fairytale lullaby box
    const melody = [523.25, 659.25, 783.99, 659.25, 587.33, 659.25, 880, 783.99, 659.25, 523.25, 587.33, 440, 523.25, 659.25, 587.33, 523.25];
    const playStep = () => {
      if (this.musicMuted) return;
      const freq = melody[this.musicStep % melody.length];
      this.playTone(freq, 0, 0.55, 0.025, 'sine');
      if (this.musicStep % 4 === 0) {
        this.playTone(freq / 2, 0, 0.85, 0.02, 'triangle');
      }
      this.musicStep += 1;
    };
    playStep();
    this.musicTimer = window.setInterval(playStep, 620);
  }

  public stopMusic(): void {
    if (this.musicTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  public stopSpeech(): void {
    if (this.activeAudioEl) {
      try {
        this.activeAudioEl.pause();
        this.activeAudioEl.currentTime = 0;
      } catch {
        // ignore
      }
      this.activeAudioEl = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }

  public hasArabicVoice(): boolean {
    return this.voices.some((v) => v.lang.toLowerCase().startsWith('ar'));
  }

  /** Plays a teacher-uploaded recording if present; otherwise falls back to Arabic speech synthesis. */
  public speak(text: string, customAudioUrl?: string): Promise<'teacher' | 'speech' | 'silent'> {
    if (this.sfxMuted) return Promise.resolve('silent');
    this.stopSpeech();

    if (customAudioUrl && isSafeMediaUrl(customAudioUrl)) {
      return new Promise((resolve) => {
        const audio = new Audio(customAudioUrl);
        this.activeAudioEl = audio;
        audio.onended = () => {
          if (this.activeAudioEl === audio) this.activeAudioEl = null;
          resolve('teacher');
        };
        audio.onerror = () => {
          if (this.activeAudioEl === audio) this.activeAudioEl = null;
          this.speakViaSynthesis(text).then(resolve);
        };
        audio.play().catch(() => {
          this.speakViaSynthesis(text).then(resolve);
        });
      });
    }

    return this.speakViaSynthesis(text);
  }

  private speakViaSynthesis(text: string): Promise<'speech' | 'silent'> {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) {
      return Promise.resolve('silent');
    }
    return new Promise((resolve) => {
      try {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'ar-SA';
        utterance.rate = 0.78;
        utterance.pitch = 1.04;
        utterance.volume = 1;

        const all = this.voices.length > 0 ? this.voices : window.speechSynthesis.getVoices();
        const preferred =
          all.find((v) => v.lang.toLowerCase() === 'ar-om') ||
          all.find((v) => v.lang.toLowerCase() === 'ar-ae') ||
          all.find((v) => v.lang.toLowerCase() === 'ar-sa') ||
          all.find((v) => v.lang.toLowerCase().startsWith('ar'));
        if (preferred) {
          utterance.voice = preferred;
          utterance.lang = preferred.lang;
        }
        utterance.onend = () => resolve('speech');
        utterance.onerror = () => resolve('silent');
        window.speechSynthesis.speak(utterance);
      } catch {
        resolve('silent');
      }
    });
  }
}

export const audioEngine = new KingdomAudioEngine();
