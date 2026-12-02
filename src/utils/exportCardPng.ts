import { SCHOOL_LOGO_URL, StudentPassData } from '../components/AtmPassCard';
import { renderQRToCanvas } from './qrGenerator';
import { buildEmblemSvgString, getEmblemById } from './cardEmblems';
import { buildGraffitiSvgString, getGraffitiById } from './cardGraffiti';
import { PASS_AMOUNT_INR } from '../config';
import { buildPassVerifyUrl } from './passVerify';

export function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function renderAtmCardCanvas(
  student: StudentPassData,
  amount = PASS_AMOUNT_INR
): Promise<HTMLCanvasElement | null> {
  const canvas = document.createElement('canvas');
  // Strict 1.586:1 ISO/IEC 7810 ID-1 aspect ratio (1000 x 630)
  const W = 1000;
  const H = 630;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const emblem = getEmblemById(student.emblemId, student.passId);
  const graffiti = getGraffitiById(student.graffitiId, student.passId);

  const [logoImg, emblemImg, graffitiImg] = await Promise.all([
    loadImageSafe(SCHOOL_LOGO_URL),
    loadImageSafe(
      `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
        buildEmblemSvgString(emblem)
      )}`
    ),
    loadImageSafe(
      `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
        buildGraffitiSvgString(graffiti)
      )}`
    ),
  ]);

  // Seamless Velvet-Matte Base
  ctx.fillStyle = '#121215';
  ctx.fillRect(0, 0, W, H);

  const g1 = ctx.createRadialGradient(
    W * 0.15,
    H * 0.1,
    10,
    W * 0.15,
    H * 0.1,
    540
  );
  g1.addColorStop(0, 'rgba(255, 255, 255, 0.06)');
  g1.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, W, H);

  const g2 = ctx.createRadialGradient(
    W * 0.88,
    H * 0.85,
    10,
    W * 0.88,
    H * 0.85,
    440
  );
  g2.addColorStop(0, 'rgba(229, 193, 123, 0.09)');
  g2.addColorStop(1, 'rgba(229, 193, 123, 0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, W, H);

  // Subtle Minimal Edge Graffiti (low opacity matching live card)
  if (graffitiImg) {
    ctx.save();
    ctx.globalAlpha = 0.16;
    const { x, y, w, h } = graffiti.canvasRect;
    ctx.drawImage(graffitiImg, x, y, w, h);
    ctx.restore();
  }

  // Subtle inner card border
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, W - 2, H - 2);

  // Top Left: Official Logo + School & Farewell Title
  const textStartX = logoImg ? 132 : 56;
  if (logoImg) {
    ctx.drawImage(logoImg, 54, 46, 68, 68);
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = '#9ca3af';
  ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('ALIGARH PUBLIC SCHOOL', textStartX, 72);

  ctx.fillStyle = '#e5c17b';
  ctx.font = 'bold 40px "Cormorant Garamond", Georgia, serif';
  ctx.fillText('Farewell ’26', textStartX, 118);

  // Top Right: Live Status
  ctx.fillStyle = student.checkedIn
    ? '#38bdf8'
    : student.status === 'MANUAL_REVIEW' || student.status === 'PENDING'
    ? '#fbbf24'
    : '#34d399';
  ctx.font = 'bold 18px "Space Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(
    student.checkedIn
      ? 'CHECKED IN'
      : student.status === 'MANUAL_REVIEW'
      ? 'IN REVIEW'
      : student.status === 'PENDING'
      ? 'PENDING'
      : 'VERIFIED PASS',
    W - 56,
    80
  );

  // Custom Gold-Engraved Card Medallion
  if (emblemImg) {
    ctx.drawImage(emblemImg, 54, 168, 108, 92);
  }

  // Pass Number
  ctx.textAlign = 'left';
  ctx.fillStyle = '#71717a';
  ctx.font = '600 16px "Space Mono", monospace';
  ctx.fillText('PASS NUMBER', 56, 310);
  ctx.fillStyle = '#e5c17b';
  ctx.font = 'bold 36px "Space Mono", monospace';
  ctx.fillText(student.passId, 56, 358);

  // Right Side: Crisp White QR Box
  const qrCanvas = document.createElement('canvas');
  const payload = buildPassVerifyUrl(student.passId, student.verifyToken);
  renderQRToCanvas(qrCanvas, payload, 240);

  const qrSize = 212;
  const qrX = W - qrSize - 56;
  const qrY = 158;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(qrX - 14, qrY - 14, qrSize + 28, qrSize + 28, 18);
  ctx.fill();
  ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize);

  // Bottom Cardholder Row
  ctx.fillStyle = '#71717a';
  ctx.font = '600 15px "Space Mono", monospace';
  ctx.fillText('CARDHOLDER', 56, 474);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 32px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(student.name.toUpperCase().slice(0, 26), 56, 516);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#71717a';
  ctx.font = '600 14px "Space Mono", monospace';
  ctx.fillText('CLASS / ROLL', W - 220, 474);
  ctx.fillStyle = '#e4e4e7';
  ctx.font = 'bold 24px "Space Mono", monospace';
  ctx.fillText(`${student.cls.toUpperCase()} · #${student.roll}`, W - 220, 514);

  ctx.fillStyle = '#71717a';
  ctx.font = '600 14px "Space Mono", monospace';
  ctx.fillText('DATE', W - 56, 474);
  ctx.fillStyle = '#e5c17b';
  ctx.font = 'bold 24px "Space Mono", monospace';
  ctx.fillText('19/12/26', W - 56, 514);

  // Footer Micro Line
  ctx.textAlign = 'left';
  ctx.fillStyle = '#71717a';
  ctx.font = '500 15px "Space Mono", monospace';
  ctx.fillText(`REF ${student.utr}`, 56, 582);
  ctx.textAlign = 'right';
  ctx.fillText(`₹${amount.toLocaleString('en-IN')} · 12TH ONLY`, W - 56, 582);

  return canvas;
}

export async function renderAtmCardBase64(
  student: StudentPassData,
  amount = PASS_AMOUNT_INR
): Promise<{ filename: string; base64: string } | null> {
  const canvas = await renderAtmCardCanvas(student, amount);
  if (!canvas) return null;
  const dataUrl = canvas.toDataURL('image/png');
  const base64 = dataUrl.split(',')[1] || '';
  if (!base64) return null;
  return {
    filename: `APS_Farewell_Card_${student.passId}.png`,
    base64,
  };
}

export async function exportAtmCardPng(
  student: StudentPassData,
  amount = PASS_AMOUNT_INR,
  onSuccess?: (filename: string) => void
) {
  const canvas = await renderAtmCardCanvas(student, amount);
  if (!canvas) return;
  const filename = `APS_Farewell_Card_${student.passId}.png`;
  const a = document.createElement('a');
  a.download = filename;
  a.href = canvas.toDataURL('image/png');
  a.click();
  if (onSuccess) onSuccess(filename);
}
