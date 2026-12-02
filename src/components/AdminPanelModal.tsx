import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  Copy,
  Eye,
  KeyRound,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { DEMO_AUTH_MODE, EVENT_CONFIG, PASS_AMOUNT_INR } from '../config';
import {
  adminDemoToggleCheckIn,
  getDemoPasses,
  subscribeDemoStore,
} from '../utils/demoStore';
import { PassStatus, StudentPassData } from './AtmPassCard';

export interface FirestorePassRecord extends StudentPassData {
  ownerId: string;
  verifyToken?: string;
  status: PassStatus;
  emailSent: boolean;
  checkedIn: boolean;
  createdAtMs: number;
}

interface AccessCodeRecord {
  code: string;
  amount: number;
  note: string;
  used: boolean;
  usedByEmail?: string | null;
  usedByPassId?: string | null;
  expiresAtMs: number;
  createdAtMs: number;
}

interface AdminPanelModalProps {
  open: boolean;
  onClose: () => void;
  onInspectPass: (pass: StudentPassData) => void;
  onNotify: (msg: string) => void;
  adminEmail?: string;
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

function generateRandomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let rand = '';
  for (let i = 0; i < 7; i++) {
    rand += chars[Math.floor(Math.random() * chars.length)];
  }
  return `APS${rand}`;
}

