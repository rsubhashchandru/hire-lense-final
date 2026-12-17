export type UserRole = 'developer' | 'reviewer' | 'recruiter';

export type SubmissionStatus =
  | 'Submitted'
  | 'Analysed'
  | 'Quiz done'
  | 'Speaking done'
  | 'In review'
  | 'Third review'
  | 'Flagged'
  | 'Verified'
  | 'Analysis failed';

export interface HireLensUser {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
}

export interface ChallengeItem {
  id: string;
  title: string;
  roleTitle: string;
  category: string;
  difficulty: 'Medium' | 'Hard';
  description: string;
  skills: string[];
  requirements: string[];
  deadline: string;
  status: 'Open' | 'Closed';
  createdBy: string;
  createdByName: string;
  createdAt: string;
}

export interface AnalyzedRepoFile {
  path: string;
  size: number;
  chars: number;
  content: string;
}

export interface CommitSummary {
  sha: string;
  message: string;
  author: string;
  date: string;
}

export interface CodePrintAxes {
  commitFrequency: number;
  codeComplexity: number;
  languageDiversity: number;
  debugging: number;
  collaboration: number;
  consistency: number;
}

export interface CodePrintResult {
  axes: CodePrintAxes;
  averageScore: number;
  languages: Record<string, number>;
  commits: CommitSummary[];
  files: AnalyzedRepoFile[];
  totalCharsRead: number;
  skillMatchPercent: number;
  matchedSkills: string[];
  missingSkills: string[];
  analysedAt: string;
}

export interface QuizQuestionPublic {
  id: string;
  question: string;
  options: string[];
  evidencePath: string;
  evidenceQuote: string;
}

export interface QuizQuestionPrivate extends QuizQuestionPublic {
  answerIndex: number;
}

export interface SpeakingPromptQuestion {
  id: string;
  title: string;
  question: string;
  durationSec: number;
}

export interface SpeakingEvaluationItem {
  promptId: string;
  question: string;
  transcript: string;
  knowledge: number;
  relevance: number;
  clarity: number;
  structure: number;
  averageScore: number;
  scoredAt: string;
}

export interface PeerReviewItem {
  id: string;
  submissionId: string;
  submissionOwnerId: string;
  reviewerId: string;
  reviewerName: string;
  correctness: number;
  structure: number;
  documentation: number;
  edgeCases: number;
  innovation: number;
  totalScore: number;
  comment: string;
  createdAt: string;
}

export interface FeedbackReport {
  summary: string;
  strengths: string[];
  weakAreas: string[];
  nextSteps: string[];
  generatedAt: string;
}

export interface SubmissionItem {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  challengeId: string;
  challengeTitle: string;
  repoUrl: string;
  commitShaInput: string;
  resolvedSha: string;
  consentConfirmed: boolean;
  status: SubmissionStatus;
  analysisError?: string;
  codePrint?: CodePrintResult;
  quizQuestions?: QuizQuestionPublic[];
  quizSubmitted: boolean;
  quizCorrectCount?: number;
  quizTotalCount?: number;
  quizScore?: number;
  tabSwitchCount: number;
  speakingPrompts?: SpeakingPromptQuestion[];
  speakingItems: SpeakingEvaluationItem[];
  speakingScore?: number;
  speakingError?: string;
  peerReviewScore?: number;
  reviewCount: number;
  isFlagged: boolean;
  flagReason?: string;
  flagStatus?: 'none' | 'pending_review' | 'cleared' | 'confirmed';
  appealText?: string;
  appealSubmittedAt?: string;
  pri?: number;
  feedbackReport?: FeedbackReport;
  createdAt: string;
  updatedAt: string;
}

export interface InvitationItem {
  id: string;
  candidateId: string;
  candidateName: string;
  recruiterId: string;
  recruiterName: string;
  submissionId: string;
  challengeTitle: string;
  date: string;
  time: string;
  meetingLink: string;
  message: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  body: string;
  read: boolean;
  linkView?: string;
  createdAt: string;
}

export interface PassportPublicView {
  id: string;
  userId: string;
  candidateName: string;
  isPublic: boolean;
  pri: number | null;
  verifiedCount: number;
  scores: {
    peerReview: number | null;
    quiz: number | null;
    codePrint: number | null;
    speaking: number | null;
  };
  latestCodePrint?: {
    axes: CodePrintAxes;
    languages: Record<string, number>;
  };
  verifiedChallenges: {
    submissionId: string;
    challengeTitle: string;
    roleTitle: string;
    repoUrl: string;
    resolvedSha: string;
    pri: number;
    verifiedAt: string;
  }[];
  updatedAt: string;
}
