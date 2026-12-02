import { DEMO_VALID_UTR, PASS_AMOUNT_INR } from '../config';
import type { PassStatus } from '../components/AtmPassCard';

export type DemoRole = 'student' | 'admin';

export interface DemoAuthUser {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  photoURL: string | null;
  isDemo: true;
  role: DemoRole;
}

export interface DemoPassRecord {
  passId: string;
  sequenceNumber: number;
  ownerId: string;
  name: string;
  roll: string;
  cls: string;
  email: string;
  utr: string;
  amount: number;
  artIndex: number;
  emblemId: string;
  graffitiId: string;
  status: PassStatus;
  emailSent: boolean;
  checkedIn: boolean;
  createdAtMs: number;
}

export interface DemoManualReviewRecord {
  id: string;
  ownerId: string;
  passId: string;
  name: string;
  roll: string;
  classSection: string;
  deliveryEmail: string;
  utr: string;
  note: string;
  resolved: boolean;
  createdAtMs: number;
}

export interface DemoReceivedPaymentRecord {
  utr: string;
  amount: number;
  claimed: boolean;
  receivedAtMs: number;
}

interface DemoDatabaseState {
  counter: number;
  passes: DemoPassRecord[];
  reviews: DemoManualReviewRecord[];
  payments: DemoReceivedPaymentRecord[];
  usedUtrs: Record<string, { passId: string; ownerId: string; usedAtMs: number }>;
}

const STORAGE_KEY_DEMO_ROLE = 'aps_farewell_demo_role_v1';
const STORAGE_KEY_DEMO_DB = 'aps_farewell_demo_db_v1';

export const DEMO_USERS: Record<DemoRole, DemoAuthUser> = {
  student: {
    uid: 'demo-student-001',
    email: 'student.demo@aps.edu',
    displayName: 'Aarav Sharma',
    emailVerified: true,
    photoURL: null,
    isDemo: true,
    role: 'student',
  },
  admin: {
    uid: 'demo-admin-001',
    email: 'aligarhpublicschoolsupport@gmail.com',
    displayName: 'APS Organizer (Demo Admin)',
    emailVerified: true,
    photoURL: null,
    isDemo: true,
    role: 'admin',
  },
};

function createInitialDb(): DemoDatabaseState {
  return {
    counter: 0,
    passes: [],
    reviews: [],
    payments: [
      {
        utr: DEMO_VALID_UTR,
        amount: PASS_AMOUNT_INR,
        claimed: false,
        receivedAtMs: Date.now(),
      },
    ],
    usedUtrs: {},
  };
}

function readDb(): DemoDatabaseState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_DEMO_DB);
    if (!raw) {
      const initial = createInitialDb();
      localStorage.setItem(STORAGE_KEY_DEMO_DB, JSON.stringify(initial));
      return initial;
    }
    const parsed = JSON.parse(raw) as Partial<DemoDatabaseState>;
    const payments = Array.isArray(parsed.payments) ? parsed.payments : [];
    // Ensure DEMO_VALID_UTR exists if DB was empty or never seeded
    if (!payments.some((p) => p.utr === DEMO_VALID_UTR) && !parsed.usedUtrs?.[DEMO_VALID_UTR]) {
      payments.unshift({
        utr: DEMO_VALID_UTR,
        amount: PASS_AMOUNT_INR,
        claimed: false,
        receivedAtMs: Date.now(),
      });
    }
    return {
      counter: typeof parsed.counter === 'number' ? parsed.counter : 0,
      passes: Array.isArray(parsed.passes) ? parsed.passes : [],
      reviews: Array.isArray(parsed.reviews) ? parsed.reviews : [],
      payments,
      usedUtrs: parsed.usedUtrs && typeof parsed.usedUtrs === 'object' ? parsed.usedUtrs : {},
    };
  } catch {
    return createInitialDb();
  }
}

const listeners = new Set<() => void>();

