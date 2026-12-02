import { jsPDF } from 'jspdf';
import { SCHOOL_LOGO_URL, StudentPassData } from '../components/AtmPassCard';
import { EVENT_CONFIG, PASS_AMOUNT_INR } from '../config';
import { loadImageSafe, renderAtmCardCanvas } from './exportCardPng';
import { buildPassVerifyUrl } from './passVerify';
import { renderQRToCanvas } from './qrGenerator';

function imageToDataUrl(img: HTMLImageElement): string | null {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth || 256;
  c.height = img.naturalHeight || 256;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/png');
}

function fitSingleLine(
  doc: jsPDF,
  text: string,
  maxWidthMm: number
): string {
  const clean = String(text || '').trim();
  if (!clean) return '—';
  if (doc.getTextWidth(clean) <= maxWidthMm) return clean;
  let out = clean;
  while (out.length > 1 && doc.getTextWidth(out + '…') > maxWidthMm) {
    out = out.slice(0, -1);
  }
  return out + '…';
}

async function buildEntryPassPdfDoc(
  student: StudentPassData,
  amount = PASS_AMOUNT_INR,
  supportEmail = EVENT_CONFIG.supportEmail
): Promise<{ doc: jsPDF; filename: string }> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 210;
  const pageH = 297;
  const margin = 16;
  const contentW = pageW - margin * 2;
  const issuedDate = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const [cardCanvas, logoImg] = await Promise.all([
    renderAtmCardCanvas(student, amount),
    loadImageSafe(SCHOOL_LOGO_URL),
  ]);

  // Minimal warm archival paper
  doc.setFillColor(250, 248, 243);
  doc.rect(0, 0, pageW, pageH, 'F');

  // Clean double frame
  doc.setDrawColor(28, 25, 23);
  doc.setLineWidth(0.6);
  doc.rect(8, 8, pageW - 16, pageH - 16, 'S');

  doc.setDrawColor(182, 141, 64);
  doc.setLineWidth(0.25);
  doc.rect(10, 10, pageW - 20, pageH - 20, 'S');

  // =========================================================================
  // MINIMAL INSTITUTIONAL HEADER (No event date / location clutter)
  // =========================================================================
  const headerTop = 12;
  const headerH = 28;
  doc.setFillColor(18, 18, 21);
  doc.rect(12, headerTop, pageW - 24, headerH, 'F');

  doc.setFillColor(201, 166, 93);
  doc.rect(12, headerTop + headerH, pageW - 24, 0.8, 'F');

  let titleX = margin + 1;
  if (logoImg) {
    const logoUrl = imageToDataUrl(logoImg);
    if (logoUrl) {
      doc.addImage(logoUrl, 'PNG', margin + 1, headerTop + 4.5, 19, 19);
      titleX = margin + 23;
    }
  }

  doc.setTextColor(196, 196, 204);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('ALIGARH PUBLIC SCHOOL', titleX, headerTop + 9.5);

  doc.setTextColor(229, 193, 123);
  doc.setFont('times', 'bold');
  doc.setFontSize(16.5);
  doc.text('Official Farewell Entry Pass', titleX, headerTop + 17.5);

  doc.setTextColor(161, 161, 170);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.text('CLASS XII · BATCH 2026-27', titleX, headerTop + 23);

  // Right Serial Pill
  const refBoxW = 44;
  const refBoxX = pageW - margin - refBoxW;
  doc.setDrawColor(229, 193, 123);
  doc.setLineWidth(0.3);
  doc.roundedRect(refBoxX, headerTop + 5, refBoxW, 18, 2, 2, 'S');

  doc.setTextColor(161, 161, 170);
  doc.setFont('courier', 'bold');
  doc.setFontSize(6);
  doc.text('PASS SERIAL', refBoxX + refBoxW / 2, headerTop + 10, {
    align: 'center',
  });

  doc.setTextColor(229, 193, 123);
  doc.setFont('courier', 'bold');
  doc.setFontSize(9.5);
  doc.text(student.passId, refBoxX + refBoxW / 2, headerTop + 15.8, {
    align: 'center',
  });

  doc.setTextColor(180, 180, 188);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6);
  doc.text(`Issued ${issuedDate}`, refBoxX + refBoxW / 2, headerTop + 20.5, {
    align: 'center',
  });

  // =========================================================================
  // TITLE & STATEMENT (Strictly wrapped within contentW)
  // =========================================================================
  let cursorY = headerTop + headerH + 9;

  doc.setTextColor(28, 25, 23);
  doc.setFont('times', 'bold');
  doc.setFontSize(12);
  doc.text('CERTIFICATE OF ADMISSION', pageW / 2, cursorY, {
    align: 'center',
  });

  cursorY += 5;
  doc.setTextColor(92, 83, 73);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(
    'This document certifies verified registration and authorized entry for the Class XII Farewell.',
    pageW / 2,
    cursorY,
    { align: 'center', maxWidth: contentW - 8 }
  );

  cursorY += 8;

  // =========================================================================
  // SECTION I: MINIMAL 6-ROW RECORD + SCANNABLE PROOF QR
  // =========================================================================
  const qrColW = 48;
  const gap = 6;
  const detailsColW = contentW - qrColW - gap;
  const blockTopY = cursorY;
  const blockH = 62;

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(214, 204, 186);
  doc.setLineWidth(0.35);
  doc.roundedRect(margin, blockTopY, detailsColW, blockH, 2.5, 2.5, 'FD');

  doc.setFillColor(244, 239, 230);
  doc.rect(margin + 0.2, blockTopY + 0.2, detailsColW - 0.4, 8, 'F');
  doc.setDrawColor(214, 204, 186);
  doc.line(margin, blockTopY + 8.2, margin + detailsColW, blockTopY + 8.2);

  doc.setTextColor(28, 25, 23);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.text('CANDIDATE RECORD', margin + 4, blockTopY + 5.5);

  const statusLabel = student.checkedIn
    ? 'CHECKED IN AT GATE'
    : 'VERIFIED & AUTHORIZED';

  const rows: [string, string][] = [
    ['Pass Serial', student.passId],
    ['Student Name', student.name.toUpperCase()],
    ['Class & Roll', `${student.cls.toUpperCase()}  ·  Roll #${student.roll}`],
    ['Email', student.email],
    ['Fee Paid', `INR ${amount.toLocaleString('en-IN')} · Non-Refundable`],
    ['Status', statusLabel],
  ];

  const valX = margin + 35;
  const maxValW = detailsColW - 39;
  let rowY = blockTopY + 14.5;

  rows.forEach(([label, value], idx) => {
    if (idx % 2 === 1) {
      doc.setFillColor(251, 249, 245);
      doc.rect(margin + 0.4, rowY - 4.4, detailsColW - 0.8, 7.8, 'F');
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(102, 94, 84);
    doc.text(label, margin + 4, rowY);

    doc.setFont(idx === 0 || idx === 5 ? 'courier' : 'helvetica', 'bold');
    doc.setFontSize(8.2);
    if (idx === 0) {
      doc.setTextColor(148, 102, 26);
    } else if (idx === 5) {
      doc.setTextColor(
        student.checkedIn ? 2 : 4,
        student.checkedIn ? 132 : 120,
        student.checkedIn ? 199 : 87
      );
    } else {
      doc.setTextColor(24, 24, 27);
    }

    doc.text(fitSingleLine(doc, value, maxValW), valX, rowY);

    if (idx < rows.length - 1) {
      doc.setDrawColor(236, 231, 222);
      doc.setLineWidth(0.2);
      doc.line(margin + 3, rowY + 2.6, margin + detailsColW - 3, rowY + 2.6);
    }
    rowY += 8.2;
  });

  // Right Proof QR Box
  const qrColX = margin + detailsColW + gap;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(182, 141, 64);
  doc.setLineWidth(0.4);
  doc.roundedRect(qrColX, blockTopY, qrColW, blockH, 2.5, 2.5, 'FD');

  doc.setFillColor(24, 24, 27);
  doc.rect(qrColX + 0.2, blockTopY + 0.2, qrColW - 0.4, 8, 'F');

  doc.setTextColor(229, 193, 123);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.text('VERIFICATION QR', qrColX + qrColW / 2, blockTopY + 5.5, {
    align: 'center',
  });

  const qrCanvas = document.createElement('canvas');
  const qrPayload = buildPassVerifyUrl(student.passId, student.verifyToken);
  renderQRToCanvas(qrCanvas, qrPayload, 340);

  const qrPrintSize = 36;
  doc.addImage(
    qrCanvas.toDataURL('image/png'),
    'PNG',
    qrColX + (qrColW - qrPrintSize) / 2,
    blockTopY + 11.5,
    qrPrintSize,
    qrPrintSize
  );

  doc.setTextColor(148, 102, 26);
  doc.setFont('courier', 'bold');
  doc.setFontSize(8.2);
  doc.text(student.passId, qrColX + qrColW / 2, blockTopY + 53.5, {
    align: 'center',
  });

  doc.setTextColor(102, 94, 84);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.4);
  doc.text('Scan to verify live proof', qrColX + qrColW / 2, blockTopY + 58, {
    align: 'center',
  });

  cursorY = blockTopY + blockH + 9;

  // =========================================================================
  // SECTION II: DIGITAL ENTRY CARD
  // =========================================================================
  doc.setTextColor(92, 83, 73);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.text('DIGITAL ENTRY CARD', margin, cursorY);
  cursorY += 3.5;

  if (cardCanvas) {
    const cardW = 134;
    const cardH = Number((cardW / 1.586).toFixed(2)); // ~84.49mm
    const cardX = (pageW - cardW) / 2;

    doc.setFillColor(244, 239, 230);
    doc.setDrawColor(206, 195, 175);
    doc.setLineWidth(0.35);
    doc.roundedRect(cardX - 3, cursorY - 2, cardW + 6, cardH + 4, 3.5, 3.5, 'FD');

    doc.addImage(
      cardCanvas.toDataURL('image/png'),
      'PNG',
      cardX,
      cursorY,
      cardW,
      cardH
    );
    cursorY += cardH + 9;
  }

  // =========================================================================
  // SECTION III: MINIMAL GUIDELINES + OFFICIAL SEAL (Strictly above footer)
  // =========================================================================
  const sealBoxW = 50;
  const rulesBoxW = contentW - sealBoxW - 6;
  const bottomBlockH = 34;

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(214, 204, 186);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, cursorY, rulesBoxW, bottomBlockH, 2.5, 2.5, 'FD');

  doc.setTextColor(28, 25, 23);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.text('ENTRY GUIDELINES', margin + 4.5, cursorY + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(82, 76, 69);
  const rules = [
    '1. Valid strictly for Class XII students (Batch 2026-27).',
    '2. Present this QR pass with your School ID Card at entry.',
    `3. Non-transferable · WhatsApp: ${EVENT_CONFIG.whatsappDisplay}`,
    `4. Support Email: ${supportEmail}`,
  ];
  let rY = cursorY + 11.4;
  const maxRuleW = rulesBoxW - 9;
  rules.forEach((line) => {
    doc.text(fitSingleLine(doc, line, maxRuleW), margin + 4.5, rY);
    rY += 5.2;
  });

  const sealBoxX = margin + rulesBoxW + 6;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(214, 204, 186);
  doc.setLineWidth(0.3);
  doc.roundedRect(sealBoxX, cursorY, sealBoxW, bottomBlockH, 2.5, 2.5, 'FD');

  const sealCx = sealBoxX + sealBoxW / 2;
  const sealCy = cursorY + 12.5;
  doc.setDrawColor(148, 102, 26);
  doc.setLineWidth(0.45);
  doc.circle(sealCx, sealCy, 9, 'S');
  doc.setLineWidth(0.2);
  doc.circle(sealCx, sealCy, 7.6, 'S');

  doc.setTextColor(148, 102, 26);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(4.6);
  doc.text('ALIGARH PUBLIC SCHOOL', sealCx, sealCy - 3.0, { align: 'center' });

  doc.setTextColor(4, 120, 87);
  doc.setFont('courier', 'bold');
  doc.setFontSize(6.8);
  doc.text('VERIFIED', sealCx, sealCy + 0.9, { align: 'center' });

  doc.setTextColor(148, 102, 26);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(4.6);
  doc.text('FAREWELL 2026-27', sealCx, sealCy + 4.4, { align: 'center' });

  doc.setDrawColor(160, 150, 136);
  doc.setLineWidth(0.25);
  doc.line(sealBoxX + 7, cursorY + 25.5, sealBoxX + sealBoxW - 7, cursorY + 25.5);

  doc.setTextColor(28, 25, 23);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.2);
  doc.text('Authorized Signatory', sealCx, cursorY + 29.3, { align: 'center' });
  doc.setTextColor(102, 94, 84);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.8);
  doc.text('APS Farewell Committee', sealCx, cursorY + 32.3, { align: 'center' });

  // =========================================================================
  // BOTTOM FOOTER MICRO-STRIP (Well below Section III, well inside border)
  // =========================================================================
  doc.setDrawColor(206, 195, 175);
  doc.setLineWidth(0.25);
  doc.line(margin, pageH - 18, pageW - margin, pageH - 18);

  doc.setTextColor(115, 108, 98);
  doc.setFont('courier', 'normal');
  doc.setFontSize(6.8);
  doc.text(
    fitSingleLine(
      doc,
      `APS FAREWELL 2026-27  |  REF ${student.utr}  |  VERIFIED`,
      contentW - 42
    ),
    margin,
    pageH - 13.5
  );
  doc.setFont('courier', 'bold');
  doc.setTextColor(148, 102, 26);
  doc.text(student.passId, pageW - margin, pageH - 13.5, { align: 'right' });

  const filename = `APS_Farewell_Pass_${student.passId}.pdf`;
  return { doc, filename };
}

export async function generateEntryPassPdfBase64(
  student: StudentPassData,
  amount = PASS_AMOUNT_INR,
  supportEmail = EVENT_CONFIG.supportEmail
): Promise<{ filename: string; base64: string }> {
  const { doc, filename } = await buildEntryPassPdfDoc(
    student,
    amount,
    supportEmail
  );
  const dataUri = doc.output('datauristring');
  const base64 = dataUri.split(',')[1] || '';
  return { filename, base64 };
}

export async function exportEntryPassPdf(
  student: StudentPassData,
  amount = PASS_AMOUNT_INR,
  supportEmail = EVENT_CONFIG.supportEmail,
  onSuccess?: (filename: string) => void
): Promise<void> {
  const { doc, filename } = await buildEntryPassPdfDoc(
    student,
    amount,
    supportEmail
  );
  doc.save(filename);
  if (onSuccess) onSuccess(filename);
}
