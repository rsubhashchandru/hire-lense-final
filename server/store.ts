import fs from 'fs';
import path from 'path';
import type {
  ChallengeItem,
  HireLensUser,
  InvitationItem,
  NotificationItem,
  PeerReviewItem,
  QuizQuestionPrivate,
  SubmissionItem,
} from '../src/types.ts';

export interface PassportRecord {
  id: string;
  userId: string;
  isPublic: boolean;
  updatedAt: string;
}

export interface HireLensDatabase {
  users: Record<string, HireLensUser>;
  challenges: Record<string, ChallengeItem>;
  submissions: Record<string, SubmissionItem>;
  quizKeys: Record<string, QuizQuestionPrivate[]>;
  reviews: Record<string, PeerReviewItem>;
  invitations: Record<string, InvitationItem>;
  notifications: Record<string, NotificationItem>;
  passports: Record<string, PassportRecord>;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'hirelens-store.json');

function createEmptyDb(): HireLensDatabase {
  return {
    users: {},
    challenges: {},
    submissions: {},
    quizKeys: {},
    reviews: {},
    invitations: {},
    notifications: {},
    passports: {},
  };
}

function loadDb(): HireLensDatabase {
  try {
    if (!fs.existsSync(DB_FILE)) {
      return createEmptyDb();
    }
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<HireLensDatabase>;
    return {
      users: parsed.users ?? {},
      challenges: parsed.challenges ?? {},
      submissions: parsed.submissions ?? {},
      quizKeys: parsed.quizKeys ?? {},
      reviews: parsed.reviews ?? {},
      invitations: parsed.invitations ?? {},
      notifications: parsed.notifications ?? {},
      passports: parsed.passports ?? {},
    };
  } catch {
    return createEmptyDb();
  }
}

let dbCache: HireLensDatabase = loadDb();

export function getDb(): HireLensDatabase {
  return dbCache;
}

export function saveDb(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(dbCache, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
}

export function addNotification(
  userId: string,
  title: string,
  body: string,
  linkView?: string
): NotificationItem {
  const id = `notif_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const item: NotificationItem = {
    id,
    userId,
    title,
    body,
    read: false,
    linkView,
    createdAt: new Date().toISOString(),
  };
  dbCache.notifications[id] = item;
  saveDb();
  return item;
}
