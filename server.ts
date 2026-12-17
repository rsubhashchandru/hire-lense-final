import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import {
  generateCandidateComparisonAdvice,
  generateFeedbackReport,
  generateRepositoryQuizAndSpeakingPrompts,
  transcribeAndScoreSpeaking,
} from './server/gemini.ts';
import { inspectPublicGitHubRepo } from './server/github.ts';
import { addNotification, getDb, saveDb } from './server/store.ts';
import type {
  ChallengeItem,
  HireLensUser,
  InvitationItem,
  PeerReviewItem,
  PassportPublicView,
  SubmissionItem,
  UserRole,
} from './src/types.ts';

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as {
  projectId: string;
};

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

interface AuthenticatedRequest extends Request {
  authUser?: {
    uid: string;
    email: string;
    name: string;
    picture?: string;
  };
}

function timingSafeMatch(input: string, secret: string | undefined): boolean {
  if (!secret || !secret.trim()) return false;
  const a = Buffer.from(input.trim(), 'utf-8');
  const b = Buffer.from(secret.trim(), 'utf-8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function verifyBearerUser(req: Request): Promise<{
  uid: string;
  email: string;
  name: string;
  picture?: string;
} | null> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return null;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) return null;
  const decoded = await adminAuth.verifyIdToken(token);
  if (!decoded.email || decoded.email_verified === false) {
    throw new Error('Verified email address is required.');
  }
  return {
    uid: decoded.uid,
    email: decoded.email,
    name: decoded.name || decoded.email.split('@')[0] || 'HireLens User',
    picture: decoded.picture,
  };
}

async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = await verifyBearerUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required. Please sign in with Google.' });
      return;
    }
    req.authUser = user;
    next();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid session token';
    res.status(401).json({ error: `Session verification failed: ${msg}` });
  }
}

function requireRole(allowed: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const uid = req.authUser?.uid;
    if (!uid) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const db = getDb();
    const profile = db.users[uid];
    if (!profile || !allowed.includes(profile.role)) {
      res.status(403).json({
        error: `Access denied. Required role: ${allowed.join(' or ')}.`,
      });
      return;
    }
    next();
  };
}

function computePriIfComplete(sub: SubmissionItem): number | undefined {
  if (
    typeof sub.peerReviewScore === 'number' &&
    typeof sub.quizScore === 'number' &&
    sub.codePrint &&
    typeof sub.speakingScore === 'number'
  ) {
    return Math.round(
      0.4 * sub.peerReviewScore +
        0.25 * sub.quizScore +
        0.2 * sub.codePrint.averageScore +
        0.15 * sub.speakingScore
    );
  }
  return undefined;
}

function computePeerReviewAggregate(reviews: PeerReviewItem[]): {
  score: number | undefined;
  needsThirdReview: boolean;
} {
  if (reviews.length < 2) {
    return { score: undefined, needsThirdReview: false };
  }
  if (reviews.length === 2) {
    const gap = Math.abs(reviews[0].totalScore - reviews[1].totalScore);
    if (gap >= 20) {
      return { score: undefined, needsThirdReview: true };
    }
    return {
      score: Math.round((reviews[0].totalScore + reviews[1].totalScore) / 2),
      needsThirdReview: false,
    };
  }
  const sorted = [...reviews]
    .slice(0, 3)
    .map((r) => r.totalScore)
    .sort((a, b) => a - b);
  return { score: sorted[1], needsThirdReview: false };
}

function sanitizeSubmissionForCandidate(sub: SubmissionItem): SubmissionItem {
  // Ensures quizKeys never touch submissions; quizQuestions already omit answerIndex
  return sub;
}

const app = express();
app.use(express.json({ limit: '15mb' }));

