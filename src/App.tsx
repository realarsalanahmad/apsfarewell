import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, Variants } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileText,
  Home,
  KeyRound,
  LogIn,
  LogOut,
  MessageCircle,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  Ticket,
  Users,
  X,
} from 'lucide-react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  AtmPassCard,
  PassStatus,
  SCHOOL_LOGO_URL,
  StudentPassData,
} from './components/AtmPassCard';
import { AdminPanelModal } from './components/AdminPanelModal';
import { AmbientBackdrop } from './components/AmbientBackdrop';
import { QRCodeView } from './components/QRCodeView';
import { exportAtmCardPng } from './utils/exportCardPng';
import { exportEntryPassPdf } from './utils/exportPassPdf';
import { CARD_EMBLEMS } from './utils/cardEmblems';
import { pickRandomGraffitiId } from './utils/cardGraffiti';
import { buildPassVerifyUrl, generateVerifyToken } from './utils/passVerify';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isAdminEmail,
  OperationType,
} from './firebase';
import { DEMO_AUTH_MODE, DEMO_VALID_UTR, EVENT_CONFIG } from './config';
import {
  DEMO_USERS,
  DemoAuthUser,
  DemoRole,
  getDemoPasses,
  getSavedDemoRole,
  saveDemoRole,
  submitDemoPassTransaction,
  subscribeDemoStore,
} from './utils/demoStore';

const STORAGE_KEY_THEME = 'aps_farewell_theme_v1';

interface LivePassRecord extends StudentPassData {
  ownerId: string;
  verifyToken?: string;
  status: PassStatus;
  emailSent: boolean;
  checkedIn: boolean;
  createdAtMs: number;
}

interface PassProofRecord {
  verifyToken: string;
  passId: string;
  name: string;
  classSection: string;
  roll: string;
  amount: number;
  status: string;
  checkedIn: boolean;
}

interface PublicAttendee {
  name: string;
  classSection: string;
}

function getInitials(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'S';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatSequentialPassId(seq: number): string {
  const padded = seq < 10 ? `0${seq}` : String(seq);
  return `${EVENT_CONFIG.prefix}-${padded}`;
}

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (
    val &&
    typeof val === 'object' &&
    'seconds' in val &&
    typeof (val as { seconds: unknown }).seconds === 'number'
  ) {
    return (val as { seconds: number }).seconds * 1000;
  }
  return 0;
}

function normalizeStatus(raw: unknown): PassStatus {
  if (raw === 'VERIFIED' || raw === 'issued') return 'VERIFIED';
  if (raw === 'MANUAL_REVIEW' || raw === 'flagged') return 'MANUAL_REVIEW';
  return 'PENDING';
}

function formatCountdown(secs: number): string {
  const m = Math.floor(Math.max(0, secs) / 60);
  const s = Math.max(0, secs) % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];
const EASE_IN_FAST: [number, number, number, number] = [0.4, 0, 1, 1];

const stageVariants: Variants = {
  initial: { opacity: 0, y: 14, scale: 0.99 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: 0.28,
      ease: EASE_OUT_EXPO,
      staggerChildren: 0.04,
    },
  },
  exit: {
    opacity: 0,
    y: -8,
    scale: 0.99,
    transition: { duration: 0.16, ease: EASE_IN_FAST },
  },
};

const childFadeVariants: Variants = {
  initial: { opacity: 0, y: 8 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.24, ease: EASE_OUT_EXPO },
  },
};

