import React from 'react';

export interface CardEmblem {
  id: string;
  label: string;
  svgInner: string;
}

/**
 * 8 bespoke, ultra-refined brushed-gold engravings inspired by custom metal cards.
 * Clean geometric precision, balanced stroke weights, zero cluttered clipart.
 */
export const CARD_EMBLEMS: CardEmblem[] = [
  {
    id: 'monarch',
    label: 'Monarch Crest',
    svgInner: `
      <rect x="3" y="4" width="46" height="36" rx="8" stroke="url(#emblemGold)" stroke-width="1.25" stroke-opacity="0.45" fill="rgba(229,193,123,0.035)"/>
      <path d="M14 29L16 17L22.5 22.5L26 14L29.5 22.5L36 17L38 29H14Z" stroke="url(#emblemGold)" stroke-width="1.55" stroke-linejoin="round" fill="rgba(229,193,123,0.09)"/>
      <path d="M15.5 32.5H36.5" stroke="url(#emblemGold)" stroke-width="1.4" stroke-linecap="round"/>
      <circle cx="26" cy="11" r="1.4" fill="#f6e6be"/>
    `,
  },
  {
    id: 'polaris',
    label: 'Polaris Star',
    svgInner: `
      <rect x="3" y="4" width="46" height="36" rx="8" stroke="url(#emblemGold)" stroke-width="1.25" stroke-opacity="0.45" fill="rgba(229,193,123,0.035)"/>
      <circle cx="26" cy="22" r="11.5" stroke="url(#emblemGold)" stroke-width="1" stroke-opacity="0.5"/>
      <path d="M26 9.5L28.4 19.6L38.5 22L28.4 24.4L26 34.5L23.6 24.4L13.5 22L23.6 19.6L26 9.5Z" stroke="url(#emblemGold)" stroke-width="1.45" stroke-linejoin="round" fill="rgba(229,193,123,0.12)"/>
      <circle cx="26" cy="22" r="1.8" fill="#f6e6be"/>
    `,
  },
  {
    id: 'wings',
    label: 'Ascend Wings',
    svgInner: `
      <rect x="3" y="4" width="46" height="36" rx="8" stroke="url(#emblemGold)" stroke-width="1.25" stroke-opacity="0.45" fill="rgba(229,193,123,0.035)"/>
      <path d="M26 28C22 23.5 15 22 10 15C15.5 15.8 20.5 18 24.5 21" stroke="url(#emblemGold)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M26 28C30 23.5 37 22 42 15C36.5 15.8 31.5 18 27.5 21" stroke="url(#emblemGold)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M23 27.5C18.5 26.8 14.5 26.2 12.5 21.5M29 27.5C33.5 26.8 37.5 26.2 39.5 21.5" stroke="url(#emblemGold)" stroke-width="1.2" stroke-linecap="round" stroke-opacity="0.8"/>
      <path d="M26 13.5L28.8 21.5L26 30.5L23.2 21.5L26 13.5Z" stroke="url(#emblemGold)" stroke-width="1.4" fill="rgba(229,193,123,0.12)"/>
    `,
  },
  {
    id: 'prism',
    label: 'Faceted Prism',
    svgInner: `
      <rect x="3" y="4" width="46" height="36" rx="8" stroke="url(#emblemGold)" stroke-width="1.25" stroke-opacity="0.45" fill="rgba(229,193,123,0.035)"/>
      <path d="M18 12.5H34L40 20L26 33.5L12 20L18 12.5Z" stroke="url(#emblemGold)" stroke-width="1.5" stroke-linejoin="round" fill="rgba(229,193,123,0.09)"/>
      <path d="M12 20H40" stroke="url(#emblemGold)" stroke-width="1.15"/>
      <path d="M18 12.5L21 20L26 33.5L31 20L34 12.5" stroke="url(#emblemGold)" stroke-width="1.1" stroke-linejoin="round"/>
      <path d="M21 20L26 12.5L31 20" stroke="url(#emblemGold)" stroke-width="1.05" stroke-linejoin="round"/>
    `,
  },
  {
    id: 'horizon',
    label: 'Deco Horizon',
    svgInner: `
      <rect x="3" y="4" width="46" height="36" rx="8" stroke="url(#emblemGold)" stroke-width="1.25" stroke-opacity="0.45" fill="rgba(229,193,123,0.035)"/>
      <path d="M11 28.5H41" stroke="url(#emblemGold)" stroke-width="1.5" stroke-linecap="round"/>
      <path d="M16 32H36" stroke="url(#emblemGold)" stroke-width="1.05" stroke-linecap="round" stroke-opacity="0.6"/>
      <path d="M17.5 28.5A8.5 8.5 0 0 1 34.5 28.5" stroke="url(#emblemGold)" stroke-width="1.5" fill="rgba(229,193,123,0.1)"/>
      <path d="M26 10.5V16.5M16.5 14L20 17.8M35.5 14L32 17.8M12 21.5L16 23M40 21.5L36 23" stroke="url(#emblemGold)" stroke-width="1.3" stroke-linecap="round"/>
    `,
  },
  {
    id: 'laurel',
    label: 'Class Laurel',
    svgInner: `
      <rect x="3" y="4" width="46" height="36" rx="8" stroke="url(#emblemGold)" stroke-width="1.25" stroke-opacity="0.45" fill="rgba(229,193,123,0.035)"/>
      <path d="M20.5 31.5C14.5 28.5 12.5 22 15.5 15.5C16.5 13.5 18 12 19.5 11" stroke="url(#emblemGold)" stroke-width="1.45" stroke-linecap="round"/>
      <path d="M31.5 31.5C37.5 28.5 39.5 22 36.5 15.5C35.5 13.5 34 12 32.5 11" stroke="url(#emblemGold)" stroke-width="1.45" stroke-linecap="round"/>
      <path d="M14.5 23.5L11.5 21.5M15.2 18.5L12.5 16.5M17.2 28L14.5 27.5M37.5 23.5L40.5 21.5M36.8 18.5L39.5 16.5M34.8 28L37.5 27.5" stroke="url(#emblemGold)" stroke-width="1.2" stroke-linecap="round"/>
      <path d="M26 14.5L27.7 19.2L32.5 19.4L28.7 22.4L30 27L26 24.3L22 27L23.3 22.4L19.5 19.4L24.3 19.2L26 14.5Z" stroke="url(#emblemGold)" stroke-width="1.35" stroke-linejoin="round" fill="rgba(229,193,123,0.14)"/>
    `,
  },
  {
    id: 'eclipse',
    label: 'Midnight Eclipse',
    svgInner: `
      <rect x="3" y="4" width="46" height="36" rx="8" stroke="url(#emblemGold)" stroke-width="1.25" stroke-opacity="0.45" fill="rgba(229,193,123,0.035)"/>
      <path d="M28.5 11.5C22.4 12 17.5 17 17.5 23C17.5 29.2 22.5 34 28.8 34C31.5 34 34 33 36 31.3C34.8 31.7 33.5 31.9 32.1 31.9C25.9 31.9 21 26.9 21 20.8C21 17 22.8 13.7 25.7 11.7C26.6 11.5 27.5 11.4 28.5 11.5Z" stroke="url(#emblemGold)" stroke-width="1.45" stroke-linejoin="round" fill="rgba(229,193,123,0.12)"/>
      <path d="M33.5 13L34.7 16.2L37.9 17.4L34.7 18.6L33.5 21.8L32.3 18.6L29.1 17.4L32.3 16.2L33.5 13Z" fill="#f6e6be"/>
      <circle cx="38.5" cy="24.5" r="1.15" fill="#e5c17b"/>
    `,
  },
  {
    id: 'hourglass',
    label: 'Golden Hourglass',
    svgInner: `
      <rect x="3" y="4" width="46" height="36" rx="8" stroke="url(#emblemGold)" stroke-width="1.25" stroke-opacity="0.45" fill="rgba(229,193,123,0.035)"/>
      <path d="M17.5 11.5H34.5M17.5 32.5H34.5" stroke="url(#emblemGold)" stroke-width="1.6" stroke-linecap="round"/>
      <path d="M19.5 11.5V15.2C19.5 18.8 26 20.8 26 22C26 23.2 19.5 25.2 19.5 28.8V32.5" stroke="url(#emblemGold)" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M32.5 11.5V15.2C32.5 18.8 26 20.8 26 22C26 23.2 32.5 25.2 32.5 28.8V32.5" stroke="url(#emblemGold)" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M22 15.8H30L26 19.8L22 15.8Z" fill="rgba(229,193,123,0.3)"/>
      <path d="M22 30.2H30L26 26.2L22 30.2Z" fill="rgba(229,193,123,0.38)"/>
    `,
  },
];