// 1. Auth Session & Invite-Code Role Verification
app.post('/api/auth/session', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const authUser = req.authUser!;
  const body = (req.body ?? {}) as { requestedRole?: UserRole; inviteCode?: string };
  const requestedRole = body.requestedRole;
  const inviteCode = typeof body.inviteCode === 'string' ? body.inviteCode : '';

  const db = getDb();
  const existing = db.users[authUser.uid];
  const now = new Date().toISOString();

  // If no explicit role change requested and profile exists, return profile
  if (existing && (!requestedRole || requestedRole === existing.role)) {
    existing.displayName = authUser.name;
    existing.email = authUser.email;
    existing.photoURL = authUser.picture;
    existing.updatedAt = now;
    saveDb();
    res.json({ user: existing });
    return;
  }

  let finalRole: UserRole = existing?.role ?? 'developer';

  if (requestedRole === 'reviewer') {
    const secret = process.env.REVIEWER_INVITE_CODE;
    if (!secret || !secret.trim()) {
      res.status(403).json({
        error: 'Reviewer invite code is not configured on the server (REVIEWER_INVITE_CODE).',
      });
      return;
    }
    if (!timingSafeMatch(inviteCode, secret)) {
      res.status(403).json({ error: 'Invalid Reviewer invite code.' });
      return;
    }
    finalRole = 'reviewer';
  } else if (requestedRole === 'recruiter') {
    const secret = process.env.RECRUITER_INVITE_CODE;
    if (!secret || !secret.trim()) {
      res.status(403).json({
        error: 'Recruiter invite code is not configured on the server (RECRUITER_INVITE_CODE).',
      });
      return;
    }
    if (!timingSafeMatch(inviteCode, secret)) {
      res.status(403).json({ error: 'Invalid Recruiter invite code.' });
      return;
    }
    finalRole = 'recruiter';
  } else if (requestedRole === 'developer') {
    finalRole = 'developer';
  }

  const profile: HireLensUser = {
    uid: authUser.uid,
    email: authUser.email,
    displayName: authUser.name,
    photoURL: authUser.picture,
    role: finalRole,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  db.users[authUser.uid] = profile;
  saveDb();
  res.json({ user: profile });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const profile = db.users[req.authUser!.uid] ?? null;
  res.json({ user: profile });
});

// 2. Challenges
app.get('/api/challenges', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const list = Object.values(db.challenges).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
  res.json({ challenges: list });
});

app.post(
  '/api/challenges',
  requireAuth,
  requireRole(['recruiter']),
  (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body ?? {}) as {
      title?: string;
      roleTitle?: string;
      category?: string;
      difficulty?: 'Medium' | 'Hard';
      description?: string;
      skills?: string[];
      requirements?: string[];
      deadline?: string;
    };

    const title = String(body.title ?? '').trim();
    const roleTitle = String(body.roleTitle ?? '').trim();
    const category = String(body.category ?? 'Engineering').trim();
    const difficulty = body.difficulty === 'Medium' ? 'Medium' : 'Hard';
    const description = String(body.description ?? '').trim();
    const deadline = String(body.deadline ?? '').trim();
    const skills = Array.isArray(body.skills)
      ? body.skills.map((s) => String(s).trim()).filter(Boolean).slice(0, 12)
      : [];
    const requirements = Array.isArray(body.requirements)
      ? body.requirements.map((r) => String(r).trim()).filter(Boolean).slice(0, 10)
      : [];

    if (title.length < 3 || roleTitle.length < 2 || description.length < 10 || skills.length === 0 || !deadline) {
      res.status(400).json({
        error: 'Please fill title, role, description, at least one skill, and deadline.',
      });
      return;
    }

    const db = getDb();
    const id = `chal_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const challenge: ChallengeItem = {
      id,
      title,
      roleTitle,
      category,
      difficulty,
      description,
      skills,
      requirements:
        requirements.length > 0
          ? requirements
          : [
              'Include a clear README.md explaining architecture, trade-offs, and test instructions.',
              'Static analysis reads up to 14 key files (48,000 characters max); no repository code is executed.',
              'After CodePrint, complete the 10-question Repository Quiz and two 90-second Speaking Round prompts.',
            ],
      deadline,
      status: 'Open',
      createdBy: req.authUser!.uid,
      createdByName: req.authUser!.name,
      createdAt: new Date().toISOString(),
    };

    db.challenges[id] = challenge;
    saveDb();
    res.status(201).json({ challenge });
  }
);

// 3. Developer Submissions & GitHub CodePrint
app.get('/api/submissions/mine', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const mine = Object.values(db.submissions)
    .filter((s) => s.userId === req.authUser!.uid)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map(sanitizeSubmissionForCandidate);

  const invitations = Object.values(db.invitations)
    .filter((inv) => inv.candidateId === req.authUser!.uid)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const passport = db.passports[req.authUser!.uid] ?? null;

  res.json({ submissions: mine, invitations, passport });
});

app.post('/api/submissions', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const body = (req.body ?? {}) as {
    challengeId?: string;
    repoUrl?: string;
    commitSha?: string;
    consentConfirmed?: boolean;
  };

  if (!body.consentConfirmed) {
    res.status(400).json({ error: 'Consent confirmation is required before submission.' });
    return;
  }

  const db = getDb();
  const challenge = body.challengeId ? db.challenges[body.challengeId] : undefined;
  if (!challenge) {
    res.status(404).json({ error: 'Challenge not found.' });
    return;
  }

  const repoUrl = String(body.repoUrl ?? '').trim().replace(/\/$/, '');
  if (!/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repoUrl)) {
    res.status(400).json({
      error: 'Invalid GitHub URL. Expected format: https://github.com/owner/repository',
    });
    return;
  }
  const commitShaInput = String(body.commitSha ?? '').trim();
  const now = new Date().toISOString();
  const id = `sub_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const submission: SubmissionItem = {
    id,
    userId: req.authUser!.uid,
    userName: req.authUser!.name,
    userEmail: req.authUser!.email,
    challengeId: challenge.id,
    challengeTitle: challenge.title,
    repoUrl,
    commitShaInput,
    resolvedSha: commitShaInput || 'pending',
    consentConfirmed: true,
    status: 'Submitted',
    quizSubmitted: false,
    tabSwitchCount: 0,
    speakingItems: [],
    reviewCount: 0,
    isFlagged: false,
    flagStatus: 'none',
    createdAt: now,
    updatedAt: now,
  };

  db.submissions[id] = submission;
  saveDb();

  try {
    const analysis = await inspectPublicGitHubRepo({
      repoUrl,
      commitShaInput,
      requiredSkills: challenge.skills,
    });
    submission.resolvedSha = analysis.resolvedSha;
    submission.codePrint = analysis.codePrint;
    submission.status = 'Analysed';
    submission.analysisError = undefined;
    submission.updatedAt = new Date().toISOString();
    saveDb();

    addNotification(
      submission.userId,
      'CodePrint Analysis Ready',
      `${challenge.title} (${analysis.resolvedSha.slice(0, 7)}) was analysed. Proceed to your Repository Quiz.`,
      `tracker:${submission.id}`
    );

    res.status(201).json({ submission });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'GitHub analysis failed.';
    submission.status = 'Analysis failed';
    submission.analysisError = msg;
    submission.updatedAt = new Date().toISOString();
    saveDb();
    res.status(201).json({ submission, analysisError: msg });
  }
});

