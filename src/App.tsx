import React, { useCallback, useEffect, useState } from 'react';
import { KingdomMap } from './components/KingdomMap';
import { LandingScreen } from './components/LandingScreen';
import { LetterWorld } from './components/LetterWorld';
import { OfflineSyncBar } from './components/PWAControls';
import { ReviewWorld } from './components/ReviewWorld';
import { TeacherDashboard } from './components/TeacherDashboard';
import { TreasuresRoom } from './components/TreasuresRoom';
import { DEFAULT_APP_SETTINGS } from './data/units';
import {
  fetchCurriculum,
  flushOfflineAttempts,
  readOfflineQueue,
  setStudentToken,
  type SubmitAttemptOutcome,
} from './services/api';
import type {
  AppSettings,
  GameId,
  LetterId,
  LetterOverride,
  ReviewId,
  StudentProfile,
} from './types';
import { audioEngine } from './utils/audio';
import { isLetterUnlockedForStudent, isUnitReviewUnlockedForStudent } from './utils/progression';
import { UNITS } from './data/units';

type AppView =
  | { name: 'landing' }
  | { name: 'map' }
  | { name: 'letter'; letterId: LetterId; initialGame?: GameId }
  | { name: 'review'; reviewId: ReviewId }
  | { name: 'treasures' }
  | { name: 'teacher' };

const PREF_LIGHTWEIGHT_KEY = 'kingdom_pref_lightweight';