function writeDb(next: DemoDatabaseState): void {
  try {
    localStorage.setItem(STORAGE_KEY_DEMO_DB, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  listeners.forEach((cb) => cb());
}

export function subscribeDemoStore(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function getSavedDemoRole(): DemoRole | null {
  try {
    const val = localStorage.getItem(STORAGE_KEY_DEMO_ROLE);
    if (val === 'student' || val === 'admin') return val;
    return null;
  } catch {
    return null;
  }
}

export function saveDemoRole(role: DemoRole | null): void {
  try {
    if (role) {
      localStorage.setItem(STORAGE_KEY_DEMO_ROLE, role);
    } else {
      localStorage.removeItem(STORAGE_KEY_DEMO_ROLE);
    }
  } catch {
    // ignore
  }
}

export function getDemoPasses(ownerId?: string): DemoPassRecord[] {
  const db = readDb();
  const list = ownerId
    ? db.passes.filter((p) => p.ownerId === ownerId)
    : [...db.passes];
  return list.sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export function getDemoReviews(): DemoManualReviewRecord[] {
  const db = readDb();
  return [...db.reviews].sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export function getDemoPayments(): DemoReceivedPaymentRecord[] {
  const db = readDb();
  return [...db.payments].sort((a, b) => b.receivedAtMs - a.receivedAtMs);
}

export function submitDemoPassTransaction(input: {
  ownerId: string;
  name: string;
  roll: string;
  cls: string;
  email: string;
  utr: string;
  amount: number;
  artIndex: number;
  emblemId: string;
  graffitiId: string;
  formatPassId: (seq: number) => string;
}): { passId: string; status: PassStatus } {
  const db = readDb();
  const utr = input.utr;

  if (db.usedUtrs[utr]) {
    throw new Error('UTR_ALREADY_USED');
  }

  const payment = db.payments.find((p) => p.utr === utr);
  if (payment && payment.claimed) {
    throw new Error('UTR_ALREADY_USED');
  }

  const isMatched = Boolean(
    payment && Number(payment.amount) === input.amount && !payment.claimed
  );

  const nextNumber = db.counter + 1;
  const passId = input.formatPassId(nextNumber);
  const nextStatus: PassStatus = isMatched ? 'VERIFIED' : 'PENDING';

  db.counter = nextNumber;
  db.passes.unshift({
    passId,
    sequenceNumber: nextNumber,
    ownerId: input.ownerId,
    name: input.name,
    roll: input.roll,
    cls: input.cls,
    email: input.email,
    utr,
    amount: input.amount,
    artIndex: input.artIndex,
    emblemId: input.emblemId,
    graffitiId: input.graffitiId,
    status: nextStatus,
    emailSent: false,
    checkedIn: false,
    createdAtMs: Date.now(),
  });

  if (isMatched && payment) {
    payment.claimed = true;
    db.usedUtrs[utr] = {
      passId,
      ownerId: input.ownerId,
      usedAtMs: Date.now(),
    };
  }

  writeDb(db);
  return { passId, status: nextStatus };
}

export function checkDemoPendingMatch(
  passId: string,
  utr: string,
  ownerId: string,
  expectedAmount: number
): 'NOT_FOUND' | 'VERIFIED' | 'USED' | 'STILL_PENDING' {
  const db = readDb();
  const pass = db.passes.find((p) => p.passId === passId);
  if (!pass) return 'NOT_FOUND';
  if (pass.status === 'VERIFIED') return 'VERIFIED';

  const used = db.usedUtrs[utr];
  if (used) {
    return used.passId === passId ? 'VERIFIED' : 'USED';
  }

  const payment = db.payments.find((p) => p.utr === utr);
  if (payment && Number(payment.amount) === expectedAmount && !payment.claimed) {
    payment.claimed = true;
    db.usedUtrs[utr] = { passId, ownerId, usedAtMs: Date.now() };
    pass.status = 'VERIFIED';
    writeDb(db);
    return 'VERIFIED';
  }

  return 'STILL_PENDING';
}

export function flagDemoManualReview(input: {
  reviewId: string;
  ownerId: string;
  passId: string;
  name: string;
  roll: string;
  classSection: string;
  deliveryEmail: string;
  utr: string;
  note: string;
}): void {
  const db = readDb();
  db.reviews.unshift({
    id: input.reviewId,
    ownerId: input.ownerId,
    passId: input.passId,
    name: input.name,
    roll: input.roll,
    classSection: input.classSection,
    deliveryEmail: input.deliveryEmail,
    utr: input.utr,
    note: input.note,
    resolved: false,
    createdAtMs: Date.now(),
  });

  if (input.passId) {
    const pass = db.passes.find((p) => p.passId === input.passId);
    if (pass && pass.status === 'PENDING') {
      pass.status = 'MANUAL_REVIEW';
    }
  }

  writeDb(db);
}

export function adminDemoToggleCheckIn(passId: string): boolean {
  const db = readDb();
  const pass = db.passes.find((p) => p.passId === passId);
  if (!pass) return false;
  pass.checkedIn = !pass.checkedIn;
  writeDb(db);
  return pass.checkedIn;
}

export function adminDemoApprovePass(passId: string): void {
  const db = readDb();
  const pass = db.passes.find((p) => p.passId === passId);
  if (!pass) return;

  if (!db.usedUtrs[pass.utr]) {
    db.usedUtrs[pass.utr] = {
      passId: pass.passId,
      ownerId: pass.ownerId,
      usedAtMs: Date.now(),
    };
  }
  const payment = db.payments.find((p) => p.utr === pass.utr);
  if (payment && !payment.claimed) {
    payment.claimed = true;
  }
  pass.status = 'VERIFIED';
  writeDb(db);
}

export function adminDemoToggleReviewResolved(reviewId: string): boolean {
  const db = readDb();
  const rev = db.reviews.find((r) => r.id === reviewId);
  if (!rev) return false;
  rev.resolved = !rev.resolved;
  writeDb(db);
  return rev.resolved;
}

export function adminDemoLogPayment(utr: string, amount: number): boolean {
  const db = readDb();
  if (db.payments.some((p) => p.utr === utr)) {
    return false;
  }
  db.payments.unshift({
    utr,
    amount,
    claimed: false,
    receivedAtMs: Date.now(),
  });
  writeDb(db);
  return true;
}

export function adminDemoMarkEmailSent(passId: string): void {
  const db = readDb();
  const pass = db.passes.find((p) => p.passId === passId);
  if (pass) {
    pass.emailSent = true;
    writeDb(db);
  }
}
