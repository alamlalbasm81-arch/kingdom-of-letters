export type UnitId = 'unit1' | 'unit2' | 'unit3' | 'unit4';

export type LetterId =
  | 'ba' | 'lam' | 'mim' | 'ra'
  | 'dal' | 'sin' | 'kaf' | 'nun'
  | 'fa' | 'ta' | 'ha' | 'qaf' | 'zay' | 'tta'
  | 'hamza' | 'jim' | 'waw' | 'shin' | 'ayn' | 'dhaa';

export type ReviewId = 'review_unit1' | 'review_unit2' | 'review_unit3' | 'review_unit4';
export type AdventureId = LetterId | ReviewId;

export type SkillKey =
  | 'visual_recognition'
  | 'letter_forms'
  | 'sound_discrimination'
  | 'syllable_synthesis'
  | 'word_reading';

export type GameId =
  | 'bubbles'
  | 'gem_mine'
  | 'letter_train'
  | 'sound_island'
  | 'syllable_factory'
  | 'detective'
  | 'word_baskets'
  | 'missing_bridge'
  | 'word_rocket'
  | 'letter_maze'
  | 'word_garden'
  | 'word_shop'
  | 'magic_pen'
  | 'platformer'
  | 'mastery_gate';

export type AdaptiveLevel = 'explorer' | 'adventurer' | 'creator';

export interface LetterFormItem {
  key: string;
  label: string;
  glyph: string;
  exampleWord: string;
  hint: string;
  note?: string;
}

export interface LetterSoundItem {
  key: string;
  label: string;
  category: 'short' | 'long' | 'sukoon' | 'tanween' | 'shadda';
  display: string;
  speakText: string;
  vowelMarkName: string;
}

export interface LetterWordItem {
  id: string;
  word: string;
  /** Arabic phonetic syllabification (الساكن مع ما قبله، المد مع الممدود) */
  syllables: string[];
  formKey: string;
  soundKey: string;
  /** Optional basket tag for special lessons like التاء المفتوحة/المربوطة or قصير/طويل */
  specialCategory?: string;
  /** Icon key rendered by WordIllustration */
  icon: string;
  /** Optional missing-letter prompt with blank */
  missingPrompt: string;
  missingAnswer: string;
  distractorLetters: string[];
  /** Custom image uploaded/set by teacher (relative URL only) */
  customImageUrl?: string;
  needsReview?: boolean;
}

export interface ReadingSentence {
  id: string;
  text: string;
  words: string[];
  focusWords: string[];
  icon: string;
}

export interface TraceGuide {
  /** Normalized 0..100 SVG path strings in authentic right-to-left writing order */
  strokes: Array<{
    d: string;
    startX: number;
    startY: number;
    dirX: number;
    dirY: number;
    label: string;
  }>;
  dots?: Array<{ cx: number; cy: number; r?: number }>;
  baselineY: number;
  guidanceNote: string;
}

export interface QuizQuestion {
  id: string;
  skill: SkillKey;
  prompt: string;
  speakPrompt?: string;
  displayWord?: string;
  displayIcon?: string;
  displaySyllables?: string[];
  options: string[];
  correctAnswer: string;
  hint: string;
  example: string;
  /** Parallel remediation question shown after repeated mistakes */
  followUp?: {
    prompt: string;
    displayWord?: string;
    displayIcon?: string;
    options: string[];
    correctAnswer: string;
    hint: string;
  };
}

export interface LetterData {
  id: LetterId;
  order: number;
  unitId: UnitId;
  isolated: string;
  /** Alternate base Unicode characters recognized as this letter inside vocalized words (e.g. ة for ت, أ إ ؤ ئ for ء) */
  matchChars: string[];
  name: string;
  soundLabel: string;
  soundSpeakText: string;
  sourceDoc: string;
  sourcePage: number;
  sourcePageArabic: string;
  gemName: string;
  gemColor: string;
  accentHex: string;
  nonConnecting: boolean;
  orthographyNote: string;
  specialMode?: 'taa_pair' | 'hamza_carriers' | 'non_connecting';
  forms: LetterFormItem[];
  sounds: LetterSoundItem[];
  distractorPool: string[];
  syllableCards: Array<{ text: string; type: string; speakText: string }>;
  words: LetterWordItem[];
  sentences: ReadingSentence[];
  skillsTarget: string[];
  featuredGames: GameId[];
  traceGuide: TraceGuide;
  reviewStatus: 'needs_teacher_review' | 'approved';
  reviewNote: string;
  /** Optional custom quiz overrides authored by teacher */
  customQuestions?: QuizQuestion[];
}