app.post(
  '/api/submissions/:id/retry-analysis',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const submission = db.submissions[req.params.id];
    if (!submission || submission.userId !== req.authUser!.uid) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }
    const challenge = db.challenges[submission.challengeId];
    if (!challenge) {
      res.status(404).json({ error: 'Challenge not found.' });
      return;
    }

    try {
      const analysis = await inspectPublicGitHubRepo({
        repoUrl: submission.repoUrl,
        commitShaInput: submission.commitShaInput,
        requiredSkills: challenge.skills,
      });
      submission.resolvedSha = analysis.resolvedSha;
      submission.codePrint = analysis.codePrint;
      submission.status = 'Analysed';
      submission.analysisError = undefined;
      submission.updatedAt = new Date().toISOString();
      saveDb();
      res.json({ submission });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'GitHub analysis failed.';
      submission.status = 'Analysis failed';
      submission.analysisError = msg;
      submission.updatedAt = new Date().toISOString();
      saveDb();
      res.status(502).json({ error: msg, submission });
    }
  }
);

// 4. Repository Quiz (Gemini Verified MCQs + Server-Only Grading)
app.post(
  '/api/submissions/:id/quiz/generate',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const submission = db.submissions[req.params.id];
    if (!submission || submission.userId !== req.authUser!.uid) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }
    if (!submission.codePrint) {
      res.status(400).json({ error: 'Complete GitHub CodePrint analysis first.' });
      return;
    }

    if (submission.quizQuestions && submission.quizQuestions.length > 0 && submission.speakingPrompts) {
      res.json({
        quizQuestions: submission.quizQuestions,
        speakingPrompts: submission.speakingPrompts,
      });
      return;
    }

    try {
      const generated = await generateRepositoryQuizAndSpeakingPrompts({
        challengeTitle: submission.challengeTitle,
        files: submission.codePrint.files,
      });

      // Keep answer keys ONLY in server-side quizKeys
      db.quizKeys[submission.id] = generated.quiz;
      submission.quizQuestions = generated.quiz.map(({ answerIndex: _omit, ...pub }) => pub);
      submission.speakingPrompts = generated.speakingPrompts;
      submission.updatedAt = new Date().toISOString();
      saveDb();

      res.json({
        quizQuestions: submission.quizQuestions,
        speakingPrompts: submission.speakingPrompts,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to generate repository quiz.';
      res.status(502).json({ error: msg });
    }
  }
);