export const AdminPanelModal: React.FC<AdminPanelModalProps> = ({
  open,
  onClose,
  onInspectPass,
  onNotify,
  adminEmail = 'organizer',
}) => {
  const [tab, setTab] = useState<'passes' | 'codes'>('passes');
  const [queryText, setQueryText] = useState<string>('');
  const [passes, setPasses] = useState<FirestorePassRecord[]>([]);
  const [codes, setCodes] = useState<AccessCodeRecord[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [codeNote, setCodeNote] = useState<string>('');
  const [creatingCode, setCreatingCode] = useState<boolean>(false);

  useEffect(() => {
    if (!open) return;

    if (DEMO_AUTH_MODE) {
      const syncDemo = () => {
        setPasses(
          getDemoPasses().map((p) => ({
            ...p,
            isVerified: p.status === 'VERIFIED',
          }))
        );
      };
      syncDemo();
      return subscribeDemoStore(syncDemo);
    }

    const unsubPasses = onSnapshot(
      collection(db, 'passes'),
      (snap) => {
        const list: FirestorePassRecord[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            passId: String(data.passId || d.id),
            ownerId: String(data.ownerId || ''),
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
            status: 'VERIFIED',
            emailSent: Boolean(data.emailSent),
            checkedIn: Boolean(data.checkedIn || data.status === 'checked_in'),
            isVerified: true,
            createdAtMs: toMillis(data.createdAt),
          };
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setPasses(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'passes')
    );

    const unsubCodes = onSnapshot(
      collection(db, 'access_codes'),
      (snap) => {
        const list: AccessCodeRecord[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            code: String(data.code || d.id),
            amount: Number(data.amount || PASS_AMOUNT_INR),
            note: String(data.note || ''),
            used: Boolean(data.used),
            usedByEmail: data.usedByEmail ? String(data.usedByEmail) : null,
            usedByPassId: data.usedByPassId ? String(data.usedByPassId) : null,
            expiresAtMs: toMillis(data.expiresAt),
            createdAtMs: toMillis(data.createdAt),
          };
        });
        list.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setCodes(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'access_codes')
    );

    return () => {
      unsubPasses();
      unsubCodes();
    };
  }, [open]);

  const filteredPasses = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return passes;
    return passes.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.passId.toLowerCase().includes(q) ||
        p.utr.toLowerCase().includes(q) ||
        p.roll.toLowerCase().includes(q) ||
        p.cls.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q)
    );
  }, [passes, queryText]);

  const filteredCodes = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return codes;
    return codes.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        c.note.toLowerCase().includes(q) ||
        (c.usedByEmail || '').toLowerCase().includes(q) ||
        (c.usedByPassId || '').toLowerCase().includes(q)
    );
  }, [codes, queryText]);

  const checkedInCount = useMemo(
    () => passes.filter((p) => p.checkedIn).length,
    [passes]
  );

  const activeCodesCount = useMemo(() => {
    const now = Date.now();
    return codes.filter((c) => !c.used && c.expiresAtMs > now).length;
  }, [codes]);

  const handleToggleCheckIn = async (pass: FirestorePassRecord) => {
    const nextCheckedIn = !pass.checkedIn;
    setBusyId(pass.passId);
    try {
      if (DEMO_AUTH_MODE) {
        const checked = adminDemoToggleCheckIn(pass.passId);
        onNotify(
          checked
            ? `${pass.passId} marked Checked In`
            : `${pass.passId} check-in cleared`
        );
        return;
      }
      await updateDoc(doc(db, 'passes', pass.passId), {
        checkedIn: nextCheckedIn,
        checkedInAt: nextCheckedIn ? serverTimestamp() : null,
        updatedAt: serverTimestamp(),
      });
      if (pass.verifyToken) {
        await updateDoc(doc(db, 'pass_proofs', pass.verifyToken), {
          checkedIn: nextCheckedIn,
        }).catch(() => {});
      }
      onNotify(
        nextCheckedIn
          ? `${pass.passId} marked Checked In`
          : `${pass.passId} check-in cleared`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `passes/${pass.passId}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleGenerateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (DEMO_AUTH_MODE) {
      onNotify('Use live Firebase mode or @ziyadbrobot to generate codes');
      return;
    }
    setCreatingCode(true);
    try {
      let code = generateRandomCode();
      for (let i = 0; i < 4; i++) {
        const snap = await getDoc(doc(db, 'access_codes', code));
        if (!snap.exists()) break;
        code = generateRandomCode();
      }
      const expiresAt = Timestamp.fromMillis(
        Date.now() + EVENT_CONFIG.codeValidityMinutes * 60 * 1000
      );
      await setDoc(doc(db, 'access_codes', code), {
        code,
        amount: PASS_AMOUNT_INR,
        note: codeNote.trim().slice(0, 160),
        createdAt: serverTimestamp(),
        expiresAt,
        used: false,
        usedBy: null,
        usedByEmail: null,
        usedByPassId: null,
        usedAt: null,
        createdBy: adminEmail.slice(0, 120),
      });
      setCodeNote('');
      try {
        await navigator.clipboard.writeText(code);
        onNotify(`Code ${code} created & copied (10-min single use)`);
      } catch {
        onNotify(`Code ${code} created (10-min single use)`);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'access_codes');
    } finally {
      setCreatingCode(false);
    }
  };

  const handleRevokeCode = async (code: string) => {
    setBusyId(code);
    try {
      await deleteDoc(doc(db, 'access_codes', code));
      onNotify(`Revoked ${code}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `access_codes/${code}`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-5 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 340, damping: 28 }}
            className="surface-card relative flex max-h-[88dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl"
          >
            {/* Header */}
            <div
              className="flex items-center justify-between border-b px-5 py-4"
              style={{ borderColor: 'var(--border)' }}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <ShieldCheck className="h-4.5 w-4.5 shrink-0 text-[var(--gold)]" />
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold truncate">
                    Organizer Gate Console
                  </h3>
                  <p
                    className="text-[11px] truncate"
                    style={{ color: 'var(--muted)' }}
                  >
                    {passes.length} passes · {checkedInCount} checked in ·{' '}
                    {activeCodesCount} active codes
                  </p>
                </div>
              </div>
              <button
                onClick={onClose}
                type="button"
                aria-label="Close admin panel"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg hover:opacity-80"
                style={{ color: 'var(--muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Tabs + Search */}
            <div
              className="flex flex-col gap-3 border-b px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              style={{ borderColor: 'var(--border)' }}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTab('passes')}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                    tab === 'passes' ? 'btn-primary' : 'btn-secondary'
                  }`}
                >
                  Passes ({passes.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab('codes')}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                    tab === 'codes' ? 'btn-primary' : 'btn-secondary'
                  }`}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>10-Min Codes ({activeCodesCount})</span>
                </button>
              </div>

              <div className="relative w-full sm:w-64">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
                  style={{ color: 'var(--muted)' }}
                />
                <input
                  type="text"
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                  placeholder="Search name, Pass ID, code..."
                  className="input-clean w-full min-h-[38px] rounded-xl pl-8 pr-3 py-1.5 text-xs"
                />
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
              {tab === 'passes' &&
                (filteredPasses.length === 0 ? (
                  <p
                    className="py-10 text-center text-xs"
                    style={{ color: 'var(--muted)' }}
                  >
                    No passes found.
                  </p>
                ) : (
                  filteredPasses.map((p) => (
                    <div
                      key={p.passId}
                      className="surface-sub flex flex-col gap-3 rounded-xl p-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-code text-xs font-bold text-[var(--gold)]">
                            {p.passId}
                          </span>
                          <span className="text-xs font-semibold truncate">
                            {p.name}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono-code text-[10px] font-bold uppercase ${
                              p.checkedIn
                                ? 'bg-sky-500/15 text-sky-700 dark:text-sky-400'
                                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {p.checkedIn ? 'Checked In' : 'Verified'}
                          </span>
                        </div>
                        <p
                          className="text-[11px] truncate"
                          style={{ color: 'var(--muted)' }}
                        >
                          {p.cls} · Roll #{p.roll} · REF {p.utr} · {p.email}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            onInspectPass(p);
                            onClose();
                          }}
                          className="btn-secondary inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-medium"
                        >
                          <Eye className="h-3 w-3" />
                          <span>Card</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === p.passId}
                          onClick={() => handleToggleCheckIn(p)}
                          className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold disabled:opacity-50 ${
                            p.checkedIn ? 'btn-secondary' : 'btn-primary'
                          }`}
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          <span>
                            {p.checkedIn ? 'Undo Check-In' : 'Check In'}
                          </span>
                        </button>
                      </div>
                    </div>
                  ))
                ))}

              {tab === 'codes' && (
                <div className="space-y-3">
                  <form
                    onSubmit={handleGenerateCode}
                    className="surface-sub flex flex-col gap-2 rounded-xl p-3 sm:flex-row sm:items-center"
                  >
                    <input
                      type="text"
                      maxLength={120}
                      value={codeNote}
                      onChange={(e) => setCodeNote(e.target.value)}
                      placeholder="Optional student note (e.g. Aarav 12-A)"
                      className="input-clean flex-1 min-h-[38px] rounded-xl px-3 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={creatingCode}
                      className="btn-primary inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold disabled:opacity-60"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>
                        {creatingCode ? 'Generating...' : 'Generate 10-Min Code'}
                      </span>
                    </button>
                  </form>

                  {filteredCodes.length === 0 ? (
                    <p
                      className="py-8 text-center text-xs"
                      style={{ color: 'var(--muted)' }}
                    >
                      No access codes generated yet. Use the button above or
                      @ziyadbrobot on Telegram.
                    </p>
                  ) : (
                    filteredCodes.map((c) => {
                      const expired = !c.used && c.expiresAtMs <= Date.now();
                      const minsLeft = Math.max(
                        1,
                        Math.ceil((c.expiresAtMs - Date.now()) / 60000)
                      );
                      return (
                        <div
                          key={c.code}
                          className="surface-sub flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="font-mono-code text-xs font-bold text-[var(--gold)]">
                                {c.code}
                              </span>
                              <span
                                className={`rounded px-1.5 py-0.5 font-mono-code text-[10px] font-bold uppercase ${
                                  c.used
                                    ? 'bg-sky-500/15 text-sky-700 dark:text-sky-400'
                                    : expired
                                    ? 'bg-red-500/15 text-red-700 dark:text-red-400'
                                    : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                                }`}
                              >
                                {c.used
                                  ? `Used (${c.usedByPassId || ''})`
                                  : expired
                                  ? 'Expired'
                                  : `${minsLeft}m left`}
                              </span>
                            </div>
                            {(c.note || c.usedByEmail) && (
                              <p
                                className="text-[11px] truncate"
                                style={{ color: 'var(--muted)' }}
                              >
                                {c.note}
                                {c.note && c.usedByEmail ? ' · ' : ''}
                                {c.usedByEmail ? `By ${c.usedByEmail}` : ''}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {!c.used && !expired && (
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard
                                    .writeText(c.code)
                                    .then(() => onNotify(`Copied ${c.code}`))
                                    .catch(() => {});
                                }}
                                className="btn-secondary inline-flex h-8 w-8 items-center justify-center rounded-lg"
                                title="Copy code"
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {!c.used && (
                              <button
                                type="button"
                                disabled={busyId === c.code}
                                onClick={() => handleRevokeCode(c.code)}
                                className="btn-secondary inline-flex h-8 w-8 items-center justify-center rounded-lg text-red-600 dark:text-red-400"
                                title="Revoke code"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
