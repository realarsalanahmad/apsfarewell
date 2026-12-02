import React from 'react';

export interface CardGraffiti {
  id: string;
  label: string;
  /** CSS positioning classes on the ATM card (quiet corner/edge laser-etched placement) */
  positionClass: string;
  /** Canvas draw coordinates on 1000x630 PNG export */
  canvasRect: { x: number; y: number; w: number; h: number };
  viewBox: string;
  svgInner: string;
}

/**
 * 5 refined, sleek, street-luxe minimalist edge artworks inspired by bespoke
 * laser-etched matte black debit cards (subtle flowing contours, precision slashes,
 * calligraphic ribbons, orbital arcs, and geometric wave facets).
 */
export const CARD_GRAFFITI_LIST: CardGraffiti[] = [
  {
    id: 'topo-contour',
    label: 'Topographic Edge',
    positionClass: 'top-0 right-0 w-[34cqw] max-w-[185px]',
    canvasRect: { x: 660, y: 0, w: 340, h: 170 },
    viewBox: '0 0 220 110',
    svgInner: `
      <path d="M55 -8 C78 36, 130 22, 162 60 C182 84, 206 86, 228 74" stroke="#e5c17b" stroke-width="1.25" fill="none"/>
      <path d="M84 -8 C102 26, 144 16, 174 48 C192 67, 212 69, 228 60" stroke="#f8fafc" stroke-width="1" stroke-opacity="0.7" fill="none"/>
      <path d="M112 -8 C126 18, 158 12, 184 36 C198 50, 214 52, 228 45" stroke="#e5c17b" stroke-width="0.95" stroke-opacity="0.8" fill="none"/>
      <path d="M142 -8 C154 10, 176 8, 196 24 C208 33, 218 35, 228 30" stroke="#f8fafc" stroke-width="0.85" stroke-opacity="0.55" fill="none"/>
    `,
  },
  {
    id: 'calligraphy-ribbon',
    label: 'Ink Brush Flow',
    positionClass: 'bottom-0 left-[26%] w-[36cqw] max-w-[190px]',
    canvasRect: { x: 260, y: 500, w: 360, h: 130 },
    viewBox: '0 0 240 90',
    svgInner: `
      <path d="M8 78 C52 24, 98 86, 148 34 C180 0, 206 42, 234 18" stroke="#e5c17b" stroke-width="1.5" stroke-linecap="round" fill="none"/>
      <path d="M18 84 C60 36, 102 92, 154 44 C184 15, 208 50, 232 30" stroke="#f8fafc" stroke-width="0.95" stroke-opacity="0.65" stroke-linecap="round" fill="none"/>
      <path d="M40 44 L46 50 M46 44 L40 50" stroke="#e5c17b" stroke-width="1.15" stroke-linecap="round"/>
      <circle cx="192" cy="22" r="1.8" fill="#e5c17b"/>
    `,
  },
  {
    id: 'orbital-arcs',
    label: 'Celestial Edge Arcs',
    positionClass: 'top-0 left-[34%] w-[34cqw] max-w-[180px]',
    canvasRect: { x: 340, y: 0, w: 340, h: 145 },
    viewBox: '0 0 220 96',
    svgInner: `
      <path d="M14 -6 A102 102 0 0 0 206 -6" stroke="#e5c17b" stroke-width="1.15" stroke-dasharray="3 4" fill="none"/>
      <path d="M40 -6 A76 76 0 0 0 180 -6" stroke="#f8fafc" stroke-width="0.95" stroke-opacity="0.65" fill="none"/>
      <path d="M68 -6 A48 48 0 0 0 152 -6" stroke="#e5c17b" stroke-width="1.1" fill="none"/>
      <path d="M110 35 L112.5 41.5 L119 44 L112.5 46.5 L110 53 L107.5 46.5 L101 44 L107.5 41.5 Z" fill="#e5c17b"/>
      <circle cx="62" cy="24" r="1.5" fill="#f8fafc" opacity="0.8"/>
      <circle cx="158" cy="24" r="1.5" fill="#e5c17b"/>
    `,
  },
  {
    id: 'velocity-slashes',
    label: 'Architectural Edge Lines',
    positionClass: 'top-0 right-[18%] w-[28cqw] max-w-[155px]',
    canvasRect: { x: 540, y: 0, w: 280, h: 150 },
    viewBox: '0 0 190 105',
    svgInner: `
      <path d="M42 -6 L10 54" stroke="#e5c17b" stroke-width="1.4" stroke-linecap="round"/>
      <path d="M64 -6 L24 68" stroke="#f8fafc" stroke-width="1" stroke-opacity="0.65" stroke-linecap="round"/>
      <path d="M88 -6 L42 78" stroke="#e5c17b" stroke-width="1.2" stroke-linecap="round"/>
      <path d="M112 -6 L74 62" stroke="#f8fafc" stroke-width="0.9" stroke-opacity="0.5" stroke-linecap="round"/>
      <path d="M136 -6 L108 44" stroke="#e5c17b" stroke-width="1" stroke-opacity="0.7" stroke-linecap="round"/>
      <circle cx="58" cy="70" r="1.8" fill="#e5c17b"/>
      <circle cx="96" cy="46" r="1.3" fill="#f8fafc"/>
    `,
  },
  {
    id: 'prism-corner',
    label: 'Geometric Facet Edge',
    positionClass: 'bottom-0 right-0 w-[30cqw] max-w-[165px]',
    canvasRect: { x: 700, y: 480, w: 300, h: 150 },
    viewBox: '0 0 200 100',
    svgInner: `
      <path d="M206 18 L142 54 L168 104" stroke="#e5c17b" stroke-width="1.2" stroke-linejoin="round" fill="none"/>
      <path d="M206 42 L112 72 L126 104" stroke="#f8fafc" stroke-width="0.95" stroke-opacity="0.65" stroke-linejoin="round" fill="none"/>
      <path d="M142 54 L94 104" stroke="#e5c17b" stroke-width="0.95" stroke-opacity="0.7" fill="none"/>
      <path d="M174 36 L156 18 L138 36" stroke="#e5c17b" stroke-width="1" stroke-opacity="0.6" stroke-linejoin="round" fill="none"/>
      <circle cx="142" cy="54" r="2" fill="#e5c17b"/>
    `,
  },
];

