import React, { useMemo } from 'react';
import { encodeQR } from '../utils/qrGenerator';

interface QRCodeViewProps {
  value: string;
  className?: string;
  label?: string;
}

/**
 * Synchronous, zero-flicker, retina-sharp SVG QR Code renderer.
 * Never suffers from canvas ref / AnimatePresence mount timing issues.
 */
export const QRCodeView: React.FC<QRCodeViewProps> = ({
  value,
  className = 'w-full h-full',
  label = 'QR Code',
}) => {
  const { viewBox, pathData } = useMemo(() => {
    const safeText = value || 'APS-FAREWELL-2026';
    const { size, grid } = encodeQR(safeText);
    const quiet = 2;
    const total = size + quiet * 2;
    const parts: string[] = [];

    for (let r = 0; r < size; r++) {
      let c = 0;
      while (c < size) {
        if ((grid[r][c] & 1) === 1) {
          const startC = c;
          while (c < size && (grid[r][c] & 1) === 1) {
            c++;
          }
          const runLen = c - startC;
          parts.push(`M${startC + quiet},${r + quiet}h${runLen}v1h-${runLen}z`);
        } else {
          c++;
        }
      }
    }

    return {
      viewBox: `0 0 ${total} ${total}`,
      pathData: parts.join(''),
    };
  }, [value]);

  return (
    <svg
      viewBox={viewBox}
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      className={`block select-none ${className}`}
    >
      <rect width="100%" height="100%" fill="#ffffff" />
      <path d={pathData} fill="#09090b" />
    </svg>
  );
};