export function App() {
  const [view, setView] = useState<AppView>({ name: 'landing' });
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [overrides, setOverrides] = useState<Partial<Record<LetterId, LetterOverride>>>({});
  const [student, setStudent] = useState<StudentProfile | null>(null);

  const [sfxMuted, setSfxMuted] = useState<boolean>(() => audioEngine.isSfxMuted());
  const [musicMuted, setMusicMuted] = useState<boolean>(() => audioEngine.isMusicMuted());
  const [lightweight, setLightweight] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(PREF_LIGHTWEIGHT_KEY) === '1';
    } catch {
      return false;
    }
  });

  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [syncingQueue, setSyncingQueue] = useState(false);

  const loadCurriculum = useCallback(async () => {
    try {
      const res = await fetchCurriculum();
      setSettings(res.settings);
      setOverrides(res.overrides);
    } catch {
      // Retain built-in Omani defaults if offline on boot
    }
  }, []);

  useEffect(() => {
    void loadCurriculum();
  }, [loadCurriculum]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [view]);

  const runQueueSync = useCallback(async (studentId: string) => {
    const queued = readOfflineQueue(studentId);
    setPendingSyncCount(queued.length);
    if (queued.length === 0 || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    setSyncingQueue(true);
    try {
      const result = await flushOfflineAttempts(studentId);
      setPendingSyncCount(result.remainingCount);
      if (result.latestStudent) {
        setStudent(result.latestStudent);
      }
    } finally {
      setSyncingQueue(false);
    }
  }, []);

  useEffect(() => {
    if (!student) {
      setPendingSyncCount(0);
      return;
    }
    setPendingSyncCount(readOfflineQueue(student.id).length);
    const onOnline = () => {
      void runQueueSync(student.id);
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [student, runQueueSync]);

  const handleToggleSfx = () => {
    const next = !sfxMuted;
    audioEngine.setSfxMuted(next);
    setSfxMuted(next);
    if (!next) audioEngine.playSfx('click');
  };

  const handleToggleMusic = () => {
    const next = !musicMuted;
    audioEngine.setMusicMuted(next);
    setMusicMuted(next);
  };

  const handleToggleLightweight = () => {
    const next = !lightweight;
    setLightweight(next);
    try {
      window.localStorage.setItem(PREF_LIGHTWEIGHT_KEY, next ? '1' : '0');
    } catch {
      // ignore
    }
    audioEngine.playSfx('click');
  };

  const handleStudentReady = (nextStudent: StudentProfile, nextSettings: AppSettings) => {
    setStudent(nextStudent);
    setSettings(nextSettings);
    void loadCurriculum();
    void runQueueSync(nextStudent.id);
    setView({ name: 'map' });
  };

  const handleStudentLogout = () => {
    audioEngine.stopSpeech();
    audioEngine.playSfx('click');
    setStudentToken(null);
    setStudent(null);
    setView({ name: 'landing' });
  };

  const handleResultSynced = useCallback(
    (outcome: SubmitAttemptOutcome) => {
      if (outcome.student) {
        setStudent(outcome.student);
      }
      if (student) {
        setPendingSyncCount(readOfflineQueue(student.id).length);
      }
    },
    [student],
  );

  const handleExitTeacher = () => {
    void loadCurriculum();
    setView({ name: 'landing' });
  };

  return (
    <div dir="rtl" className="min-h-screen font-sans antialiased">
      {view.name === 'landing' && (
        <LandingScreen
          settings={settings}
          lightweight={lightweight}
          sfxMuted={sfxMuted}
          musicMuted={musicMuted}
          onToggleLightweight={handleToggleLightweight}
          onToggleSfx={handleToggleSfx}
          onToggleMusic={handleToggleMusic}
          onStudentReady={handleStudentReady}
          onOpenTeacher={() => setView({ name: 'teacher' })}
        />
      )}

      {view.name === 'map' && student && (
        <KingdomMap
          student={student}
          settings={settings}
          overrides={overrides}
          sfxMuted={sfxMuted}
          musicMuted={musicMuted}
          onToggleSfx={handleToggleSfx}
          onToggleMusic={handleToggleMusic}
          onSelectLetter={(letterId, initialGame) => {
            if (!isLetterUnlockedForStudent(letterId, student.letterProgress, overrides)) return;
            setView({ name: 'letter', letterId, initialGame });
          }}
          onSelectReview={(reviewId) => {
            const unit = UNITS.find((u) => u.reviewId === reviewId);
            if (unit && !isUnitReviewUnlockedForStudent(unit.letterIds, student.letterProgress)) return;
            setView({ name: 'review', reviewId });
          }}
          onOpenTreasures={() => setView({ name: 'treasures' })}
          onLogout={handleStudentLogout}
        />
      )}

      {view.name === 'letter' && student && (
        <LetterWorld
          letterId={view.letterId}
          initialGame={view.initialGame}
          student={student}
          settings={settings}
          overrides={overrides}
          sfxMuted={sfxMuted}
          onToggleSfx={handleToggleSfx}
          onResultSynced={handleResultSynced}
          onSelectLetter={(letterId) => {
            if (!isLetterUnlockedForStudent(letterId, student.letterProgress, overrides)) return;
            setView({ name: 'letter', letterId });
          }}
          onBackToMap={() => setView({ name: 'map' })}
        />
      )}

      {view.name === 'review' && student && (
        <ReviewWorld
          reviewId={view.reviewId}
          student={student}
          settings={settings}
          overrides={overrides}
          sfxMuted={sfxMuted}
          onToggleSfx={handleToggleSfx}
          onResultSynced={handleResultSynced}
          onBackToMap={() => setView({ name: 'map' })}
        />
      )}

      {view.name === 'treasures' && student && (
        <TreasuresRoom
          student={student}
          settings={settings}
          overrides={overrides}
          onStudentUpdated={setStudent}
          onSelectLetter={(letterId) => {
            if (!isLetterUnlockedForStudent(letterId, student.letterProgress, overrides)) return;
            setView({ name: 'letter', letterId });
          }}
          onBackToMap={() => setView({ name: 'map' })}
        />
      )}

      {view.name === 'teacher' && (
        <TeacherDashboard initialSettings={settings} onExit={handleExitTeacher} />
      )}

      {student && view.name !== 'teacher' && (
        <OfflineSyncBar
          pendingCount={pendingSyncCount}
          syncing={syncingQueue}
          onSyncNow={() => void runQueueSync(student.id)}
        />
      )}
    </div>
  );
}

export default App;