app.post(
  '/api/submissions/:id/quiz/tab-switch',
  requireAuth,
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const submission = db.submissions[req.params.id];
    if (!submission || submission.userId !== req.authUser!.uid) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }
    submission.tabSwitchCount += 1;
    submission.isFlagged = true;
    submission.flagStatus = 'pending_review';
    submission.flagReason = `Tab switching detected (${submission.tabSwitchCount}x) during Repository Quiz`;
    submission.updatedAt = new Date().toISOString();
    saveDb();
    res.json({ tabSwitchCount: submission.tabSwitchCount, isFlagged: true });
  }
);

app.post(
  '/api/submissions/:id/quiz/submit',
  requireAuth,
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const submission = db.submissions[req.params.id];
    if (!submission || submission.userId !== req.authUser!.uid) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }
    if (submission.quizSubmitted) {
      res.status(409).json({ error: 'Repository Quiz has already been submitted.' });
      return;
    }

    const keyList = db.quizKeys[submission.id];
    if (!keyList || keyList.length === 0) {
      res.status(400).json({ error: 'Quiz answer key not found. Regenerate quiz first.' });
      return;
    }

    const body = (req.body ?? {}) as { answers?: Record<string, number> };
    const answers = body.answers ?? {};
    let correctCount = 0;
    for (const q of keyList) {
      if (answers[q.id] === q.answerIndex) {
        correctCount += 1;
      }
    }

    const totalCount = keyList.length;
    const quizScore = Math.round((correctCount / Math.max(1, totalCount)) * 100);

    submission.quizSubmitted = true;
    submission.quizCorrectCount = correctCount;
    submission.quizTotalCount = totalCount;
    submission.quizScore = quizScore;
    submission.status = 'Quiz done';
    submission.updatedAt = new Date().toISOString();
    saveDb();

    addNotification(
      submission.userId,
      'Repository Quiz Graded',
      `Scored ${quizScore}% (${correctCount}/${totalCount}) on ${submission.challengeTitle}. Complete the Speaking Round next.`,
      `tracker:${submission.id}`
    );

    res.json({ submission });
  }
);

// 5. Speaking Round (Audio Transcription & Scoring, Audio Never Retained)
app.post(
  '/api/submissions/:id/speaking/score',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const submission = db.submissions[req.params.id];
    if (!submission || submission.userId !== req.authUser!.uid) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }
    if (!submission.codePrint || !submission.speakingPrompts) {
      res.status(400).json({ error: 'Complete CodePrint and quiz setup before speaking round.' });
      return;
    }

    const body = (req.body ?? {}) as {
      promptId?: string;
      base64Audio?: string;
      mimeType?: string;
    };

    const promptObj = submission.speakingPrompts.find((p) => p.id === body.promptId);
    if (!promptObj) {
      res.status(400).json({ error: 'Invalid speaking prompt ID.' });
      return;
    }
    if (!body.base64Audio || typeof body.base64Audio !== 'string') {
      res.status(400).json({ error: 'Audio recording payload is required.' });
      return;
    }

    const allowedAudioMimes = ['audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/ogg'];
    const mimeType = allowedAudioMimes.includes(body.mimeType ?? '')
      ? (body.mimeType as string)
      : 'audio/webm';

    try {
      const scored = await transcribeAndScoreSpeaking({
        base64Audio: body.base64Audio,
        mimeType,
        promptQuestion: promptObj.question,
        challengeTitle: submission.challengeTitle,
        files: submission.codePrint.files,
      });
      // body.base64Audio is never written to store or disk

      const item = {
        promptId: promptObj.id,
        question: promptObj.question,
        transcript: scored.transcript,
        knowledge: scored.knowledge,
        relevance: scored.relevance,
        clarity: scored.clarity,
        structure: scored.structure,
        averageScore: scored.averageScore,
        scoredAt: new Date().toISOString(),
      };

      submission.speakingItems = [
        ...submission.speakingItems.filter((s) => s.promptId !== promptObj.id),
        item,
      ];
      submission.speakingError = undefined;

      if (submission.speakingItems.length >= submission.speakingPrompts.length) {
        const sum = submission.speakingItems.reduce((acc, s) => acc + s.averageScore, 0);
        submission.speakingScore = Math.round(sum / submission.speakingItems.length);
        submission.status = submission.isFlagged ? 'Flagged' : 'In review';

        addNotification(
          submission.userId,
          submission.isFlagged ? 'Submission Flagged for Review' : 'Sent to Peer Review',
          `${submission.challengeTitle} speaking round scored (${submission.speakingScore}/100) and queued for two independent human reviewers.`,
          `tracker:${submission.id}`
        );
      } else {
        submission.status = 'Speaking done';
      }

      submission.updatedAt = new Date().toISOString();
      saveDb();
      res.json({ submission });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Speaking evaluation failed.';
      submission.speakingError = msg;
      submission.updatedAt = new Date().toISOString();
      saveDb();
      res.status(502).json({ error: msg, submission });
    }
  }
);