export function pickRandomGraffitiId(): string {
  const idx = Math.floor(Math.random() * CARD_GRAFFITI_LIST.length);
  return CARD_GRAFFITI_LIST[idx].id;
}

export function getGraffitiById(
  id?: string,
  fallbackSeed = ''
): CardGraffiti {
  if (id) {
    const found = CARD_GRAFFITI_LIST.find((g) => g.id === id);
    if (found) return found;
  }
  let hash = 7;
  for (let i = 0; i < fallbackSeed.length; i++) {
    hash = (hash * 37 + fallbackSeed.charCodeAt(i)) >>> 0;
  }
  return CARD_GRAFFITI_LIST[hash % CARD_GRAFFITI_LIST.length];
}

export function buildGraffitiSvgString(graffiti: CardGraffiti): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${graffiti.canvasRect.w}" height="${graffiti.canvasRect.h}" viewBox="${graffiti.viewBox}" fill="none">
    ${graffiti.svgInner}
  </svg>`;
}

interface CardGraffitiEdgeProps {
  graffitiId?: string;
  seed?: string;
}

export const CardGraffitiEdge: React.FC<CardGraffitiEdgeProps> = ({
  graffitiId,
  seed = '',
}) => {
  const graffiti = getGraffitiById(graffitiId, seed);
  return (
    <svg
      viewBox={graffiti.viewBox}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`pointer-events-none absolute z-[2] opacity-[0.16] ${graffiti.positionClass}`}
      dangerouslySetInnerHTML={{ __html: graffiti.svgInner }}
    />
  );
};