export default function App() {
  // Theme state (Dark mode default)
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_THEME);
      return saved ? saved === 'dark' : true;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.style.colorScheme = darkMode ? 'dark' : 'light';
    try {
      localStorage.setItem(STORAGE_KEY_THEME, darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  // Firebase Auth state (Google Sign-In or Demo Mode for local testing)
  const [user, setUser] = useState<User | DemoAuthUser | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [signingIn, setSigningIn] = useState<boolean>(false);

  const isAdmin = useMemo(
    () => Boolean(user?.emailVerified && isAdminEmail(user?.email)),
    [user]
  );

  // Step state:
  // 0   = Front Page
  // 1   = Student Details
  // 2   = Payment (GPay QR + WhatsApp Screenshot + 10-Min Access Code)
  // 2.5 = Submitting Atomic Verification Transaction
  // 3   = Verified Final Pass (ATM Card revealed ONLY here!)
  const [step, setStep] = useState<number>(0);

  // Student form & active pass state
  const [name, setName] = useState<string>('');
  const [roll, setRoll] = useState<string>('');
  const [cls, setCls] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [utr, setUtr] = useState<string>('');
  const [passId, setPassId] = useState<string>('');
  const [verifyToken, setVerifyToken] = useState<string>('');
  const [artIndex, setArtIndex] = useState<number>(0);
  const [emblemId, setEmblemId] = useState<string>('');
  const [graffitiId, setGraffitiId] = useState<string>('');
  const [passStatus, setPassStatus] = useState<PassStatus>('VERIFIED');
  const [passCheckedIn, setPassCheckedIn] = useState<boolean>(false);
  const [passEmailSent, setPassEmailSent] = useState<boolean>(false);
  const [copiedUpi, setCopiedUpi] = useState<boolean>(false);
  const [copiedWa, setCopiedWa] = useState<boolean>(false);

  // Scanned QR Proof screen (?verify=<token>)
  const [verifyParam, setVerifyParam] = useState<string>(() => {
    try {
      return (
        new URLSearchParams(window.location.search).get('verify') || ''
      )
        .trim()
        .toUpperCase();
    } catch {
      return '';
    }
  });
  const [proofRecord, setProofRecord] = useState<PassProofRecord | null>(null);
  const [proofLoading, setProofLoading] = useState<boolean>(false);
  const [proofError, setProofError] = useState<string>('');

  // Form error states
  const [formError, setFormError] = useState<string>('');
  const [payError, setPayError] = useState<string>('');

  // Step 3 View mode: false = ATM Card view, true = Document Preview
  const [showingEmail, setShowingEmail] = useState<boolean>(false);

  // Real-time passes owned by signed-in user from Firestore
  const [myPasses, setMyPasses] = useState<LivePassRecord[]>([]);
  const [passesLoaded, setPassesLoaded] = useState<boolean>(false);

  // Public list of verified attendees (Name + Class only, zero PII)
  const [publicAttendees, setPublicAttendees] = useState<PublicAttendee[]>([]);
  const [totalJoined, setTotalJoined] = useState<number>(0);
  const [attendeesReady, setAttendeesReady] = useState<boolean>(false);
  const [showAllAttendees, setShowAllAttendees] = useState<boolean>(false);

  // Modals
  const [lookupOpen, setLookupOpen] = useState<boolean>(false);
  const [lookupQuery, setLookupQuery] = useState<string>('');
  const [lookupMsg, setLookupMsg] = useState<string>('');

  const [adminOpen, setAdminOpen] = useState<boolean>(false);

  // Toast
  const [toastMsg, setToastMsg] = useState<string>('');
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg('');
    }, 2800);
  }, []);

  useEffect(() => {
    const logoPreload = new Image();
    logoPreload.src = SCHOOL_LOGO_URL;
  }, []);

  // Load public verified attendees list (Name + Class only) for main screen
  useEffect(() => {
    let cancelled = false;

    const loadAttendees = async () => {
      if (DEMO_AUTH_MODE) {
        const verified = getDemoPasses()
          .filter((p) => p.status === 'VERIFIED')
          .map((p) => ({
            name: p.name,
            classSection: p.cls,
          }));
        if (!cancelled) {
          setPublicAttendees(verified);
          setTotalJoined(verified.length);
          setAttendeesReady(true);
        }
        return;
      }

      try {
        const res = await fetch('/api/stats', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok?: boolean;
          totalJoined?: number;
          attendees?: PublicAttendee[];
        };
        if (!cancelled && data?.ok && Array.isArray(data.attendees)) {
          setPublicAttendees(data.attendees);
          setTotalJoined(
            typeof data.totalJoined === 'number'
              ? data.totalJoined
              : data.attendees.length
          );
          setAttendeesReady(true);
        }
      } catch {
        // Silent fallback if /api/stats is unavailable locally
      }
    };

    if (step === 0 || !attendeesReady) {
      void loadAttendees();
    }

    return () => {
      cancelled = true;
    };
  }, [step, attendeesReady, myPasses.length]);

  // Subscribe to Firebase Auth state (or restore Demo Mode session)
  useEffect(() => {
    if (DEMO_AUTH_MODE) {
      const savedRole = getSavedDemoRole();
      if (savedRole) {
        const demoUser = DEMO_USERS[savedRole];
        setUser(demoUser);
        setEmail((prev) => prev || demoUser.email);
        setName((prev) => prev || demoUser.displayName);
      } else {
        setUser(null);
      }
      setAuthReady(true);
      return;
    }

    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        setEmail((prev) => prev || firebaseUser.email || '');
        setName((prev) => prev || firebaseUser.displayName || '');
      } else {
        setMyPasses([]);
        setPassesLoaded(false);
        setAdminOpen(false);
      }
    });
    return () => unsub();
  }, []);

  // Subscribe to real-time passes for authenticated user (Firestore or local Demo Store)
  useEffect(() => {
    if (!authReady || !user) {
      setMyPasses([]);
      setPassesLoaded(false);
      return;
    }

    if (DEMO_AUTH_MODE) {
      const syncFromDemo = () => {
        const list: LivePassRecord[] = getDemoPasses(user.uid).map((p) => ({
          ...p,
          isVerified: p.status === 'VERIFIED',
        }));
        setMyPasses(list);
        setPassesLoaded(true);
      };
      syncFromDemo();
      return subscribeDemoStore(syncFromDemo);
    }

    const q = query(
      collection(db, 'passes'),
      where('ownerId', '==', user.uid)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: LivePassRecord[] = snap.docs.map((d) => {
          const data = d.data();
          const normalized = normalizeStatus(data.status);
          return {
            passId: String(data.passId || d.id),
            ownerId: String(data.ownerId || user.uid),
            verifyToken: data.verifyToken ? String(data.verifyToken) : undefined,
            name: String(data.name || ''),
            roll: String(data.roll || ''),
            cls: String(data.classSection || data.cls || ''),
            email: String(data.deliveryEmail || data.email || ''),
            utr: String(data.utr || ''),
            artIndex:
              typeof data.artIndex === 'number' ? data.artIndex : undefined,
            emblemId: data.emblemId ? String(data.emblemId) : undefined,
            graffitiId: data.graffitiId ? String(data.graffitiId) : undefined,
            status: normalized,
            emailSent: Boolean(data.emailSent),
            checkedIn: Boolean(data.checkedIn || data.status === 'checked_in'),
            isVerified: normalized === 'VERIFIED',
            createdAtMs: toMillis(data.createdAt),
          };
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setMyPasses(list);
        setPassesLoaded(true);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'passes');
      }
    );

    return () => unsub();
  }, [authReady, user]);

  // Load public verification proof when ?verify=<token> is opened from a scanned QR
  useEffect(() => {
    if (!verifyParam) {
      setProofRecord(null);
      setProofError('');
      return;
    }
    if (!/^[A-Z0-9]{12,32}$/.test(verifyParam)) {
      setProofError('Invalid verification QR token.');
      return;
    }

    let cancelled = false;
    setProofLoading(true);
    setProofError('');

    getDoc(doc(db, 'pass_proofs', verifyParam))
      .then((snap) => {
        if (cancelled) return;
        if (!snap.exists()) {
          setProofError('Pass proof not found or revoked.');
          setProofRecord(null);
          return;
        }
        const d = snap.data();
        setProofRecord({
          verifyToken: String(d.verifyToken || verifyParam),
          passId: String(d.passId || ''),
          name: String(d.name || ''),
          classSection: String(d.classSection || ''),
          roll: String(d.roll || ''),
          amount: Number(d.amount || EVENT_CONFIG.amount),
          status: String(d.status || 'VERIFIED'),
          checkedIn: Boolean(d.checkedIn),
        });
      })
      .catch(() => {
        if (!cancelled) {
          setProofError('Could not verify pass right now.');
        }
      })
      .finally(() => {
        if (!cancelled) setProofLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [verifyParam]);
  // Keep active pass synced in real time (e.g., Admin checks in at gate)
  useEffect(() => {
    if (!passId) return;
    const match = myPasses.find((p) => p.passId === passId);
    if (!match) return;

    if (match.status !== passStatus) {
      setPassStatus(match.status);
    }
    if (match.checkedIn !== passCheckedIn) {
      setPassCheckedIn(match.checkedIn);
    }
    if (match.emailSent !== passEmailSent) {
      setPassEmailSent(match.emailSent);
    }
    if (match.verifyToken && match.verifyToken !== verifyToken) {
      setVerifyToken(match.verifyToken);
    }
  }, [
    myPasses,
    passId,
    passStatus,
    passCheckedIn,
    passEmailSent,
    verifyToken,
  ]);

  const emailQrPayload = useMemo(
    () => buildPassVerifyUrl(passId, verifyToken),
    [passId, verifyToken]
  );

  // Keyboard Escape handler for modals
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLookupOpen(false);
        setAdminOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Auth Helpers
  const handleDemoSignIn = (role: DemoRole = 'student'): DemoAuthUser => {
    const demoUser = DEMO_USERS[role];
    saveDemoRole(role);
    setUser(demoUser);
    setEmail((prev) => prev || demoUser.email);
    setName((prev) => prev || demoUser.displayName);
    showToast(
      role === 'admin'
        ? 'Demo Mode: Signed in as Admin Organizer'
        : 'Demo Mode: Signed in as Student'
    );
    return demoUser;
  };

  const handleDemoRoleSwitch = () => {
    const currentRole: DemoRole = isAdmin ? 'admin' : 'student';
    const nextRole: DemoRole = currentRole === 'admin' ? 'student' : 'admin';
    const demoUser = DEMO_USERS[nextRole];
    saveDemoRole(nextRole);
    setUser(demoUser);
    if (nextRole === 'student') {
      setAdminOpen(false);
    }
    showToast(
      nextRole === 'admin'
        ? 'Switched to Demo Admin (Gate Console unlocked)'
        : 'Switched to Demo Student'
    );
  };

  const handleGoogleAuth = async (): Promise<User | DemoAuthUser | null> => {
    if (user) return user;
    if (DEMO_AUTH_MODE) {
      return handleDemoSignIn('student');
    }
    setSigningIn(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user.email) {
        setEmail((prev) => prev || cred.user.email || '');
      }
      if (cred.user.displayName) {
        setName((prev) => prev || cred.user.displayName || '');
      }
      showToast(`Signed in as ${cred.user.email || 'Student'}`);
      return cred.user;
    } catch (err: unknown) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user') {
        showToast('Sign-in cancelled');
      } else if (code === 'auth/popup-blocked') {
        showToast('Please allow the Google sign-in popup in your browser');
      } else if (code === 'auth/unauthorized-domain') {
        showToast(
          'Domain not authorized in Firebase Auth — open on localhost or add domain in Console'
        );
      } else {
        showToast(
          code
            ? `Google sign-in failed (${code})`
            : 'Google sign-in failed. Please try again.'
        );
      }
      return null;
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      if (DEMO_AUTH_MODE) {
        saveDemoRole(null);
        setUser(null);
      } else {
        await signOut(auth);
      }
      setStep(0);
      setName('');
      setRoll('');
      setCls('');
      setEmail('');
      setUtr('');
      setPassId('');
      setVerifyToken('');
      setArtIndex(0);
      setEmblemId('');
      setGraffitiId('');
      setPassStatus('VERIFIED');
      setPassCheckedIn(false);
      setPassEmailSent(false);
      setShowingEmail(false);
      setAdminOpen(false);
      showToast('Signed out');
    } catch {
      showToast('Could not sign out. Try again.');
    }
  };

  const openPassInView = (pass: StudentPassData) => {
    setName(pass.name);
    setRoll(pass.roll);
    setCls(pass.cls);
    setEmail(pass.email);
    setUtr(pass.utr);
    setPassId(pass.passId);
    setVerifyToken(pass.verifyToken || '');
    setArtIndex(pass.artIndex ?? 0);
    setEmblemId(pass.emblemId || '');
    setGraffitiId(pass.graffitiId || '');
    setPassStatus('VERIFIED');
    setPassCheckedIn(Boolean(pass.checkedIn));
    setPassEmailSent(Boolean(pass.emailSent));
    setShowingEmail(false);
    setVerifyParam('');
    setStep(3);
  };

  // Flow Handlers
  const handleStartForm = async () => {
    setFormError('');
    const activeUser = user || (await handleGoogleAuth());
    if (!activeUser) return;
    setStep(1);
  };

  const handleLogoHome = () => {
    setStep(0);
  };

  const handleDetailsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanRoll = roll.trim();
    const cleanCls = cls.trim();
    const cleanEmail = email.trim();

    if (
      cleanName.length < 2 ||
      cleanName.length > 80 ||
      cleanRoll.length < 1 ||
      cleanRoll.length > 20 ||
      cleanCls.length < 1 ||
      cleanCls.length > 20 ||
      cleanEmail.length < 5 ||
      cleanEmail.length > 120 ||
      !cleanEmail.includes('@') ||
      !cleanEmail.includes('.')
    ) {
      setFormError(
        'Please enter your Full Name, Roll Number, Class & Section, and a valid Email.'
      );
      return;
    }

    setFormError('');
    setStep(2);
  };

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const activeUser = user || (await handleGoogleAuth());
    if (!activeUser) {
      setPayError('Please sign in with Google to verify and issue your pass.');
      return;
    }

    const normalizedUtr = utr.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!/^[A-Z0-9]{8,24}$/.test(normalizedUtr)) {
      setPayError(
        'Enter the 8–24 character verification code received on WhatsApp.'
      );
      return;
    }

    setPayError('');
    setStep(2.5);

    const pickedArtIdx = Math.floor(Math.random() * CARD_EMBLEMS.length);
    const assignedEmblem = CARD_EMBLEMS[pickedArtIdx].id;
    const assignedGraffiti = pickRandomGraffitiId();

    const cleanName = name.trim();
    const cleanRoll = roll.trim();
    const cleanCls = cls.trim();
    const cleanEmail = email.trim();
    const newVerifyToken = generateVerifyToken();

    try {
      // Atomic 10-Min Single-Use Code Verification Transaction:
      // 1. Check access_codes/{code}: must exist, used == false, expiresAt > now, amount == 1800
      // 2. Increment /counters/passSequence -> APSfarewell-01, APSfarewell-02, ...
      // 3. Atomically lock code used=true, create VERIFIED pass + zero-PII QR proof doc
      const outcome = DEMO_AUTH_MODE
        ? {
            ...submitDemoPassTransaction({
              ownerId: activeUser.uid,
              name: cleanName,
              roll: cleanRoll,
              cls: cleanCls,
              email: cleanEmail,
              utr: normalizedUtr,
              amount: EVENT_CONFIG.amount,
              artIndex: pickedArtIdx,
              emblemId: assignedEmblem,
              graffitiId: assignedGraffiti,
              formatPassId: formatSequentialPassId,
            }),
            verifyToken: newVerifyToken,
          }
        : await runTransaction(db, async (tx) => {
            const accessCodeRef = doc(db, 'access_codes', normalizedUtr);
            const counterRef = doc(db, 'counters', 'passSequence');

            const [codeSnap, counterSnap] = await Promise.all([
              tx.get(accessCodeRef),
              tx.get(counterRef),
            ]);

            if (!codeSnap.exists()) {
              throw new Error('CODE_INVALID');
            }

            const codeData = codeSnap.data();
            if (codeData.used === true) {
              throw new Error('CODE_ALREADY_USED');
            }
            const expiresMs = toMillis(codeData.expiresAt);
            if (expiresMs > 0 && expiresMs <= Date.now()) {
              throw new Error('CODE_EXPIRED');
            }
            if (Number(codeData.amount) !== EVENT_CONFIG.amount) {
              throw new Error('CODE_INVALID');
            }

            const prevNumber = counterSnap.exists()
              ? Number(counterSnap.data().lastNumber || 0)
              : 0;
            const nextNumber = prevNumber + 1;
            const sequentialId = formatSequentialPassId(nextNumber);
            const passRef = doc(db, 'passes', sequentialId);
            const proofRef = doc(db, 'pass_proofs', newVerifyToken);

            tx.set(counterRef, {
              lastNumber: nextNumber,
              lastPassId: sequentialId,
              updatedAt: serverTimestamp(),
            });

            tx.update(accessCodeRef, {
              used: true,
              usedBy: activeUser.uid,
              usedByEmail: (activeUser.email || cleanEmail).slice(0, 120),
              usedByPassId: sequentialId,
              usedAt: serverTimestamp(),
            });

            tx.set(passRef, {
              passId: sequentialId,
              sequenceNumber: nextNumber,
              ownerId: activeUser.uid,
              name: cleanName,
              roll: cleanRoll,
              classSection: cleanCls,
              deliveryEmail: cleanEmail,
              utr: normalizedUtr,
              verifyToken: newVerifyToken,
              amount: EVENT_CONFIG.amount,
              artIndex: pickedArtIdx,
              emblemId: assignedEmblem,
              graffitiId: assignedGraffiti,
              status: 'VERIFIED',
              emailSent: false,
              checkedIn: false,
              checkedInAt: null,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });

            tx.set(proofRef, {
              verifyToken: newVerifyToken,
              passId: sequentialId,
              name: cleanName,
              classSection: cleanCls,
              roll: cleanRoll,
              amount: EVENT_CONFIG.amount,
              status: 'VERIFIED',
              checkedIn: false,
              issuedAt: serverTimestamp(),
            });

            return {
              passId: sequentialId,
              status: 'VERIFIED' as PassStatus,
              verifyToken: newVerifyToken,
            };
          });

      if (DEMO_AUTH_MODE && outcome.status === 'VERIFIED') {
        await new Promise((resolve) => window.setTimeout(resolve, 2000));
      }

      setUtr(normalizedUtr);
      setPassId(outcome.passId);
      setVerifyToken(outcome.verifyToken);
      setArtIndex(pickedArtIdx);
      setEmblemId(assignedEmblem);
      setGraffitiId(assignedGraffiti);
      setPassStatus('VERIFIED');
      setPassCheckedIn(false);
      setPassEmailSent(false);
      setShowingEmail(false);
      setStep(3);
      showToast(`Verified! Pass ${outcome.passId} saved to your account`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      setStep(2);
      if (msg === 'CODE_ALREADY_USED') {
        setPayError(
          'This verification code has already been used for another pass.'
        );
      } else if (msg === 'CODE_EXPIRED') {
        setPayError(
          `This ${EVENT_CONFIG.codeValidityMinutes}-minute code has expired. Send your screenshot on WhatsApp (${EVENT_CONFIG.whatsappDisplay}) for a fresh code.`
        );
      } else if (msg === 'CODE_INVALID') {
        setPayError(
          `Invalid code. Pay via QR and send your screenshot on WhatsApp (${EVENT_CONFIG.whatsappDisplay}) to get your ${EVENT_CONFIG.codeValidityMinutes}-min code.`
        );
      } else if (code === 'permission-denied') {
        setPayError(
          'Verification blocked by security rules. Ensure the code is valid, unused, within 10 minutes, and your Google email is verified.'
        );
      } else {
        setPayError(
          'Could not verify right now. Please check your internet connection and try again.'
        );
      }
    }
  };

  const copyTextWithFeedback = (
    text: string,
    toastLabel: string,
    setFlag: (val: boolean) => void
  ) => {
    const markCopied = () => {
      setFlag(true);
      showToast(toastLabel);
      window.setTimeout(() => setFlag(false), 1800);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(markCopied)
        .catch(() => fallbackCopy(text, markCopied));
    } else {
      fallbackCopy(text, markCopied);
    }
  };

  const handleCopyUpi = () => {
    copyTextWithFeedback(EVENT_CONFIG.upiId, 'UPI ID copied', setCopiedUpi);
  };

  const handleCopyWhatsapp = () => {
    copyTextWithFeedback(
      EVENT_CONFIG.whatsappDisplay,
      'WhatsApp number copied',
      setCopiedWa
    );
  };

  const fallbackCopy = (text: string, onDone: () => void) => {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      onDone();
    } catch {
      // ignore
    }
    document.body.removeChild(ta);
  };

  const handleDownloadCard = () => {
    exportAtmCardPng(
      {
        name: name.trim(),
        roll: roll.trim(),
        cls: cls.trim(),
        email: email.trim(),
        utr: utr.trim(),
        passId,
        verifyToken,
        artIndex,
        emblemId,
        graffitiId,
        status: passStatus,
        checkedIn: passCheckedIn,
      },
      EVENT_CONFIG.amount,
      (filename) => showToast(`Downloaded ${filename}`)
    );
  };

  const handleDownloadPdf = () => {
    exportEntryPassPdf(
      {
        name: name.trim(),
        roll: roll.trim(),
        cls: cls.trim(),
        email: email.trim(),
        utr: utr.trim(),
        passId,
        verifyToken,
        artIndex,
        emblemId,
        graffitiId,
        status: passStatus,
        checkedIn: passCheckedIn,
      },
      EVENT_CONFIG.amount,
      EVENT_CONFIG.supportEmail,
      (filename) => showToast(`Downloaded ${filename}`)
    );
  };

  const handleClearVerifyProof = () => {
    setVerifyParam('');
    setProofRecord(null);
    setProofError('');
    try {
      window.history.replaceState({}, '', window.location.pathname);
    } catch {
      // ignore
    }
    setStep(0);
  };

  const handleToggleProofCheckIn = async () => {
    if (!isAdmin || !proofRecord) return;
    const next = !proofRecord.checkedIn;
    try {
      await updateDoc(doc(db, 'passes', proofRecord.passId), {
        checkedIn: next,
        checkedInAt: next ? serverTimestamp() : null,
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'pass_proofs', proofRecord.verifyToken), {
        checkedIn: next,
      });
      setProofRecord({ ...proofRecord, checkedIn: next });
      showToast(
        next
          ? `${proofRecord.passId} marked Checked In`
          : `${proofRecord.passId} check-in cleared`
      );
    } catch {
      showToast('Could not update check-in status.');
    }
  };

  const handleBackHome = () => {
    setFormError('');
    setPayError('');
    setShowingEmail(false);
    setStep(0);
  };

  const handleLookupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = lookupQuery.trim().toLowerCase();
    if (!q) return;

    const match = myPasses.find(
      (p) =>
        p.email.toLowerCase() === q ||
        p.utr.toLowerCase() === q ||
        p.passId.toLowerCase() === q
    );

    if (match) {
      openPassInView(match);
      setLookupOpen(false);
      setLookupQuery('');
      setLookupMsg('');
      showToast(`Pass loaded: ${match.passId}`);
    } else {
      setLookupMsg(
        'No matching pass found on this Google account. Double-check the Pass ID or Code.'
      );
    }
  };

  const currentStepNum = Math.floor(step);
  const latestPass = myPasses[0] || null;

  return (
    <div className="relative min-h-dvh flex flex-col justify-between antialiased selection:bg-[var(--gold)]/20">
      {/* Crisp Architectural Background (Zero Glow Orbs, Zero Particles) */}
      <AmbientBackdrop darkMode={darkMode} />

      {/* ================================================================= */}
      {/* MINIMAL RESPONSIVE TOP NAVBAR                                     */}
      {/* ================================================================= */}
      <header
        className="w-full border-b sticky top-0 z-30 backdrop-blur-md"
        style={{
          borderColor: 'var(--border)',
          backgroundColor: darkMode
            ? 'rgba(8, 8, 10, 0.62)'
            : 'rgba(234, 228, 218, 0.78)',
          transition:
            'background-color 0.38s cubic-bezier(0.22, 1, 0.36, 1), border-color 0.38s cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3.5 sm:px-8">
          <button
            onClick={handleLogoHome}
            type="button"
            className="flex items-center gap-2.5 min-w-0 text-left group focus:outline-none"
          >
            <motion.img
              whileHover={{ rotate: -6, scale: 1.08 }}
              transition={{ type: 'spring', stiffness: 320, damping: 18 }}
              src={SCHOOL_LOGO_URL}
              alt="Aligarh Public School Farewell Logo"
              className="h-8 w-8 sm:h-9 sm:w-9 shrink-0 object-contain"
            />
            <span className="truncate text-sm sm:text-[15px] font-semibold tracking-tight whitespace-nowrap">
              Aligarh Public School Farewell
            </span>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {isAdmin && (
              <button
                onClick={() => setAdminOpen(true)}
                type="button"
                className="btn-secondary inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-2.5 sm:px-3 py-1.5 text-xs font-medium whitespace-nowrap"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--gold)]" />
                <span className="hidden sm:inline">Admin</span>
              </button>
            )}

            <button
              onClick={() => {
                setLookupMsg('');
                setLookupOpen(true);
              }}
              type="button"
              className="btn-secondary inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-2.5 sm:px-3 py-1.5 text-xs font-medium whitespace-nowrap"
            >
              <Search className="h-3.5 w-3.5 text-[var(--gold)]" />
              <span>Find Pass</span>
            </button>

            {authReady &&
              (user ? (
                <>
                  {DEMO_AUTH_MODE && (
                    <button
                      onClick={handleDemoRoleSwitch}
                      type="button"
                      title="Switch between Demo Student and Demo Admin"
                      className="btn-secondary inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-mono-code font-semibold whitespace-nowrap"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      <span>{isAdmin ? 'DEMO: Admin' : 'DEMO: Student'}</span>
                    </button>
                  )}
                  <button
                    onClick={handleSignOut}
                    type="button"
                    title={`Signed in as ${user.email || 'Student'} — Click to sign out`}
                    aria-label="Sign Out"
                    className="btn-secondary inline-flex h-[36px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium shrink-0"
                  >
                    {user.photoURL ? (
                      <img
                        src={user.photoURL}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="h-5 w-5 rounded-full object-cover"
                      />
                    ) : (
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--gold)]/15 text-[10px] font-bold text-[var(--gold)]">
                        {(user.displayName || user.email || 'S')
                          .charAt(0)
                          .toUpperCase()}
                      </span>
                    )}
                    <LogOut className="h-3.5 w-3.5 opacity-75" />
                  </button>
                </>
              ) : (
                <button
                  onClick={() => void handleGoogleAuth()}
                  disabled={signingIn}
                  type="button"
                  className="btn-secondary inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-2.5 sm:px-3 py-1.5 text-xs font-medium whitespace-nowrap disabled:opacity-60"
                >
                  <LogIn className="h-3.5 w-3.5 text-[var(--gold)]" />
                  <span>
                    {signingIn
                      ? '...'
                      : DEMO_AUTH_MODE
                      ? 'Demo Sign In'
                      : 'Sign In'}
                  </span>
                </button>
              ))}

            <motion.button
              whileTap={{ scale: 0.92 }}
              onClick={() => setDarkMode((prev) => !prev)}
              type="button"
              aria-label="Toggle Light/Dark Mode"
              className="btn-secondary relative inline-flex h-[36px] w-[36px] items-center justify-center overflow-hidden rounded-xl shrink-0"
            >
              <AnimatePresence mode="wait" initial={false}>
                {darkMode ? (
                  <motion.span
                    key="theme-sun"
                    initial={{ opacity: 0, rotate: -45, scale: 0.65 }}
                    animate={{ opacity: 1, rotate: 0, scale: 1 }}
                    exit={{ opacity: 0, rotate: 45, scale: 0.65 }}
                    transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                    className="flex items-center justify-center"
                  >
                    <Sun className="h-4 w-4 text-[var(--gold)]" />
                  </motion.span>
                ) : (
                  <motion.span
                    key="theme-moon"
                    initial={{ opacity: 0, rotate: 45, scale: 0.65 }}
                    animate={{ opacity: 1, rotate: 0, scale: 1 }}
                    exit={{ opacity: 0, rotate: -45, scale: 0.65 }}
                    transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                    className="flex items-center justify-center"
                  >
                    <Moon className="h-4 w-4 text-[var(--gold)]" />
                  </motion.span>
                )}
              </AnimatePresence>
            </motion.button>
          </div>
        </div>
      </header>

      {/* ================================================================= */}
      {/* MAIN RESPONSIVE STAGE (Fluid across Mobile, Tablet, Desktop)      */}
      {/* Card is NEVER shown early — revealed ONLY when VERIFIED on Step 3 */}
      {/* ================================================================= */}
      <main className="relative z-10 mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-4 py-7 sm:px-6 sm:py-12">
        {verifyParam ? (
          <motion.section
            key="qr-verify-proof"
            variants={stageVariants}
            initial="initial"
            animate="animate"
            className="mx-auto w-full max-w-md surface-card rounded-2xl p-6 sm:p-8 text-center space-y-5"
          >
            {proofLoading ? (
              <div className="py-8 space-y-3">
                <div
                  className="mx-auto h-10 w-10 rounded-full border-2 border-t-transparent animate-spin"
                  style={{
                    borderColor: 'var(--border)',
                    borderTopColor: 'var(--gold)',
                  }}
                />
                <p className="text-xs" style={{ color: 'var(--muted)' }}>
                  Verifying official entry pass...
                </p>
              </div>
            ) : proofError || !proofRecord ? (
              <>
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-500/15 text-red-600 dark:text-red-400">
                  <X className="h-6 w-6" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-lg font-semibold">Unverified Pass QR</h2>
                  <p className="text-xs" style={{ color: 'var(--muted)' }}>
                    {proofError || 'This verification code is invalid or revoked.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleClearVerifyProof}
                  className="btn-primary flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold"
                >
                  <Home className="h-3.5 w-3.5" />
                  <span>Go to Farewell Portal</span>
                </button>
              </>
            ) : (
              <>
                <div
                  className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${
                    proofRecord.checkedIn
                      ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                      : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  <CheckCircle2 className="h-7 w-7" />
                </div>

                <div className="space-y-1">
                  <span
                    className={`inline-block rounded-full px-3 py-1 font-mono-code text-[10px] font-bold uppercase tracking-widest ${
                      proofRecord.checkedIn
                        ? 'bg-sky-500/15 text-sky-700 dark:text-sky-400'
                        : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {proofRecord.checkedIn
                      ? 'CHECKED IN AT GATE'
                      : 'JOINED & VERIFIED'}
                  </span>
                  <h2 className="font-editorial text-2xl font-bold pt-1">
                    {proofRecord.name}
                  </h2>
                  <p className="font-mono-code text-xs font-bold text-[var(--gold)]">
                    {proofRecord.passId}
                  </p>
                </div>

                <div className="surface-sub rounded-xl divide-y text-xs text-left px-4" style={{ borderColor: 'var(--border)' }}>
                  <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--border)' }}>
                    <span style={{ color: 'var(--muted)' }}>Class &amp; Roll</span>
                    <span className="font-semibold">
                      {proofRecord.classSection.toUpperCase()} · #{proofRecord.roll}
                    </span>
                  </div>
                  <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--border)' }}>
                    <span style={{ color: 'var(--muted)' }}>Fee Paid</span>
                    <span className="font-mono-code font-bold text-emerald-600 dark:text-emerald-400">
                      ₹{proofRecord.amount.toLocaleString('en-IN')} · Verified
                    </span>
                  </div>
                  <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--border)' }}>
                    <span style={{ color: 'var(--muted)' }}>Event</span>
                    <span className="font-semibold">APS Farewell 2026–27</span>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={handleToggleProofCheckIn}
                      className="btn-primary flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>
                        {proofRecord.checkedIn
                          ? 'Undo Gate Check-In'
                          : 'Mark Checked In at Gate'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleClearVerifyProof}
                    className="btn-secondary flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl py-2 text-xs font-medium"
                  >
                    <Home className="h-3.5 w-3.5" />
                    <span>Open Farewell Portal</span>
                  </button>
                </div>
              </>
            )}
          </motion.section>
        ) : (
          <>
            {/* Animated Step Progress Indicator (Hidden on Front Page) */}
            <AnimatePresence>
              {step > 0 && (
            <motion.nav
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              aria-label="Progress"
              className="mx-auto mb-7 flex w-full max-w-md items-center justify-between text-xs px-1"
            >
              {[
                { num: 1, label: 'Details' },
                { num: 2, label: 'Payment' },
                { num: 3, label: 'ID Pass' },
              ].map((item, idx) => {
                const isDone = item.num < currentStepNum;
                const isCurrent = item.num === currentStepNum;
                return (
                  <React.Fragment key={item.num}>
                    <div className="flex items-center gap-2">
                      <motion.span
                        layout
                        initial={false}
                        animate={{
                          scale: isCurrent ? 1.08 : 1,
                        }}
                        transition={{
                          type: 'spring',
                          stiffness: 380,
                          damping: 22,
                        }}
                        className="flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold"
                        style={
                          isDone
                            ? {
                                background: '#10b981',
                                color: '#ffffff',
                              }
                            : isCurrent
                            ? {
                                background: 'var(--btn-bg)',
                                color: 'var(--btn-text)',
                              }
                            : {
                                background: 'transparent',
                                color: 'var(--muted)',
                                border: '1px solid var(--border)',
                              }
                        }
                      >
                        {isDone ? <Check className="h-3.5 w-3.5" /> : item.num}
                      </motion.span>
                      <span
                        className={
                          isCurrent
                            ? 'font-semibold'
                            : 'font-medium opacity-70'
                        }
                      >
                        {item.label}
                      </span>
                    </div>
                    {idx < 2 && (
                      <div
                        className="mx-2.5 h-px flex-1 overflow-hidden rounded-full"
                        style={{ background: 'var(--border)' }}
                      >
                        <motion.div
                          initial={false}
                          animate={{
                            width: isDone ? '100%' : '0%',
                          }}
                          transition={{ duration: 0.35, ease: 'easeInOut' }}
                          className="h-full bg-emerald-500"
                        />
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </motion.nav>
          )}
        </AnimatePresence>

        {/* Step Stage Switcher with Smooth Motion Transitions */}
        <AnimatePresence mode="wait">
          {/* ============================================================= */}
          {/* STEP 0: CLEAN EDITORIAL FRONT PAGE                            */}
          {/* ============================================================= */}
          {step === 0 && (
            <motion.section
              key="step-0"
              variants={stageVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="mx-auto w-full max-w-lg py-2"
            >
              <div className="flex flex-col items-center text-center">
                {/* Official Graduation Logo */}
                <motion.div
                  variants={childFadeVariants}
                  whileHover={{ scale: 1.06, rotate: -3 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 18 }}
                  className="mb-4 cursor-pointer"
                >
                  <img
                    src={SCHOOL_LOGO_URL}
                    alt="Aligarh Public School Farewell Logo"
                    className="h-24 w-24 sm:h-28 sm:w-28 object-contain drop-shadow-md"
                  />
                </motion.div>

                <motion.p
                  variants={childFadeVariants}
                  className="font-mono-code text-[10.5px] sm:text-xs font-bold uppercase tracking-[0.24em] text-[var(--gold)]"
                >
                  Aligarh Public School · Class of 2026–27
                </motion.p>

                <motion.h1
                  variants={childFadeVariants}
                  className="font-editorial mt-2.5 text-[clamp(2.45rem,5.8vw,3.65rem)] font-bold leading-[1.02] tracking-tight"
                  style={{ textWrap: 'balance' }}
                >
                  Farewell 2026–27
                </motion.h1>

                <motion.div
                  variants={childFadeVariants}
                  className="mt-2.5 flex items-center justify-center gap-2.5"
                >
                  <span className="h-px w-6 sm:w-8 bg-[var(--gold)]/50" />
                  <span className="font-mono-code text-[11px] sm:text-xs font-bold uppercase tracking-[0.34em] text-[var(--gold)]">
                    THE LAST CHAPTER
                  </span>
                  <span className="h-px w-6 sm:w-8 bg-[var(--gold)]/50" />
                </motion.div>

                <motion.p
                  variants={childFadeVariants}
                  className="mt-3.5 max-w-md text-[13.5px] sm:text-[15px] leading-relaxed"
                  style={{ color: 'var(--muted)' }}
                >
                  One final evening together — music, games, great dinner, and
                  memories with your batchmates. Bahut fun hoga, reserve your
                  official pass below.
                </motion.p>
              </div>

              {/* Clean Hairline Info Strip */}
              <motion.div
                variants={childFadeVariants}
                className="mt-6 grid grid-cols-3 divide-x border-y py-3.5 text-center"
                style={{ borderColor: 'var(--border)' }}
              >
                <div className="px-2" style={{ borderColor: 'var(--border)' }}>
                  <p
                    className="text-[10px] sm:text-[11px] uppercase tracking-widest"
                    style={{ color: 'var(--muted)' }}
                  >
                    Pass Fee
                  </p>
                  <p className="font-mono-code mt-1 text-base sm:text-lg font-bold">
                    {EVENT_CONFIG.formattedAmount}
                  </p>
                </div>
                <div className="px-2" style={{ borderColor: 'var(--border)' }}>
                  <p
                    className="text-[10px] sm:text-[11px] uppercase tracking-widest"
                    style={{ color: 'var(--muted)' }}
                  >
                    Entry
                  </p>
                  <p className="mt-1 text-xs sm:text-sm font-semibold">
                    12th Only
                  </p>
                </div>
                <div className="px-2" style={{ borderColor: 'var(--border)' }}>
                  <p
                    className="text-[10px] sm:text-[11px] uppercase tracking-widest"
                    style={{ color: 'var(--muted)' }}
                  >
                    Policy
                  </p>
                  <p className="mt-1 text-xs sm:text-sm font-semibold text-rose-700 dark:text-rose-400">
                    No Refund
                  </p>
                </div>
              </motion.div>

              {/* Primary Action + Instant Pass Shortcut if already registered */}
              <motion.div
                variants={childFadeVariants}
                className="mx-auto max-w-sm"
              >
                {latestPass && (
                  <button
                    onClick={() => openPassInView(latestPass)}
                    type="button"
                    className="surface-card mt-5 flex w-full items-center justify-between gap-3 rounded-xl px-4 py-3 text-left transition-transform active:scale-[0.99]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Ticket className="h-4 w-4 shrink-0 text-[var(--gold)]" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">
                          {latestPass.status === 'VERIFIED'
                            ? 'View Your Verified Pass'
                            : latestPass.status === 'MANUAL_REVIEW'
                            ? 'Pass Under Manual Review'
                            : 'Check Pending Verification'}
                        </p>
                        <p
                          className="font-mono-code text-[11px] truncate"
                          style={{ color: 'var(--muted)' }}
                        >
                          {latestPass.passId} · {latestPass.name}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-[var(--gold)]" />
                  </button>
                )}

                <button
                  onClick={handleStartForm}
                  disabled={signingIn}
                  type="button"
                  className={`btn-primary group ${
                    latestPass ? 'mt-3' : 'mt-6'
                  } flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-semibold whitespace-nowrap disabled:opacity-60`}
                >
                  <span>
                    {signingIn
                      ? 'Signing in with Google...'
                      : user
                      ? latestPass
                        ? 'Register Another Pass'
                        : 'Continue to Fill Form'
                      : DEMO_AUTH_MODE
                      ? 'Continue in Demo Mode'
                      : 'Continue with Google'}
                  </span>
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
                </button>

                {!user && (
                  <div
                    className="mt-2.5 text-center text-[11px] space-y-1.5"
                    style={{ color: 'var(--muted)' }}
                  >
                    {DEMO_AUTH_MODE ? (
                      <>
                        <p>
                          Demo Mode active for local testing — no Google login
                          required.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            handleDemoSignIn('admin');
                            setAdminOpen(true);
                          }}
                          className="font-semibold text-[var(--gold)] hover:underline"
                        >
                          Or open Demo Admin Gate Console →
                        </button>
                      </>
                    ) : (
                      <p>
                        1-click Google sign-in saves your pass securely to your
                        account.
                      </p>
                    )}
                  </div>
                )}
              </motion.div>

              {/* Verified Attendees Roster (Placed naturally above Support footer) */}
              {attendeesReady && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                  className="surface-card mt-6 rounded-2xl overflow-hidden"
                >
                  <div
                    className="flex items-center justify-between gap-2 border-b px-4 py-3 sm:px-5"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="relative flex h-2 w-2 shrink-0">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                      </span>
                      <Users className="h-3.5 w-3.5 shrink-0 text-[var(--gold)]" />
                      <h2 className="text-xs sm:text-[13px] font-semibold tracking-tight truncate">
                        Joining for Farewell
                      </h2>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-0.5 font-mono-code text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-3 w-3" />
                      <span>{totalJoined} Joined</span>
                    </span>
                  </div>

                  {publicAttendees.length > 0 ? (
                    <div className="p-3 sm:p-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {(showAllAttendees
                          ? publicAttendees
                          : publicAttendees.slice(0, 6)
                        ).map((student, idx) => (
                          <div
                            key={`${student.name}-${student.classSection}-${idx}`}
                            className="flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2 transition-colors"
                            style={{
                              borderColor: 'var(--border)',
                              backgroundColor: 'var(--bg)',
                            }}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--gold)]/25 bg-[var(--gold)]/10 font-mono-code text-[10px] font-bold text-[var(--gold)]">
                                {getInitials(student.name)}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold leading-tight">
                                  {student.name}
                                </p>
                                <p
                                  className="font-mono-code truncate text-[10px] mt-0.5"
                                  style={{ color: 'var(--muted)' }}
                                >
                                  {student.classSection}
                                </p>
                              </div>
                            </div>
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="h-3 w-3 shrink-0" />
                              <span>Joined</span>
                            </span>
                          </div>
                        ))}
                      </div>

                      {publicAttendees.length > 6 && (
                        <button
                          type="button"
                          onClick={() => setShowAllAttendees((prev) => !prev)}
                          className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-[11.5px] font-medium transition-colors hover:bg-[var(--surface-2)]"
                          style={{ color: 'var(--gold)' }}
                        >
                          <span>
                            {showAllAttendees
                              ? 'Show fewer classmates'
                              : `Show all ${publicAttendees.length} classmates`}
                          </span>
                          {showAllAttendees ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  ) : (
                    <p
                      className="px-4 py-5 text-center text-xs"
                      style={{ color: 'var(--muted)' }}
                    >
                      Be the first from Class of 2026–27 to reserve your official pass.
                    </p>
                  )}
                </motion.div>
              )}

              {/* Support Footer cleanly anchored at the bottom */}
              <motion.p
                variants={childFadeVariants}
                className="mt-6 text-center text-xs leading-relaxed"
                style={{ color: 'var(--muted)' }}
              >
                Support:{' '}
                <a
                  href={`mailto:${EVENT_CONFIG.supportEmail}`}
                  className="font-medium text-[var(--gold)] hover:underline"
                >
                  {EVENT_CONFIG.supportEmail}
                </a>{' '}
                · WhatsApp{' '}
                <a
                  href={`https://wa.me/${EVENT_CONFIG.whatsappNumber}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono-code font-medium text-[var(--gold)] hover:underline"
                >
                  {EVENT_CONFIG.whatsappDisplay}
                </a>
              </motion.p>
            </motion.section>
          )}

          {/* ============================================================= */}
          {/* STEP 1: CLEAN 4-FIELD REGISTRATION FORM (NO EARLY CARD!)      */}
          {/* ============================================================= */}
          {step === 1 && (
            <motion.section
              key="step-1"
              variants={stageVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="mx-auto w-full max-w-md sm:max-w-lg surface-card rounded-2xl p-6 sm:p-8"
            >
              <div
                className="flex items-center justify-between border-b pb-4"
                style={{ borderColor: 'var(--border)' }}
              >
                <div>
                  <h2 className="text-lg sm:text-xl font-semibold tracking-tight">
                    Student Details
                  </h2>
                  <p
                    className="text-xs mt-0.5"
                    style={{ color: 'var(--muted)' }}
                  >
                    12th Students Only · {EVENT_CONFIG.formattedAmount} · No
                    Refund
                  </p>
                </div>
                <button
                  onClick={() => setStep(0)}
                  type="button"
                  className="btn-secondary inline-flex min-h-[36px] items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back</span>
                </button>
              </div>

              <form
                onSubmit={handleDetailsSubmit}
                className="mt-5 space-y-4"
                noValidate
              >
                <motion.div variants={childFadeVariants}>
                  <label
                    htmlFor="f-name"
                    className="mb-1.5 block text-xs font-medium"
                  >
                    Full Name
                  </label>
                  <input
                    id="f-name"
                    type="text"
                    required
                    maxLength={80}
                    autoFocus
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Aarav Sharma"
                    className="input-clean w-full min-h-[46px] rounded-xl px-3.5 py-2.5 text-base sm:text-sm"
                  />
                </motion.div>

                <motion.div
                  variants={childFadeVariants}
                  className="grid grid-cols-1 gap-3.5 sm:grid-cols-2"
                >
                  <div>
                    <label
                      htmlFor="f-roll"
                      className="mb-1.5 block text-xs font-medium"
                    >
                      Roll Number
                    </label>
                    <input
                      id="f-roll"
                      type="text"
                      required
                      maxLength={20}
                      value={roll}
                      onChange={(e) => setRoll(e.target.value)}
                      placeholder="e.g. 14"
                      className="input-clean w-full min-h-[46px] rounded-xl px-3.5 py-2.5 text-base sm:text-sm"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="f-class"
                      className="mb-1.5 block text-xs font-medium"
                    >
                      Class &amp; Section
                    </label>
                    <input
                      id="f-class"
                      type="text"
                      required
                      maxLength={20}
                      value={cls}
                      onChange={(e) => setCls(e.target.value)}
                      placeholder="e.g. 12-A"
                      className="input-clean w-full min-h-[46px] rounded-xl px-3.5 py-2.5 text-base sm:text-sm"
                    />
                  </div>
                </motion.div>

                <motion.div variants={childFadeVariants}>
                  <label
                    htmlFor="f-email"
                    className="mb-1.5 block text-xs font-medium"
                  >
                    Delivery Email Address
                  </label>
                  <input
                    id="f-email"
                    type="email"
                    required
                    maxLength={120}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@gmail.com"
                    className="input-clean w-full min-h-[46px] rounded-xl px-3.5 py-2.5 text-base sm:text-sm"
                  />
                  <p
                    className="mt-1.5 text-[11px]"
                    style={{ color: 'var(--muted)' }}
                  >
                    Your verified QR entry pass is automatically emailed here.
                  </p>
                </motion.div>

                <AnimatePresence>
                  {formError && (
                    <motion.p
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="rounded-xl border border-red-500/30 bg-red-600/10 dark:bg-red-500/10 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-400"
                    >
                      {formError}
                    </motion.p>
                  )}
                </AnimatePresence>

                <motion.div variants={childFadeVariants} className="pt-1">
                  <button
                    type="submit"
                    className="btn-primary group flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold whitespace-nowrap"
                  >
                    <span>Continue to Payment</span>
                    <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
                  </button>
                </motion.div>
              </form>
            </motion.section>
          )}

          {/* ============================================================= */}
          {/* STEP 2: PAYMENT ONLY (QR + UPI ID + ENTER UTR — NO CARD YET)  */}
          {/* ============================================================= */}
          {step === 2 && (
            <motion.section
              key="step-2"
              variants={stageVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="mx-auto w-full max-w-md sm:max-w-lg surface-card rounded-2xl p-6 sm:p-8"
            >
              <div
                className="flex items-center justify-between border-b pb-4"
                style={{ borderColor: 'var(--border)' }}
              >
                <div>
                  <h2 className="text-lg sm:text-xl font-semibold tracking-tight">
                    Complete Payment
                  </h2>
                  <p
                    className="text-xs mt-0.5"
                    style={{ color: 'var(--muted)' }}
                  >
                    Scan &amp; pay via GPay, PhonePe, Paytm, or any UPI app
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <span
                    className="block text-[10px] uppercase tracking-wider"
                    style={{ color: 'var(--muted)' }}
                  >
                    No Refund
                  </span>
                  <span className="font-mono-code text-lg sm:text-xl font-bold text-[var(--gold)]">
                    {EVENT_CONFIG.formattedAmount}
                  </span>
                </div>
              </div>

              {/* Synchronous Vector UPI QR Code + WhatsApp Screenshot Instructions */}
              <div className="mt-5 flex flex-col items-center">
                <motion.div
                  whileHover={{ scale: 1.02 }}
                  transition={{ type: 'spring', stiffness: 300, damping: 20 }}
                  className="overflow-hidden rounded-2xl border-2 bg-white p-3 shadow-lg"
                  style={{ borderColor: 'var(--gold)' }}
                >
                  <QRCodeView
                    value={EVENT_CONFIG.paymentUpiUri}
                    label={`Google Pay UPI QR Code — ${EVENT_CONFIG.payeeName}`}
                    className="h-[208px] w-[208px] sm:h-[228px] sm:w-[228px] rounded-lg"
                  />
                </motion.div>
                <p
                  className="mt-2.5 text-[11px] font-medium text-center"
                  style={{ color: 'var(--muted)' }}
                >
                  Scan with GPay / any UPI app &amp; pay{' '}
                  <span className="font-mono-code font-bold text-[var(--gold)]">
                    {EVENT_CONFIG.formattedAmount}
                  </span>{' '}
                  to <strong>{EVENT_CONFIG.payeeName}</strong>
                </p>

                {/* Copyable UPI ID */}
                <div className="surface-sub mt-4 flex w-full items-center justify-between gap-2 rounded-xl px-4 py-3">
                  <div className="min-w-0">
                    <p
                      className="text-[10px] uppercase tracking-wider"
                      style={{ color: 'var(--muted)' }}
                    >
                      GPay / UPI ID
                    </p>
                    <p className="font-mono-code truncate text-xs sm:text-sm font-bold mt-0.5">
                      {EVENT_CONFIG.upiId}
                    </p>
                  </div>
                  <button
                    onClick={handleCopyUpi}
                    type="button"
                    className="btn-secondary inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium"
                  >
                    {copiedUpi ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>

                {/* WhatsApp Screenshot Card */}
                <div className="surface-sub mt-3 w-full rounded-xl p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p
                        className="text-[10px] uppercase tracking-wider"
                        style={{ color: 'var(--muted)' }}
                      >
                        Send Payment Screenshot on WhatsApp
                      </p>
                      <p className="font-mono-code truncate text-xs sm:text-sm font-bold mt-0.5">
                        {EVENT_CONFIG.whatsappDisplay}
                      </p>
                    </div>
                    <button
                      onClick={handleCopyWhatsapp}
                      type="button"
                      className="btn-secondary inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium"
                    >
                      {copiedWa ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>

                  <a
                    href={`https://wa.me/${EVENT_CONFIG.whatsappNumber}?text=${encodeURIComponent(
                      `Hi! I paid ${EVENT_CONFIG.formattedAmount} for Aligarh Public School Farewell Pass.\nName: ${name.trim() || '-'}\nClass: ${cls.trim() || '-'}\nRoll No: ${roll.trim() || '-'}\nEmail: ${email.trim() || '-'}\n\nAttaching payment screenshot below. Please send my 10-min verification code.`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>Open WhatsApp &amp; Send Screenshot</span>
                  </a>
                </div>
              </div>

              {/* Enter 10-Min Verification Code Form */}
              <form
                onSubmit={handlePaymentSubmit}
                className="mt-5 border-t pt-5 space-y-4"
                style={{ borderColor: 'var(--border)' }}
                noValidate
              >
                <motion.div variants={childFadeVariants}>
                  <label
                    htmlFor="f-utr"
                    className="mb-1.5 flex items-center gap-1.5 text-xs font-medium"
                  >
                    <KeyRound className="h-3.5 w-3.5 text-[var(--gold)]" />
                    <span>Enter {EVENT_CONFIG.codeValidityMinutes}-Min Verification Code</span>
                  </label>
                  <input
                    id="f-utr"
                    type="text"
                    required
                    maxLength={24}
                    value={utr}
                    onChange={(e) => setUtr(e.target.value)}
                    placeholder="e.g. APS7K9M2P4"
                    className="input-clean font-mono-code w-full min-h-[46px] rounded-xl px-3.5 py-2.5 text-base sm:text-sm tracking-wider uppercase"
                  />
                  <p
                    className="mt-1.5 text-[11px]"
                    style={{ color: 'var(--muted)' }}
                  >
                    Valid for {EVENT_CONFIG.codeValidityMinutes} minutes · Single-use only · Saves pass permanently to your Google account.
                  </p>
                  {DEMO_AUTH_MODE && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setUtr(DEMO_VALID_UTR)}
                        className="btn-secondary rounded-lg px-2.5 py-1 font-mono-code text-[11px] font-semibold text-[var(--gold)]"
                      >
                        Fill Instant-Verify Demo UTR ({DEMO_VALID_UTR})
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setUtr(`TEST${Math.floor(10000000 + Math.random() * 89999999)}`)
                        }
                        className="btn-secondary rounded-lg px-2.5 py-1 font-mono-code text-[11px]"
                      >
                        Fill Pending UTR
                      </button>
                    </div>
                  )}
                </motion.div>

                <AnimatePresence>
                  {payError && (
                    <motion.p
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="rounded-xl border border-red-500/30 bg-red-600/10 dark:bg-red-500/10 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-400"
                    >
                      {payError}
                    </motion.p>
                  )}
                </AnimatePresence>

                <motion.div variants={childFadeVariants}>
                  <button
                    type="submit"
                    className="btn-primary flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold whitespace-nowrap"
                  >
                    <span>Verify &amp; Issue Pass</span>
                    <Check className="h-4 w-4" />
                  </button>
                </motion.div>

                <div className="flex items-center justify-start pt-1 text-xs">
                  <button
                    onClick={() => setStep(1)}
                    type="button"
                    className="inline-flex min-h-[34px] items-center gap-1 hover:underline"
                    style={{ color: 'var(--muted)' }}
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>Edit Details</span>
                  </button>
                </div>
              </form>
            </motion.section>
          )}

          {/* ============================================================= */}
          {/* STEP 2.5: ATOMIC TRANSACTION LOADER                           */}
          {/* ============================================================= */}
          {step === 2.5 && (
            <motion.section
              key="step-verifying"
              variants={stageVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="mx-auto w-full max-w-md surface-card rounded-2xl p-9 text-center"
            >
              <div
                className="mx-auto h-12 w-12 rounded-full border-2 border-t-transparent animate-spin"
                style={{
                  borderColor: 'var(--border)',
                  borderTopColor: 'var(--gold)',
                }}
              />
              <h2 className="mt-4 text-base sm:text-lg font-semibold">
                Verifying {EVENT_CONFIG.codeValidityMinutes}-Min Access Code
              </h2>
              <p className="mt-1 text-xs" style={{ color: 'var(--muted)' }}>
                Issuing your pass &amp; saving to your Google account...
              </p>
            </motion.section>
          )}

          {/* ============================================================= */}
          {/* STEP 3: SEAMLESS 1.586:1 MATTE ATM-CARD ID PASS REVEAL!       */}
          {/* ============================================================= */}
          {step === 3 && (
            <motion.section
              key="step-3"
              variants={stageVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              className="mx-auto w-full max-w-lg space-y-4"
            >
              {/* Confirmation Bar */}
              <motion.div
                variants={childFadeVariants}
                className="surface-card flex items-center justify-between gap-2 rounded-xl px-4 py-3 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Check className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <span className="truncate">
                    {passEmailSent ? 'Emailed to ' : 'Verified · Emailing '}
                    <strong>{email}</strong>
                  </span>
                </div>
                <button
                  onClick={() => setShowingEmail(!showingEmail)}
                  type="button"
                  className="inline-flex items-center gap-1.5 shrink-0 font-semibold text-[var(--gold)] hover:underline"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>{showingEmail ? 'View ATM Card' : 'View Document'}</span>
                </button>
              </motion.div>

              {/* Dramatic 3D Reveal of 1.586:1 ATM Card or Receipt Preview */}
              <AnimatePresence mode="wait">
                {!showingEmail ? (
                  <motion.div
                    key="card-view"
                    initial={{ opacity: 0, rotateX: 14, y: 20, scale: 0.95 }}
                    animate={{
                      opacity: 1,
                      rotateX: 0,
                      y: 0,
                      scale: 1,
                      transition: {
                        type: 'spring',
                        stiffness: 220,
                        damping: 20,
                      },
                    }}
                    exit={{ opacity: 0, scale: 0.96, y: -10 }}
                  >
                    <AtmPassCard
                      student={{
                        name,
                        roll,
                        cls,
                        email,
                        utr,
                        passId,
                        verifyToken,
                        artIndex,
                        emblemId,
                        graffitiId,
                        status: passStatus,
                        checkedIn: passCheckedIn,
                        emailSent: passEmailSent,
                        isVerified: passStatus === 'VERIFIED',
                      }}
                      amount={EVENT_CONFIG.amount}
                      interactive={true}
                    />
                  </motion.div>
                ) : (
                  <motion.div
                    key="email-view"
                    initial={{ opacity: 0, y: 14, scale: 0.97 }}
                    animate={{
                      opacity: 1,
                      y: 0,
                      scale: 1,
                      transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] },
                    }}
                    exit={{ opacity: 0, y: -10, scale: 0.97 }}
                    className="overflow-hidden rounded-2xl border border-[#d4cab9] bg-[#faf8f3] text-[#1c1917] shadow-xl"
                  >
                    {/* Minimal Institutional Letterhead */}
                    <div className="bg-[#141418] px-5 py-4 border-b-2 border-[#c9a65d] flex items-center justify-between gap-3 text-white">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={SCHOOL_LOGO_URL}
                          alt="Aligarh Public School Crest"
                          className="h-9 w-9 shrink-0 object-contain"
                        />
                        <div className="min-w-0">
                          <p className="text-[9px] font-bold uppercase tracking-[0.22em] text-zinc-400 truncate">
                            Aligarh Public School
                          </p>
                          <p className="font-editorial text-lg font-bold text-[#e5c17b] leading-tight truncate">
                            Official Entry Pass
                          </p>
                        </div>
                      </div>
                      <div className="rounded-lg border border-[#e5c17b]/40 px-2.5 py-1 text-right shrink-0">
                        <p className="font-mono-code text-[8px] uppercase text-zinc-400">
                          Serial No.
                        </p>
                        <p className="font-mono-code text-xs font-bold text-[#e5c17b]">
                          {passId}
                        </p>
                      </div>
                    </div>

                    {/* Minimal Document Body */}
                    <div className="p-5 text-left space-y-4">
                      <div>
                        <p className="font-editorial text-base font-bold text-[#1c1917] tracking-tight">
                          Certificate of Admission · Farewell 2026–27
                        </p>
                        <p className="mt-1 text-[11.5px] leading-relaxed text-[#5c5349]">
                          This certifies that{' '}
                          <strong className="text-[#1c1917]">{name}</strong> has
                          completed verified registration ({EVENT_CONFIG.formattedAmount}) for Class XII Farewell entry.
                        </p>
                      </div>

                      {/* Clean Candidate Ledger */}
                      <div className="rounded-xl border border-[#dfd5c3] bg-white overflow-hidden text-xs">
                        <div className="divide-y divide-[#f0eae0] px-3.5">
                          <div className="flex justify-between gap-3 py-2">
                            <span className="text-[#78716c] shrink-0">Pass Serial</span>
                            <span className="font-mono-code font-bold text-[#94661a] truncate">
                              {passId}
                            </span>
                          </div>
                          <div className="flex justify-between gap-3 py-2">
                            <span className="text-[#78716c] shrink-0">Candidate</span>
                            <span className="font-semibold text-[#1c1917] uppercase text-right truncate">
                              {name}
                            </span>
                          </div>
                          <div className="flex justify-between gap-3 py-2">
                            <span className="text-[#78716c] shrink-0">Class &amp; Roll</span>
                            <span className="font-semibold text-[#1c1917] truncate">
                              {cls.toUpperCase()} · Roll #{roll}
                            </span>
                          </div>
                          <div className="flex justify-between gap-3 py-2">
                            <span className="text-[#78716c] shrink-0">Fee &amp; Policy</span>
                            <span className="font-semibold text-[#1c1917] truncate">
                              {EVENT_CONFIG.formattedAmount} · Non-Refundable
                            </span>
                          </div>
                          <div className="flex justify-between gap-3 py-2">
                            <span className="text-[#78716c] shrink-0">Status</span>
                            <span className="font-mono-code font-bold text-emerald-700 shrink-0">
                              {passCheckedIn ? 'CHECKED IN' : 'VERIFIED'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Scannable Proof QR */}
                      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 rounded-xl border border-[#dfd5c3] bg-white p-3.5">
                        <div className="flex items-center gap-3">
                          <div className="rounded-lg border border-[#dfd5c3] bg-white p-1.5 shrink-0">
                            <QRCodeView
                              value={emailQrPayload}
                              label={`Official Verification QR for ${passId}`}
                              className="h-[88px] w-[88px]"
                            />
                          </div>
                          <div className="space-y-1">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-[#94661a]">
                              Verification QR
                            </p>
                            <p className="text-[11px] leading-snug text-[#5c5349]">
                              Scan QR to view live verified entry proof. Carry your School ID Card at entry.
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Pass Actions: Download PDF + Download Card PNG + Home */}
              <motion.div
                variants={childFadeVariants}
                className="space-y-2.5 pt-1"
              >
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <button
                    onClick={handleDownloadPdf}
                    type="button"
                    className="btn-primary flex min-h-[46px] items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold whitespace-nowrap"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>Download Official PDF</span>
                  </button>
                  <button
                    onClick={handleDownloadCard}
                    type="button"
                    className="btn-secondary flex min-h-[46px] items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5 text-[var(--gold)]" />
                    <span>Download Card PNG</span>
                  </button>
                </div>
                <button
                  onClick={handleBackHome}
                  type="button"
                  className="btn-secondary flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl py-2 text-xs font-medium whitespace-nowrap"
                >
                  <Home className="h-3.5 w-3.5" />
                  <span>Back to Home</span>
                </button>
              </motion.div>
            </motion.section>
          )}
        </AnimatePresence>
          </>
        )}
      </main>

      {/* ================================================================= */}
      {/* MINIMAL FOOTER                                                    */}
      {/* ================================================================= */}
      <footer
        className="relative z-10 py-4 px-4 text-center text-[11px]"
        style={{ color: 'var(--muted)' }}
      >
        Aligarh Public School Farewell · 12th Students Only ·{' '}
        <a
          href={`mailto:${EVENT_CONFIG.supportEmail}`}
          className="hover:text-[var(--gold)] transition-colors"
        >
          {EVENT_CONFIG.supportEmail}
        </a>{' '}
        ·{' '}
        <a
          href={`https://wa.me/${EVENT_CONFIG.whatsappNumber}`}
          target="_blank"
          rel="noopener noreferrer"
          className="font-mono-code hover:text-[var(--gold)] transition-colors"
        >
          {EVENT_CONFIG.whatsappDisplay}
        </a>
      </footer>

      {/* ================================================================= */}
      {/* MODAL: FIND / RE-DOWNLOAD PASS (REAL-TIME ACCOUNT SYNC)           */}
      {/* ================================================================= */}
      <AnimatePresence>
        {lookupOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setLookupOpen(false);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ type: 'spring', stiffness: 360, damping: 26 }}
              className="surface-card w-full max-w-sm rounded-2xl p-5 sm:p-6"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Find Your Pass</h3>
                <button
                  onClick={() => setLookupOpen(false)}
                  type="button"
                  aria-label="Close modal"
                  className="h-8 w-8 inline-flex items-center justify-center rounded-lg hover:opacity-80"
                  style={{ color: 'var(--muted)' }}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {!user ? (
                <div className="mt-4 space-y-3">
                  <p className="text-xs" style={{ color: 'var(--muted)' }}>
                    {DEMO_AUTH_MODE
                      ? 'Demo Mode is active. Sign in with 1 click to view passes saved in this browser.'
                      : 'Sign in with the Google account you used during registration to load your official entry pass on any device.'}
                  </p>
                  <button
                    type="button"
                    disabled={signingIn}
                    onClick={() => void handleGoogleAuth()}
                    className="btn-primary flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold disabled:opacity-60"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    <span>
                      {signingIn
                        ? 'Signing in...'
                        : DEMO_AUTH_MODE
                        ? 'Continue in Demo Mode'
                        : 'Continue with Google'}
                    </span>
                  </button>
                </div>
              ) : (
                <div className="mt-3 space-y-4">
                  {passesLoaded && myPasses.length > 0 ? (
                    <div className="space-y-2 max-h-48 overflow-y-auto pr-0.5">
                      <p
                        className="text-[11px] uppercase tracking-wider"
                        style={{ color: 'var(--muted)' }}
                      >
                        Your Registered Passes
                      </p>
                      {myPasses.map((p) => (
                        <button
                          key={p.passId}
                          type="button"
                          onClick={() => {
                            openPassInView(p);
                            setLookupOpen(false);
                            showToast(`Pass loaded: ${p.passId}`);
                          }}
                          className="surface-sub flex w-full items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left hover:opacity-90"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="text-xs font-semibold truncate">
                                {p.name}
                              </p>
                              <span className="font-mono-code text-[10px] uppercase opacity-75">
                                {p.status}
                              </span>
                            </div>
                            <p className="font-mono-code text-[11px] text-[var(--gold)] truncate">
                              {p.passId} · UTR {p.utr}
                            </p>
                          </div>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[var(--gold)]" />
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs" style={{ color: 'var(--muted)' }}>
                      {passesLoaded
                        ? 'No pass is linked to this Google account yet.'
                        : 'Syncing your passes...'}
                    </p>
                  )}

                  {myPasses.length > 1 && (
                    <form
                      onSubmit={handleLookupSubmit}
                      className="space-y-2.5 border-t pt-3"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      <input
                        type="text"
                        required
                        value={lookupQuery}
                        onChange={(e) => setLookupQuery(e.target.value)}
                        placeholder="Search by Pass ID or UTR"
                        className="input-clean w-full min-h-[42px] rounded-xl px-3.5 py-2 text-base sm:text-xs"
                      />
                      {lookupMsg && (
                        <p className="text-xs text-amber-700 dark:text-amber-400">
                          {lookupMsg}
                        </p>
                      )}
                      <button
                        type="submit"
                        className="btn-primary w-full min-h-[42px] rounded-xl py-2 text-xs font-semibold"
                      >
                        Open Pass
                      </button>
                    </form>
                  )}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================================================================= */}
      {/* MODAL: ORGANIZER ADMIN GATE CONSOLE (WHITELISTED ADMINS ONLY)     */}
      {/* ================================================================= */}
      {isAdmin && (
        <AdminPanelModal
          open={adminOpen}
          onClose={() => setAdminOpen(false)}
          onInspectPass={(p) => openPassInView(p)}
          onNotify={showToast}
          adminEmail={user?.email || ''}
        />
      )}

      {/* ================================================================= */}
      {/* TOAST NOTIFICATION                                                */}
      {/* ================================================================= */}
      <AnimatePresence>
        {toastMsg && (
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 400, damping: 25 }}
            aria-live="polite"
            className="pointer-events-none fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl px-4 py-2.5 text-xs font-semibold shadow-xl"
            style={{
              background: 'var(--btn-bg)',
              color: 'var(--btn-text)',
            }}
          >
            {toastMsg}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