// 6. Candidate Appeal for Flagged Submission
app.post(
  '/api/submissions/:id/appeal',
  requireAuth,
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const submission = db.submissions[req.params.id];
    if (!submission || submission.userId !== req.authUser!.uid) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }
    if (!submission.isFlagged) {
      res.status(400).json({ error: 'Only flagged submissions can be appealed.' });
      return;
    }
    const body = (req.body ?? {}) as { appealText?: string };
    const text = String(body.appealText ?? '').trim();
    if (text.length < 10) {
      res.status(400).json({ error: 'Please write an explanation (at least 10 characters).' });
      return;
    }
    submission.appealText = text.slice(0, 2000);
    submission.appealSubmittedAt = new Date().toISOString();
    submission.isFlagged = true;
    submission.flagStatus = 'pending_review';
    submission.status = 'Flagged';
    submission.updatedAt = new Date().toISOString();
    saveDb();

    addNotification(
      submission.userId,
      'Flag Appeal Submitted',
      'Your explanation was attached to the flagged submission for reviewer inspection.',
      `tracker:${submission.id}`
    );

    res.json({ submission });
  }
);

// 7. Reviewer Queue & Peer Review Scoring
app.get(
  '/api/reviews/queue',
  requireAuth,
  requireRole(['reviewer']),
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const allSubs = Object.values(db.submissions)
      .filter((s) =>
        ['In review', 'Third review', 'Flagged', 'Verified'].includes(s.status) || s.isFlagged
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map(({ userEmail: _omitEmail, ...rest }) => rest);

    const reviewsBySub: Record<string, PeerReviewItem[]> = {};
    for (const rev of Object.values(db.reviews)) {
      if (!reviewsBySub[rev.submissionId]) reviewsBySub[rev.submissionId] = [];
      reviewsBySub[rev.submissionId].push(rev);
    }

    res.json({
      submissions: allSubs,
      reviewsBySubmission: reviewsBySub,
      currentReviewerId: req.authUser!.uid,
    });
  }
);

