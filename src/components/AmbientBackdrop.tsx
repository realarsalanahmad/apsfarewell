import React, { useEffect, useRef } from 'react';

interface AmbientBackdropProps {
  darkMode: boolean;
}

/**
 * Ultra-clean architectural editorial background (zero glow orbs, zero particles):
 * - Subtle top-header warm wash only
 * - Fine editorial dot-lattice masked gracefully toward the edges
 * - Crisp slowly rotating SVG geometric rings & corner drafting marks with subtle parallax
 * - Tactile archival paper / velvet micro-grain texture
 */
export const AmbientBackdrop: React.FC<AmbientBackdropProps> = ({ darkMode }) => {
  const parallaxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = parallaxRef.current;
    if (!el) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    const onMove = (e: PointerEvent) => {
      const nx = (e.clientX / window.innerWidth - 0.5) * 14;
      const ny = (e.clientY / window.innerHeight - 0.5) * 14;
      el.style.transform = `translate3d(${(-nx).toFixed(1)}px, ${(-ny).toFixed(1)}px, 0)`;
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  const strokeColor = darkMode
    ? 'rgba(229, 193, 123, 0.13)'
    : 'rgba(130, 92, 28, 0.16)';
  const subtleLineColor = darkMode
    ? 'rgba(255, 255, 255, 0.055)'
    : 'rgba(28, 25, 23, 0.075)';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      {/* 1. Soft Top-Header Warm Wash Only */}
      <div className="backdrop-top-wash absolute inset-x-0 top-0 h-[280px]" />

      {/* 2. Subtle Editorial Dot-Lattice Grid */}
      <div className="backdrop-lattice absolute inset-0" />

      {/* 3. Crisp Architectural SVG Rings & Fine Corner Hairlines with Gentle Parallax */}
      <div
        ref={parallaxRef}
        className="backdrop-svg-layer absolute inset-0 transition-transform duration-300 ease-out will-change-transform"
      >
        {/* Top-Right Geometric Crest Ring */}
        <svg
          className="backdrop-spin-slow absolute -right-28 top-14 h-[340px] w-[340px] sm:h-[460px] sm:w-[460px]"
          viewBox="0 0 400 400"
          fill="none"
        >
          <circle
            cx="200"
            cy="200"
            r="174"
            stroke={subtleLineColor}
            strokeWidth="1"
          />
          <circle
            cx="200"
            cy="200"
            r="138"
            stroke={strokeColor}
            strokeWidth="1"
            strokeDasharray="4 10"
          />
          <circle
            cx="200"
            cy="200"
            r="96"
            stroke={subtleLineColor}
            strokeWidth="0.9"
          />
          <line x1="200" y1="16" x2="200" y2="48" stroke={strokeColor} strokeWidth="1" />
          <line x1="200" y1="352" x2="200" y2="384" stroke={strokeColor} strokeWidth="1" />
          <line x1="16" y1="200" x2="48" y2="200" stroke={strokeColor} strokeWidth="1" />
          <line x1="352" y1="200" x2="384" y2="200" stroke={strokeColor} strokeWidth="1" />
        </svg>

        {/* Bottom-Left Architectural Ring & Rotated Square Frame */}
        <svg
          className="backdrop-spin-reverse absolute -bottom-32 -left-28 h-[320px] w-[320px] sm:h-[440px] sm:w-[440px]"
          viewBox="0 0 400 400"
          fill="none"
        >
          <circle
            cx="200"
            cy="200"
            r="168"
            stroke={strokeColor}
            strokeWidth="1"
            strokeDasharray="2 12"
          />
          <circle
            cx="200"
            cy="200"
            r="122"
            stroke={subtleLineColor}
            strokeWidth="1"
          />
          <rect
            x="114"
            y="114"
            width="172"
            height="172"
            transform="rotate(45 200 200)"
            stroke={subtleLineColor}
            strokeWidth="0.9"
          />
        </svg>

        {/* Crisp Editorial Corner Registration Marks */}
        <svg
          className="hidden sm:block absolute left-7 top-24 h-8 w-8"
          viewBox="0 0 32 32"
          fill="none"
        >
          <path d="M16 4V28M4 16H28" stroke={strokeColor} strokeWidth="1" />
          <circle cx="16" cy="16" r="3" stroke={strokeColor} strokeWidth="1" />
        </svg>
        <svg
          className="hidden sm:block absolute right-7 bottom-16 h-8 w-8"
          viewBox="0 0 32 32"
          fill="none"
        >
          <path d="M16 4V28M4 16H28" stroke={strokeColor} strokeWidth="1" />
          <circle cx="16" cy="16" r="3" stroke={strokeColor} strokeWidth="1" />
        </svg>
      </div>

      {/* 4. Tactile Archival Paper / Velvet Micro-Grain */}
      <div className="backdrop-grain absolute inset-0" />
    </div>
  );
};