export interface LetterOverride {
  letterId: LetterId;
  unlocked: boolean;
  reviewStatus: 'needs_teacher_review' | 'approved';
  reviewNote?: string;
  sourceDoc?: string;
  sourcePage?: number;
  words?: LetterWordItem[];
  sentences?: ReadingSentence[];
  customQuestions?: QuizQuestion[];
  /** Map from audioKey (e.g. 'letter', 'sound_fatha', 'word_1', 'sentence_1') to safe '/api/audio/...' URL */
  audioMap: Record<string, string>;
  updatedAt: string;
}

export interface UnitDefinition {
  id: UnitId;
  reviewId: ReviewId;
  order: number;
  title: string;
  worldSubtitle: string;
  themeName: string;
  gemColor: string;
  accentBg: string;
  accentBorder: string;
  accentText: string;
  softBg: string;
  headerGradient: string;
  letterIds: LetterId[];
  bookReference: string;
}

export interface AttemptAnswerSubmission {
  questionId: string;
  skill: SkillKey;
  firstAnswer: string;
  finalAnswer: string;
  attemptsCount: number;
  hintsUsed: number;
}

export interface AttemptRecord {
  attemptId: string;
  studentId: string;
  studentName: string;
  grade: string;
  section: string;
  adventureId: AdventureId;
  mode: 'game' | 'assessment' | 'review';
  gameId?: GameId;
  challengeName: string;
  completedAt: string;
  correctCount: number;
  wrongCount: number;
  totalQuestions: number;
  firstTryNoHintCorrect: number;
  attemptsTotal: number;
  hintsUsed: number;
  /** Computed strictly from first-try answers before hints (for assessment/review) */
  masteryPercent: number;
  /** Motivational stars 0..3 (never deducted) */
  starsEarned: number;
  masteredSkills: SkillKey[];
  supportSkills: SkillKey[];
  serverVerified: boolean;
}

export interface LetterProgressSummary {
  letterId: LetterId;
  gameStars: number;
  completedGames: GameId[];
  bestAssessmentMastery: number | null;
  latestAssessmentMastery: number | null;
  assessmentAttempts: number;
  mastered: boolean;
  completionPercent: number;
  lastActivityAt: string | null;
}

export interface StudentProfile {
  id: string;
  name: string;
  grade: string;
  section: string;
  avatarId: string;
  createdAt: string;
  lastActiveAt: string;
  totalStars: number;
  masteredLettersCount: number;
  overallProgressPercent: number;
  adaptiveLevel: AdaptiveLevel;
  skillScores: Record<SkillKey, number | null>;
  weakSkills: SkillKey[];
  strongSkills: SkillKey[];
  letterProgress: Record<LetterId, LetterProgressSummary>;
  completedReviews: Record<ReviewId, { bestMastery: number; stars: number; completedAt: string }>;
  badges: string[];
  gameDrafts: Record<string, { stepIndex: number; savedAt: string; data?: Record<string, unknown> }>;
}

export interface TeacherNotification {
  id: string;
  studentId: string;
  studentName: string;
  section: string;
  adventureId: AdventureId;
  challengeName: string;
  mode: 'game' | 'assessment' | 'review';
  masteryPercent: number;
  starsEarned: number;
  createdAt: string;
  read: boolean;
}

export interface AppSettings {
  schoolName: string;
  teacherName: string;
  appTitle: string;
  appSubtitle: string;
  motto: string;
  gradeLabel: string;
  masteryThreshold: number;
  sections: string[];
}

export interface QueuedAttemptPayload {
  attemptId: string;
  studentId: string;
  adventureId: AdventureId;
  mode: 'game' | 'assessment' | 'review';
  gameId?: GameId;
  challengeName: string;
  completedAt: string;
  answers: AttemptAnswerSubmission[];
  starsRequested?: number;
  correctCount?: number;
  wrongCount?: number;
  hintsUsed?: number;
}