app.post(
  '/api/reviews',
  requireAuth,
  requireRole(['reviewer']),
  async (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body ?? {}) as {
      submissionId?: string;
      correctness?: number;
      structure?: number;
      documentation?: number;
      edgeCases?: number;
      innovation?: number;
      comment?: string;
    };

    const db = getDb();
    const submission = body.submissionId ? db.submissions[body.submissionId] : undefined;
    if (!submission) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }

    // Refuse self-review
    if (submission.userId === req.authUser!.uid) {
      res.status(403).json({ error: 'Reviewers cannot review their own submission.' });
      return;
    }

    // Ensure submission is ready for peer review
    if (!['In review', 'Third review', 'Flagged'].includes(submission.status)) {
      res.status(400).json({ error: 'Submission is not currently awaiting peer review.' });
      return;
    }

    // Refuse duplicate review by same reviewer or excess reviews
    const existingForSub = Object.values(db.reviews).filter(
      (r) => r.submissionId === submission.id
    );
    if (existingForSub.some((r) => r.reviewerId === req.authUser!.uid)) {
      res.status(409).json({ error: 'You have already reviewed this submission.' });
      return;
    }
    if (
      existingForSub.length >= 3 ||
      (existingForSub.length >= 2 && submission.status !== 'Third review')
    ) {
      res.status(409).json({ error: 'Required peer reviews have already been completed.' });
      return;
    }

    const validMark = (n: unknown) =>
      typeof n === 'number' && Number.isFinite(n) && n >= 1 && n <= 5;
    if (
      !validMark(body.correctness) ||
      !validMark(body.structure) ||
      !validMark(body.documentation) ||
      !validMark(body.edgeCases) ||
      !validMark(body.innovation)
    ) {
      res.status(400).json({ error: 'All five rubric ratings must be between 1 and 5.' });
      return;
    }

    const comment = String(body.comment ?? '').trim();
    if (comment.length < 5) {
      res.status(400).json({ error: 'Please include a short review comment.' });
      return;
    }

    const totalScore = Math.round(
      ((body.correctness! * 25 +
        body.structure! * 20 +
        body.documentation! * 20 +
        body.edgeCases! * 20 +
        body.innovation! * 15) /
        5) *
        10
    ) / 10;

    const reviewId = `rev_${submission.id}_${req.authUser!.uid}`;
    const review: PeerReviewItem = {
      id: reviewId,
      submissionId: submission.id,
      submissionOwnerId: submission.userId,
      reviewerId: req.authUser!.uid,
      reviewerName: req.authUser!.name,
      correctness: body.correctness!,
      structure: body.structure!,
      documentation: body.documentation!,
      edgeCases: body.edgeCases!,
      innovation: body.innovation!,
      totalScore,
      comment: comment.slice(0, 2000),
      createdAt: new Date().toISOString(),
    };

    db.reviews[reviewId] = review;
    const allReviews = [...existingForSub, review];
    submission.reviewCount = allReviews.length;

    const agg = computePeerReviewAggregate(allReviews);
    submission.peerReviewScore = agg.score;

    if (submission.isFlagged && submission.flagStatus !== 'cleared') {
      submission.status = 'Flagged';
    } else if (agg.needsThirdReview) {
      submission.status = 'Third review';
      addNotification(
        submission.userId,
        'Third Reviewer Requested',
        `Your two initial peer reviews for ${submission.challengeTitle} differed by 20+ points. A third independent review has been requested.`,
        `tracker:${submission.id}`
      );
    } else if (agg.score !== undefined) {
      const pri = computePriIfComplete(submission);
      submission.pri = pri;
      if (pri !== undefined) {
        submission.status = 'Verified';
        try {
          submission.feedbackReport = await generateFeedbackReport({
            submission,
            reviews: allReviews,
          });
        } catch {
          submission.feedbackReport = {
            summary: `Completed evaluation for ${submission.challengeTitle} with PRI ${pri}/100.`,
            strengths: ['Completed static CodePrint, repository quiz, speaking defense, and peer review.'],
            weakAreas: ['Review detailed rubric comments for targeted improvements.'],
            nextSteps: ['Publish your HireLens Passport when ready to share with recruiters.'],
            generatedAt: new Date().toISOString(),
          };
        }

        // Ensure passport exists (private by default!)
        if (!db.passports[submission.userId]) {
          db.passports[submission.userId] = {
            id: submission.userId,
            userId: submission.userId,
            isPublic: false,
            updatedAt: new Date().toISOString(),
          };
        }

        addNotification(
          submission.userId,
          'Evaluation Verified',
          `${submission.challengeTitle} is now Verified with PRI ${pri}/100. Your Feedback Report is ready.`,
          `tracker:${submission.id}`
        );
      }
    }

    submission.updatedAt = new Date().toISOString();
    saveDb();
    res.status(201).json({ review, submission });
  }
);