export function pickRandomEmblemId(): string {
  const idx = Math.floor(Math.random() * CARD_EMBLEMS.length);
  return CARD_EMBLEMS[idx].id;
}

export function getEmblemById(id?: string, fallbackSeed = ''): CardEmblem {
  if (id) {
    const found = CARD_EMBLEMS.find((e) => e.id === id);
    if (found) return found;
  }
  let hash = 0;
  for (let i = 0; i < fallbackSeed.length; i++) {
    hash = (hash * 31 + fallbackSeed.charCodeAt(i)) >>> 0;
  }
  return CARD_EMBLEMS[hash % CARD_EMBLEMS.length];
}

export function buildEmblemSvgString(emblem: CardEmblem): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="112" height="92" viewBox="0 0 52 44" fill="none">
    <defs>
      <linearGradient id="emblemGold" x1="3" y1="4" x2="49" y2="40" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="#f6e6be"/>
        <stop offset="50%" stop-color="#e5c17b"/>
        <stop offset="100%" stop-color="#a87f32"/>
      </linearGradient>
    </defs>
    ${emblem.svgInner}
  </svg>`;
}

interface CardEmblemSvgProps {
  emblemId?: string;
  seed?: string;
  className?: string;
}

export const CardEmblemSvg: React.FC<CardEmblemSvgProps> = ({
  emblemId,
  seed = '',
  className = '',
}) => {
  const emblem = getEmblemById(emblemId, seed);
  return (
    <svg
      viewBox="0 0 52 44"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label={emblem.label}
      dangerouslySetInnerHTML={{
        __html: `
          <defs>
            <linearGradient id="emblemGold" x1="3" y1="4" x2="49" y2="40" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#f6e6be"/>
              <stop offset="50%" stop-color="#e5c17b"/>
              <stop offset="100%" stop-color="#a87f32"/>
            </linearGradient>
          </defs>
          ${emblem.svgInner}
        `,
      }}
    />
  );
};
