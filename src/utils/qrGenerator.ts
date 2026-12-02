// Pure-JS ISO/IEC 18004 QR Code Generator (Byte Mode, EC-L, Versions 1-8)
// Zero external runtime network dependency, crisp high-DPI canvas rendering

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);

let x = 1;
for (let i = 0; i < 255; i++) {
  EXP[i] = x;
  LOG[x] = i;
  x <<= 1;
  if (x & 0x100) x ^= 0x11d;
}
for (let i = 255; i < 512; i++) {
  EXP[i] = EXP[i - 255];
}

const gfMul = (a: number, b: number): number =>
  a && b ? EXP[LOG[a] + LOG[b]] : 0;

function rsGenPoly(deg: number): number[] {
  let p = [1];
  for (let i = 0; i < deg; i++) {
    const next = new Array(p.length + 1).fill(0);
    for (let j = 0; j < p.length; j++) {
      next[j] ^= p[j];
      next[j + 1] ^= gfMul(p[j], EXP[i]);
    }
    p = next;
  }
  return p;
}

function rsEncode(data: Uint8Array, ecLen: number): Uint8Array {
  const gen = rsGenPoly(ecLen);
  const msg = new Uint8Array(data.length + ecLen);
  msg.set(data);
  for (let i = 0; i < data.length; i++) {
    const factor = msg[i];
    if (factor !== 0) {
      for (let j = 0; j < gen.length; j++) {
        msg[i + j] ^= gfMul(gen[j], factor);
      }
    }
  }
  return msg.slice(data.length);
}

type VersionSpec = [number, number, number, number, number[]];

const VERSIONS: VersionSpec[] = [
  [1, 19, 7, 1, []],
  [2, 34, 10, 1, [6, 18]],
  [3, 55, 15, 1, [6, 22]],
  [4, 80, 20, 1, [6, 26]],
  [5, 108, 26, 1, [6, 30]],
  [6, 136, 18, 2, [6, 34]],
  [7, 156, 20, 2, [6, 22, 38]],
  [8, 194, 24, 2, [6, 24, 42]],
];

export interface QREncodedMatrix {
  size: number;
  grid: Int8Array[];
}

export function encodeQR(text: string): QREncodedMatrix {
  const bytes = new TextEncoder().encode(text);
  const spec =
    VERSIONS.find((v) => v[1] >= bytes.length + 3) ||
    VERSIONS[VERSIONS.length - 1];
  const [ver, totalData, ecPerBlock, numBlocks, align] = spec;
  const size = ver * 4 + 17;

  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4);
  const safeBytes = bytes.slice(0, totalData - 3);
  pushBits(safeBytes.length, 8);
  for (const b of safeBytes) pushBits(b, 8);
  const maxBits = totalData * 8;
  for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  let padToggle = true;
  while (bits.length < maxBits) {
    pushBits(padToggle ? 0xec : 0x11, 8);
    padToggle = !padToggle;
  }

  const dataBytes = new Uint8Array(totalData);
  for (let i = 0; i < totalData; i++) {
    let v = 0;
    for (let b = 0; b < 8; b++) v = (v << 1) | bits[i * 8 + b];
    dataBytes[i] = v;
  }

  const blockLen = Math.floor(totalData / numBlocks);
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  for (let b = 0; b < numBlocks; b++) {
    const slice = dataBytes.slice(b * blockLen, (b + 1) * blockLen);
    dataBlocks.push(slice);
    ecBlocks.push(rsEncode(slice, ecPerBlock));
  }

  const codewords: number[] = [];
  for (let i = 0; i < blockLen; i++) {
    for (let b = 0; b < numBlocks; b++) codewords.push(dataBlocks[b][i]);
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (let b = 0; b < numBlocks; b++) codewords.push(ecBlocks[b][i]);
  }

  const grid = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
  const setFunc = (r: number, c: number, dark: boolean) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      grid[r][c] = dark ? 3 : 2;
    }
  };

  const drawFinder = (r0: number, c0: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const inside = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const dark =
          inside &&
          (r === 0 ||
            r === 6 ||
            c === 0 ||
            c === 6 ||
            (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setFunc(r0 + r, c0 + c, dark);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  for (const ar of align) {
    for (const ac of align) {
      if (
        (ar === 6 && ac === 6) ||
        (ar === 6 && ac === size - 7) ||
        (ar === size - 7 && ac === 6)
      ) {
        continue;
      }
      for (let r = -2; r <= 2; r++) {
        for (let c = -2; c <= 2; c++) {
          setFunc(ar + r, ac + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
        }
      }
    }
  }

  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  for (let i = 0; i <= 8; i++) {
    if (grid[8][i] === -1) grid[8][i] = 2;
    if (grid[i][8] === -1) grid[i][8] = 2;
  }
  for (let i = 0; i < 8; i++) {
    if (grid[8][size - 1 - i] === -1) grid[8][size - 1 - i] = 2;
    if (grid[size - 1 - i][8] === -1) grid[size - 1 - i][8] = 2;
  }
  setFunc(4 * ver + 9, 8, true);

  if (ver >= 7) {
    let rem = ver;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >> 11) * 0x1f25);
    const vBits = (ver << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const bit = ((vBits >> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunc(a, b, bit);
      setFunc(b, a, bit);
    }
  }

  const allBits: number[] = [];
  for (const cw of codewords) {
    for (let i = 7; i >= 0; i--) allBits.push((cw >> i) & 1);
  }

  let bitIdx = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = (((right + 1) >> 1) & 1) === 0;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = right - dx;
        if (grid[r][c] === -1) {
          const bit = bitIdx < allBits.length ? allBits[bitIdx++] : 0;
          grid[r][c] = bit ^ ((r + c) % 2 === 0 ? 1 : 0);
        }
      }
    }
  }

  const fmt = 0x77c4;
  for (let i = 0; i <= 5; i++) setFunc(8, i, ((fmt >> (14 - i)) & 1) === 1);
  setFunc(8, 7, ((fmt >> 8) & 1) === 1);
  setFunc(8, 8, ((fmt >> 7) & 1) === 1);
  setFunc(7, 8, ((fmt >> 6) & 1) === 1);
  for (let i = 9; i < 15; i++) setFunc(14 - i, 8, ((fmt >> (14 - i)) & 1) === 1);
  for (let i = 0; i < 8; i++) {
    setFunc(8, size - 1 - i, ((fmt >> i) & 1) === 1);
  }
  for (let i = 0; i < 7; i++) {
    setFunc(size - 1 - i, 8, ((fmt >> (14 - i)) & 1) === 1);
  }

  return { size, grid };
}

export function renderQRToCanvas(
  canvas: HTMLCanvasElement,
  text: string,
  targetPx = 220
) {
  const { size, grid } = encodeQR(text);
  const quiet = 2;
  const scale = Math.max(4, Math.floor(targetPx / (size + quiet * 2)));
  const dim = (size + quiet * 2) * scale;
  canvas.width = dim;
  canvas.height = dim;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, dim, dim);
  ctx.fillStyle = '#09090b';
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if ((grid[r][c] & 1) === 1) {
        ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
      }
    }
  }
}
