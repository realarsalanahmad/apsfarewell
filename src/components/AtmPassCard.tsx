import React, { useMemo, useRef } from 'react';
import { CardEmblemSvg } from '../utils/cardEmblems';
import { CardGraffitiEdge } from '../utils/cardGraffiti';
import { QRCodeView } from './QRCodeView';
import { PASS_AMOUNT_INR } from '../config';
import { buildPassVerifyUrl } from '../utils/passVerify';

export const SCHOOL_LOGO_URL = '/assets/aps_logo.png';

export type PassStatus = 'VERIFIED' | 'PENDING' | 'MANUAL_REVIEW';

export interface StudentPassData {
  name: string;
  roll: string;
  cls: string;
  email: string;
  utr: string;
  passId: string;
  verifyToken?: string;
  ownerId?: string;
  artIndex?: number;
  emblemId?: string;
  graffitiId?: string;
  status?: PassStatus;
  emailSent?: boolean;
  checkedIn?: boolean;
  isVerified?: boolean;
}

interface AtmPassCardProps {
  student: StudentPassData;
  amount?: number;
  interactive?: boolean;
}

export const AtmPassCard: React.FC<AtmPassCardProps> = ({
  student,
  amount = PASS_AMOUNT_INR,
  interactive = true,
}) => {
  const cardRef = useRef<HTMLDivElement>(null);

  const displayName = (student.name || 'AARAV SHARMA').toUpperCase();
  const displayClass = (student.cls || '12-A').toUpperCase();
  const displayRoll = student.roll || '14';
  const displayPassId = student.passId || 'APSfarewell-01';
  const displayUtr = student.utr || '432918475612';

  const qrPayload = useMemo(
    () => buildPassVerifyUrl(displayPassId, student.verifyToken),
    [displayPassId, student.verifyToken]
  );

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!interactive || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const rx = (y / rect.height - 0.5) * -7;
    const ry = (x / rect.width - 0.5) * 7;
    cardRef.current.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
    cardRef.current.style.setProperty('--mx', `${x}px`);
    cardRef.current.style.setProperty('--my', `${y}px`);
  };

  const handleMouseLeave = () => {
    if (!cardRef.current) return;
    cardRef.current.style.transform = 'rotateX(0deg) rotateY(0deg)';
  };

  return (
    <div className="atm-card-stage">
      <div
        ref={cardRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        className="atm-matte-card"
      >
        <div className="atm-noise" />
        <div className="atm-cursor-sheen" />

        {/* Subtle Minimal Laser-Etched Edge Motif (1 of 5 unique designs per student) */}
        <CardGraffitiEdge
          graffitiId={student.graffitiId}
          seed={displayPassId}
        />

        {/* Row 1: Top Header — Official Graduation Logo + Title + Contactless & Status */}
        <div className="relative z-10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={SCHOOL_LOGO_URL}
              alt="Aligarh Public School Farewell Logo"
              className="atm-crest-size shrink-0 object-contain"
            />
            <div className="min-w-0">
              <p className="atm-school-label truncate font-semibold uppercase text-zinc-400">
                Aligarh Public School
              </p>
              <p className="font-editorial atm-farewell-title font-bold tracking-wide text-[#e5c17b]">
                Farewell ’26
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#9ca3af"
              strokeWidth="1.8"
              strokeLinecap="round"
              className="opacity-80"
            >
              <path d="M8.5 16.5a5 5 0 0 1 0-9" />
              <path d="M12 19a8.5 8.5 0 0 1 0-14" />
              <path d="M15.5 21.5a12 12 0 0 1 0-19" />
            </svg>
            <span
              className={
                student.checkedIn
                  ? 'atm-badge-valid rounded-md bg-sky-500/15 font-mono-code font-bold uppercase tracking-widest text-sky-400'
                  : student.status === 'MANUAL_REVIEW' || student.status === 'PENDING'
                  ? 'atm-badge-valid rounded-md bg-amber-500/15 font-mono-code font-bold uppercase tracking-widest text-amber-400'
                  : 'atm-badge-valid rounded-md bg-emerald-500/15 font-mono-code font-bold uppercase tracking-widest text-emerald-400'
              }
            >
              {student.checkedIn
                ? 'CHECKED IN'
                : student.status === 'MANUAL_REVIEW'
                ? 'IN REVIEW'
                : student.status === 'PENDING'
                ? 'PENDING'
                : 'VERIFIED'}
            </span>
          </div>
        </div>

        {/* Row 2: Middle — Custom Engraved Gold Medallion + Pass UID + Instant SVG Gate QR */}
        <div className="relative z-10 flex items-center justify-between gap-3 my-auto py-1">
          <div className="min-w-0 flex-1 flex flex-col justify-center gap-2 sm:gap-2.5">
            <CardEmblemSvg
              emblemId={student.emblemId}
              seed={displayPassId}
              className="atm-emblem-size shrink-0"
            />

            <div className="min-w-0">
              <p className="font-mono-code atm-micro-label uppercase text-zinc-500">
                PASS NUMBER
              </p>
              <p className="font-mono-code atm-pass-uid mt-0.5 truncate font-bold text-[#e5c17b]">
                {displayPassId}
              </p>
            </div>
          </div>

          {/* Instant Retina-Sharp SVG Gate QR */}
          <div className="atm-qr-frame shrink-0 bg-white shadow-md flex items-center justify-center">
            <QRCodeView
              value={qrPayload}
              label={`Gate Entry QR for ${displayPassId}`}
              className="h-full w-full"
            />
          </div>
        </div>

        {/* Row 3: Bottom — Cardholder + Class/Roll + Date + Micro UTR Footer */}
        <div className="relative z-10 flex flex-col gap-1.5">
          <div className="flex items-end justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="font-mono-code atm-micro-label uppercase text-zinc-500">
                CARDHOLDER
              </p>
              <p className="atm-holder-name truncate font-semibold uppercase text-white">
                {displayName}
              </p>
            </div>

            <div className="flex items-end gap-3 sm:gap-5 shrink-0 text-right">
              <div>
                <p className="font-mono-code atm-micro-label uppercase text-zinc-500">
                  CLASS / ROLL
                </p>
                <p className="font-mono-code atm-meta-val font-bold text-zinc-200 whitespace-nowrap">
                  {displayClass} · #{displayRoll}
                </p>
              </div>
              <div>
                <p className="font-mono-code atm-micro-label uppercase text-zinc-500">
                  DATE
                </p>
                <p className="font-mono-code atm-meta-val font-bold text-[#e5c17b] whitespace-nowrap">
                  19/12/26
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between font-mono-code atm-footer-micro text-zinc-500 pt-0.5">
            <span className="truncate">
              REF <span className="text-zinc-400">{displayUtr}</span>
            </span>
            <span className="shrink-0">₹{amount.toLocaleString('en-IN')} · 12TH ONLY</span>
          </div>
        </div>
      </div>
    </div>
  );
};