app.post(
  '/api/reviews/:submissionId/flag-decision',
  requireAuth,
  requireRole(['reviewer']),
  async (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const submission = db.submissions[req.params.submissionId];
    if (!submission) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }
    if (submission.userId === req.authUser!.uid) {
      res.status(403).json({ error: 'Reviewers cannot decide flags on their own submission.' });
      return;
    }

    const body = (req.body ?? {}) as { decision?: 'clear' | 'confirm' };
    if (body.decision !== 'clear' && body.decision !== 'confirm') {
      res.status(400).json({ error: 'Decision must be clear or confirm.' });
      return;
    }

    const reviews = Object.values(db.reviews).filter((r) => r.submissionId === submission.id);

    if (body.decision === 'clear') {
      submission.isFlagged = false;
      submission.flagStatus = 'cleared';
      const agg = computePeerReviewAggregate(reviews);
      submission.peerReviewScore = agg.score;
      const pri = computePriIfComplete(submission);
      submission.pri = pri;

      if (pri !== undefined) {
        submission.status = 'Verified';
        if (!submission.feedbackReport) {
          try {
            submission.feedbackReport = await generateFeedbackReport({ submission, reviews });
          } catch {
            submission.feedbackReport = {
              summary: `Flag cleared and evaluation verified for ${submission.challengeTitle} with PRI ${pri}/100.`,
              strengths: ['Flag appeal verified and cleared by human reviewer.'],
              weakAreas: [],
              nextSteps: ['Publish your HireLens Passport to share verified results.'],
              generatedAt: new Date().toISOString(),
            };
          }
        }
        if (!db.passports[submission.userId]) {
          db.passports[submission.userId] = {
            id: submission.userId,
            userId: submission.userId,
            isPublic: false,
            updatedAt: new Date().toISOString(),
          };
        }
      } else if (agg.needsThirdReview) {
        submission.status = 'Third review';
      } else {
        submission.status = 'In review';
      }

      addNotification(
        submission.userId,
        'Flag Cleared',
        `A reviewer cleared the flag on ${submission.challengeTitle}.`,
        `tracker:${submission.id}`
      );
    } else {
      submission.isFlagged = true;
      submission.flagStatus = 'confirmed';
      submission.status = 'Flagged';
      addNotification(
        submission.userId,
        'Flag Confirmed',
        `A reviewer confirmed the integrity flag on ${submission.challengeTitle}.`,
        `tracker:${submission.id}`
      );
    }

    submission.updatedAt = new Date().toISOString();
    saveDb();
    res.json({ submission });
  }
);

// 8. Recruiter Tools: Ranked Submissions, Side-by-Side Comparison, Interview Invites
app.get(
  '/api/recruiter/submissions',
  requireAuth,
  requireRole(['recruiter']),
  (_req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const list = Object.values(db.submissions)
      .sort((a, b) => (b.pri ?? -1) - (a.pri ?? -1));
    const invitations = Object.values(db.invitations).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    );
    res.json({ submissions: list, invitations });
  }
);

app.post(
  '/api/recruiter/compare',
  requireAuth,
  requireRole(['recruiter']),
  async (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body ?? {}) as { submissionIdA?: string; submissionIdB?: string };
    const db = getDb();
    const subA = body.submissionIdA ? db.submissions[body.submissionIdA] : undefined;
    const subB = body.submissionIdB ? db.submissions[body.submissionIdB] : undefined;
    if (!subA || !subB) {
      res.status(404).json({ error: 'Select two valid submissions to compare.' });
      return;
    }

    try {
      const advice = await generateCandidateComparisonAdvice({
        candidateA: subA,
        candidateB: subB,
      });
      res.json({ candidateA: subA, candidateB: subB, advice });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to generate AI comparison advice.';
      res.status(502).json({ error: msg });
    }
  }
);

