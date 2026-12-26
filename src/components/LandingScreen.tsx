import React, { useState } from 'react';
import {
  ArrowLeft,
  Box,
  Compass,
  GraduationCap,
  Image as ImageIcon,
  Music,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { AppSettings, StudentProfile } from '../types';
import { loginStudent, registerStudent, updateStudentAvatar } from '../services/api';
import { audioEngine } from '../utils/audio';
import { DEFAULT_CLASS_SECTIONS, UNASSIGNED_SECTION } from '../utils/sections';
import { KingdomCastle3D } from './KingdomCastle3D';
import { OMANI_AVATARS, OmaniAvatar } from './OmaniAvatar';
import { PWAInstallButton } from './PWAControls';

interface LandingScreenProps {
  settings: AppSettings;
  lightweight: boolean;
  sfxMuted: boolean;
  musicMuted: boolean;
  onToggleLightweight: () => void;
  onToggleSfx: () => void;
  onToggleMusic: () => void;
  onStudentReady: (student: StudentProfile, nextSettings: AppSettings) => void;
  onOpenTeacher: () => void;
}

export const LandingScreen: React.FC<LandingScreenProps> = ({
  settings,
  lightweight,
  sfxMuted,
  musicMuted,
  onToggleLightweight,
  onToggleSfx,
  onToggleMusic,
  onStudentReady,
  onOpenTeacher,
}) => {
  const [modalStep, setModalStep] = useState<'closed' | 'auth' | 'avatar' | 'welcome'>('closed');
  const [authMode, setAuthMode] = useState<'register' | 'login'>('register');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [selectedSection, setSelectedSection] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const classSections =
    settings.sections && settings.sections.length > 0
      ? settings.sections
      : [...DEFAULT_CLASS_SECTIONS];

  const [pendingStudent, setPendingStudent] = useState<StudentProfile | null>(null);
  const [pendingSettings, setPendingSettings] = useState<AppSettings>(settings);
  const [selectedAvatar, setSelectedAvatar] = useState('salim');

  const handleOpenStudent = () => {
    audioEngine.playSfx('click');
    setError('');
    setModalStep('auth');
  };

  const handleSubmitAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    const trimmedName = name.trim();
    const trimmedCode = code.trim();
    if (trimmedName.length < 2) {
      setError('اكْتُبِ اسْمَكَ (حَرْفَيْنِ عَلَى الْأَقَلِّ).');
      return;
    }
    if (trimmedCode.length < 2) {
      setError('اكْتُبْ رَمْزًا تُحِبُّهُ (حَرْفَيْنِ أَوْ رَقْمَيْنِ عَلَى الْأَقَلِّ).');
      return;
    }
    if (authMode === 'register' && !selectedSection) {
      setError('اخْتَرْ صَفَّكَ أَوَّلًا (مِثَالٌ: أول/أول).');
      return;
    }

    setSubmitting(true);
    try {
      const result =
        authMode === 'register'
          ? await registerStudent(trimmedName, trimmedCode, selectedAvatar, selectedSection)
          : await loginStudent(trimmedName, trimmedCode);

      audioEngine.playSfx('start');
      setPendingStudent(result.student);
      setPendingSettings(result.settings);
      setSelectedAvatar(result.student.avatarId);

      if (result.isNew) {
        setModalStep('avatar');
        void audioEngine.speak(`مَرْحَبًا يَا ${result.student.name}! اخْتَرِ الشَّخْصِيَّةَ الَّتِي تُمَثِّلُكَ دَاخِلَ مَمْلَكَةِ الْحُرُوفِ.`);
      } else {
        setModalStep('welcome');
        void audioEngine.speak(`أَهْلًا بِعَوْدَتِكَ يَا ${result.student.name}! لِنُكْمِلْ مُغَامَرَاتِنَا فِي مَمْلَكَةِ الْحُرُوفِ.`);
      }
    } catch (err) {
      audioEngine.playSfx('retry');
      setError(err instanceof Error ? err.message : 'تعذّر الدخول، حاول مرة أخرى.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmAvatar = async () => {
    if (!pendingStudent || submitting) return;
    setSubmitting(true);
    audioEngine.playSfx('correct');
    try {
      const updated = await updateStudentAvatar(selectedAvatar);
      setPendingStudent(updated.student);
      setModalStep('welcome');
      void audioEngine.speak(`مَرْحَبًا بِكَ يَا بَطَلُ ${updated.student.name}! هَيَّا نَسْتَعِيدُ جَوَاهِرَ الْحُرُوفِ.`);
    } catch {
      setModalStep('welcome');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEnterKingdom = () => {
    if (!pendingStudent) return;
    audioEngine.playSfx('gem');
    onStudentReady(pendingStudent, pendingSettings);
  };

  return (
    <div className="relative min-h-screen w-full overflow-hidden flex flex-col justify-between select-none">
      {/* Live interactive 3D castle scene or crisp illustrated 3D fallback */}
      <KingdomCastle3D lightweight={lightweight} />

      {/* Top attribution bar + crisp title anchored high so the 3D castle owns the screen center */}
      <header className="relative z-10 flex flex-col items-center text-center px-4 pt-5 sm:pt-7 pointer-events-none">
        <p className="text-xs sm:text-sm font-semibold text-white drop-shadow-[0_1px_3px_rgba(12,74,110,0.9)]">
          <span>{settings.schoolName}</span>
          <span className="mx-2 opacity-80" aria-hidden="true">·</span>
          <span>إِعْدَادُ الْمُعَلِّمَتَيْنِ: {settings.teacherName}</span>
        </p>

        <h1
          className="mt-2 font-display font-extrabold text-white tracking-tight leading-tight text-balance drop-shadow-[0_4px_12px_rgba(12,74,110,0.72)]"
          style={{ fontSize: 'clamp(2.4rem, 5.8vw, 4.5rem)' }}
        >
          {settings.appTitle}
        </h1>

        <p className="mt-1 font-display text-base sm:text-xl font-bold text-amber-100 drop-shadow-[0_2px_6px_rgba(12,74,110,0.85)]">
          <span>{settings.appSubtitle}</span>
          <span className="mx-2.5 text-amber-300" aria-hidden="true">·</span>
          <span>{settings.motto}</span>
        </p>
      </header>

      {/* Unobstructed central viewing area for the castle */}
      <div className="flex-1 min-h-[300px]" aria-hidden="true" />

      {/* Unified bottom control dock (solid/rgba surface — no backdrop-blur over WebGL) */}
      <footer className="relative z-10 px-4 pb-6 sm:pb-8 flex flex-col items-center gap-3">
        <div className="w-full max-w-2xl rounded-2xl border border-white/80 bg-white/95 p-3 sm:p-4 shadow-[0_18px_45px_rgba(12,74,110,0.28)] flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex flex-wrap sm:flex-nowrap items-center justify-center gap-3 w-full sm:w-auto flex-1">
            <button
              type="button"
              onClick={handleOpenStudent}
              className="btn-3d flex-1 sm:flex-initial min-w-[190px] inline-flex items-center justify-center gap-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-lg font-extrabold px-6 py-3 shadow-[0_4px_0_#b45309] cursor-pointer whitespace-nowrap"
            >
              <Compass className="w-5 h-5" />
              <span>دُخُولُ الطَّالِبِ</span>
            </button>

            <button
              type="button"
              onClick={() => {
                audioEngine.playSfx('click');
                onOpenTeacher();
              }}
              className="btn-3d flex-1 sm:flex-initial min-w-[175px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-800 hover:bg-teal-700 text-white font-display text-base font-bold px-5 py-3 shadow-[0_4px_0_#134e4a] cursor-pointer whitespace-nowrap"
            >
              <GraduationCap className="w-5 h-5" />
              <span>لَوْحَةُ الْمُعَلِّمَةِ</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 border-t sm:border-t-0 sm:border-r border-slate-200 pt-2.5 sm:pt-0 sm:pr-3 shrink-0">
            <button
              type="button"
              onClick={onToggleSfx}
              title={sfxMuted ? 'تشغيل الأصوات' : 'كتم الأصوات'}
              aria-label={sfxMuted ? 'تشغيل الأصوات' : 'كتم الأصوات'}
              className={`w-10 h-10 rounded-xl flex items-center justify-center border transition-colors cursor-pointer ${
                sfxMuted
                  ? 'border-slate-200 bg-slate-100 text-slate-500'
                  : 'border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100'
              }`}
            >
              {sfxMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onToggleMusic}
              title={musicMuted ? 'تشغيل الموسيقى الهادئة' : 'كتم الموسيقى'}
              aria-label={musicMuted ? 'تشغيل الموسيقى الهادئة' : 'كتم الموسيقى'}
              className={`w-10 h-10 rounded-xl flex items-center justify-center border transition-colors cursor-pointer ${
                musicMuted
                  ? 'border-slate-200 bg-slate-100 text-slate-500'
                  : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
              }`}
            >
              <Music className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onToggleLightweight}
              title={lightweight ? 'تفعيل العرض ثلاثي الأبعاد' : 'الوضع الخفيف المصوّر'}
              aria-label={lightweight ? 'تفعيل العرض ثلاثي الأبعاد' : 'الوضع الخفيف المصوّر'}
              className="h-10 px-2.5 rounded-xl inline-flex items-center gap-1.5 border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              {lightweight ? <Box className="w-4 h-4 text-teal-700" /> : <ImageIcon className="w-4 h-4 text-teal-700" />}
              <span>{lightweight ? '3D' : 'خفيف'}</span>
            </button>

            <PWAInstallButton compact />
          </div>
        </div>

        <p className="text-xs font-medium text-white drop-shadow-[0_1px_3px_rgba(12,74,110,0.9)]">
          اللُّغَةُ الْعَرَبِيَّةُ «أُحِبُّ لُغَتِي» · الصَّفُّ الْأَوَّلُ الْأَسَاسِيُّ · الْفَصْلُ الدِّرَاسِيُّ الْأَوَّلُ
        </p>
      </footer>

      {/* Student Auth / Avatar / Greeting Modal */}
      {modalStep !== 'closed' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-3xl bg-white p-6 sm:p-7 shadow-2xl border border-slate-200 animate-celebration-pop">
            {modalStep === 'auth' && (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-2xl font-extrabold text-slate-900">
                      مَرْحَبًا بِالْبَطَلِ الصَّغِيرِ
                    </h2>
                    <p className="mt-1 text-sm text-slate-600">
                      {authMode === 'register'
                        ? 'اكْتُبِ اسْمَكَ وَصَفَّكَ وَاخْتَرْ رَمْزًا تُحِبُّهُ لِحِفْظِ نُجُومِكَ.'
                        : 'اكْتُبِ اسْمَكَ وَرَمْزَكَ السَّابِقَيْنِ لِاسْتِعَادَةِ جَوَاهِرِكَ.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setModalStep('closed')}
                    aria-label="إغلاق"
                    className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Segmented toggle between new adventure and returning student */}
                <div className="mt-5 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => {
                      audioEngine.playSfx('click');
                      setAuthMode('register');
                      setError('');
                    }}
                    className={`rounded-lg py-2.5 text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      authMode === 'register'
                        ? 'bg-white text-teal-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    أَبْدَأُ مُغَامَرَتِي
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      audioEngine.playSfx('click');
                      setAuthMode('login');
                      setError('');
                    }}
                    className={`rounded-lg py-2.5 text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      authMode === 'login'
                        ? 'bg-white text-teal-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    أُتَابِعُ مُغَامَرَتِي
                  </button>
                </div>

                {/* Strictly ONLY TWO inputs: اِسْمِي and رَمْزِي */}
                <form onSubmit={handleSubmitAuth} className="mt-5 space-y-4">
                  <div>
                    <label
                      htmlFor="student-name-input"
                      className="block font-display text-base font-bold text-slate-800 mb-1.5"
                    >
                      اِسْمِي
                    </label>
                    <input
                      id="student-name-input"
                      type="text"
                      autoFocus
                      autoComplete="off"
                      maxLength={48}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="مِثَالٌ: سَالِم"
                      className="w-full rounded-xl border-2 border-slate-200 bg-slate-50 px-4 py-3 text-lg font-semibold text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none transition-colors"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="student-code-input"
                      className="block font-display text-base font-bold text-slate-800 mb-1.5"
                    >
                      رَمْزِي
                    </label>
                    <input
                      id="student-code-input"
                      type="text"
                      autoComplete="off"
                      maxLength={32}
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      placeholder="اخْتَرْ رَقْمًا أَوْ كَلِمَةً تُحِبُّهَا"
                      className="w-full rounded-xl border-2 border-slate-200 bg-slate-50 px-4 py-3 text-lg font-semibold text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none transition-colors"
                    />
                  </div>

                  {authMode === 'register' && (
                    <div>
                      <span className="block font-display text-base font-bold text-slate-800 mb-2">
                        صَفِّي
                      </span>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2" role="radiogroup" aria-label="اختيار الصف">
                        {classSections.map((sec) => {
                          const active = selectedSection === sec;
                          return (
                            <button
                              key={sec}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              onClick={() => {
                                audioEngine.playSfx('click');
                                setSelectedSection(sec);
                                setError('');
                              }}
                              className={`rounded-xl border-2 px-3 py-2.5 font-display text-sm font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                                active
                                  ? 'border-amber-500 bg-amber-100 text-amber-950 shadow-[0_2px_0_#d97706]'
                                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-400 hover:bg-white'
                              }`}
                            >
                              {sec}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {error && (
                    <div
                      role="alert"
                      className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-950 leading-relaxed"
                    >
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="btn-3d w-full rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 py-3.5 font-display text-lg font-extrabold text-slate-950 shadow-[0_4px_0_#b45309] cursor-pointer"
                  >
                    {submitting
                      ? 'لَحْظَةً وَاحِدَةً...'
                      : authMode === 'register'
                        ? 'أَبْدَأُ مُغَامَرَتِي'
                        : 'أُتَابِعُ مُغَامَرَتِي'}
                  </button>
                </form>
              </>
            )}

            {modalStep === 'avatar' && pendingStudent && (
              <div className="text-center">
                <h2 className="font-display text-2xl font-extrabold text-slate-900">
                  اخْتَرْ شَخْصِيَّتَكَ يَا {pendingStudent.name}
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  سَتُرَافِقُكَ هَذِهِ الشَّخْصِيَّةُ فِي جَمِيعِ جُزُرِ الْمَمْلَكَةِ.
                </p>

                <div className="mt-5 grid grid-cols-3 gap-3">
                  {OMANI_AVATARS.map((av) => {
                    const active = selectedAvatar === av.id;
                    return (
                      <button
                        key={av.id}
                        type="button"
                        onClick={() => {
                          audioEngine.playSfx('click');
                          setSelectedAvatar(av.id);
                        }}
                        className={`flex flex-col items-center gap-2 rounded-2xl border-2 p-3 transition-transform cursor-pointer ${
                          active
                            ? 'border-amber-500 bg-amber-50 scale-[1.03]'
                            : 'border-slate-200 bg-white hover:border-teal-300'
                        }`}
                      >
                        <OmaniAvatar avatarId={av.id} size={72} />
                        <span className="font-display text-sm font-bold text-slate-800">{av.name}</span>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleConfirmAvatar()}
                  className="btn-3d mt-6 w-full rounded-xl bg-teal-700 hover:bg-teal-600 py-3.5 font-display text-lg font-extrabold text-white shadow-[0_4px_0_#115e59] cursor-pointer"
                >
                  تَأْكِيدُ الشَّخْصِيَّةِ
                </button>
              </div>
            )}

            {modalStep === 'welcome' && pendingStudent && (
              <div className="text-center py-2">
                <div className="flex justify-center">
                  <OmaniAvatar avatarId={pendingStudent.avatarId} size={104} className="shadow-md" />
                </div>
                <h2 className="mt-4 font-display text-2xl font-extrabold text-slate-900">
                  أَهْلًا بِكَ يَا {pendingStudent.name}
                </h2>
                <p className="mt-2 text-base text-slate-600 leading-relaxed">
                  فِي مَمْلَكَةِ الْحُرُوفِ تَنْتَظِرُكَ عِشْرُونَ جَوْهَرَةً لُغَوِيَّةً. هَيَّا نُضِيءُ الْجُزُرَ وَنَصِلُ إِلَى تَاجِ الْقَارِئِ الْمُبْدِعِ.
                </p>
                <p className="mt-3 text-xs font-semibold text-teal-800 tabular-nums">
                  {pendingStudent.section && pendingStudent.section !== UNASSIGNED_SECTION
                    ? `الصف: ${pendingStudent.section} · `
                    : ''}
                  {pendingStudent.masteredLettersCount} / 20 جوهرة · {pendingStudent.totalStars} نجمة
                </p>
                <button
                  type="button"
                  onClick={handleEnterKingdom}
                  className="btn-3d mt-6 w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 py-3.5 font-display text-lg font-extrabold text-slate-950 shadow-[0_4px_0_#b45309] cursor-pointer"
                >
                  <span>انْطَلِقْ إِلَى خَرِيطَةِ الْمَمْلَكَةِ</span>
                  <ArrowLeft className="w-5 h-5" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