app.post(
  '/api/recruiter/invite',
  requireAuth,
  requireRole(['recruiter']),
  (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body ?? {}) as {
      submissionId?: string;
      date?: string;
      time?: string;
      meetingLink?: string;
      message?: string;
    };
    const db = getDb();
    const sub = body.submissionId ? db.submissions[body.submissionId] : undefined;
    if (!sub) {
      res.status(404).json({ error: 'Submission not found.' });
      return;
    }

    const date = String(body.date ?? '').trim();
    const time = String(body.time ?? '').trim();
    const meetingLink = String(body.meetingLink ?? '').trim();
    const message = String(body.message ?? '').trim();

    let validHttps = false;
    try {
      const parsed = new URL(meetingLink);
      validHttps = parsed.protocol === 'https:' && parsed.hostname.length > 0;
    } catch {
      validHttps = false;
    }

    if (!date || !time || !validHttps) {
      res.status(400).json({
        error: 'Provide interview date, time, and a valid https:// meeting link.',
      });
      return;
    }

    const id = `inv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const invitation: InvitationItem = {
      id,
      candidateId: sub.userId,
      candidateName: sub.userName,
      recruiterId: req.authUser!.uid,
      recruiterName: req.authUser!.name,
      submissionId: sub.id,
      challengeTitle: sub.challengeTitle,
      date,
      time,
      meetingLink,
      message: message || `Interview invitation for ${sub.challengeTitle}.`,
      createdAt: new Date().toISOString(),
    };

    db.invitations[id] = invitation;
    saveDb();

    addNotification(
      sub.userId,
      'Interview Invitation Received',
      `${req.authUser!.name} invited you to an interview for ${sub.challengeTitle} on ${date} at ${time}.`,
      'dashboard'
    );

    res.status(201).json({ invitation });
  }
);

// 9. HireLens Passport (Public/Private controls; never exposes recordings, transcripts, or quiz answers)
app.get('/api/passports/:id', async (req: Request, res: Response) => {
  const passportId = req.params.id;
  const db = getDb();
  const passport = db.passports[passportId];
  const caller = await verifyBearerUser(req).catch(() => null);

  if (!passport) {
    res.status(404).json({ error: 'Passport not found.' });
    return;
  }

  const isOwner = caller?.uid === passport.userId;
  if (!passport.isPublic && !isOwner) {
    res.status(403).json({ error: 'This HireLens Passport is private.', private: true });
    return;
  }

  const verifiedSubs = Object.values(db.submissions)
    .filter(
      (s) => s.userId === passport.userId && s.status === 'Verified' && typeof s.pri === 'number'
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const owner = db.users[passport.userId];
  const avg = (vals: number[]) =>
    vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;

  const latest = verifiedSubs[0];
  const view: PassportPublicView = {
    id: passport.id,
    userId: passport.userId,
    candidateName: owner?.displayName ?? latest?.userName ?? 'Verified Developer',
    isPublic: passport.isPublic,
    pri: avg(verifiedSubs.map((s) => s.pri!)),
    verifiedCount: verifiedSubs.length,
    scores: {
      peerReview: avg(verifiedSubs.map((s) => s.peerReviewScore!).filter((x) => typeof x === 'number')),
      quiz: avg(verifiedSubs.map((s) => s.quizScore!).filter((x) => typeof x === 'number')),
      codePrint: avg(
        verifiedSubs
          .map((s) => s.codePrint?.averageScore)
          .filter((x): x is number => typeof x === 'number')
      ),
      speaking: avg(verifiedSubs.map((s) => s.speakingScore!).filter((x) => typeof x === 'number')),
    },
    latestCodePrint: latest?.codePrint
      ? {
          axes: latest.codePrint.axes,
          languages: latest.codePrint.languages,
        }
      : undefined,
    verifiedChallenges: verifiedSubs.map((s) => ({
      submissionId: s.id,
      challengeTitle: s.challengeTitle,
      roleTitle: db.challenges[s.challengeId]?.roleTitle ?? 'Developer',
      repoUrl: s.repoUrl,
      resolvedSha: s.resolvedSha,
      pri: s.pri!,
      verifiedAt: s.updatedAt,
    })),
    updatedAt: passport.updatedAt,
  };

  res.json({ passport: view, isOwner });
});

app.post('/api/passports/privacy', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const body = (req.body ?? {}) as { action?: 'publish' | 'hide' | 'remove' };
  const uid = req.authUser!.uid;
  const db = getDb();

  if (body.action !== 'publish' && body.action !== 'hide' && body.action !== 'remove') {
    res.status(400).json({ error: 'Privacy action must be publish, hide, or remove.' });
    return;
  }

  if (body.action === 'remove') {
    delete db.passports[uid];
    saveDb();
    res.json({ passport: null });
    return;
  }

  if (body.action === 'publish') {
    const hasVerified = Object.values(db.submissions).some(
      (s) => s.userId === uid && s.status === 'Verified' && typeof s.pri === 'number'
    );
    if (!hasVerified) {
      res.status(400).json({
        error: 'At least one Verified evaluation is required before publishing your Passport.',
      });
      return;
    }
  }

  const isPublic = body.action === 'publish';
  const record = {
    id: uid,
    userId: uid,
    isPublic,
    updatedAt: new Date().toISOString(),
  };
  db.passports[uid] = record;
  saveDb();
  res.json({ passport: record });
});

// 10. Notifications
app.get('/api/notifications', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const list = Object.values(db.notifications)
    .filter((n) => n.userId === req.authUser!.uid)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 30);
  res.json({ notifications: list });
});

app.post(
  '/api/notifications/:id/read',
  requireAuth,
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const notif = db.notifications[req.params.id];
    if (!notif || notif.userId !== req.authUser!.uid) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }
    notif.read = true;
    saveDb();
    res.json({ notification: notif });
  }
);

app.all('/api/*', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API route not found.' });
});

async function startServer() {
  const PORT = 3000;

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`HireLens server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
