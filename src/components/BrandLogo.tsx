import React, { useId } from 'react';

interface BrandLogoProps {
  size?: number;
  showWordmark?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 30,
  showWordmark = true,
}) => {
  const uid = useId();
  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id={`${uid}-top`} x1="6" y1="3" x2="30" y2="18" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#93C5FD" />
            <stop offset="100%" stopColor="#3B82F6" />
          </linearGradient>
          <linearGradient id={`${uid}-left`} x1="5" y1="11" x2="18" y2="33" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#1D4ED8" />
          </linearGradient>
        </defs>
        {/* Minimal 3D Isometric Byte Cube */}
        <path d="M18 3L31 10.5L18 18L5 10.5L18 3Z" fill={`url(#${uid}-top)`} />
        <path d="M5 10.5L18 18V33L5 25.5V10.5Z" fill={`url(#${uid}-left)`} />
        <path d="M31 10.5L18 18V33L31 25.5V10.5Z" fill="#1E3A8A" />
        {/* Crisp Y-Split Groove */}
        <path
          d="M11.5 7.5L18 11.5L24.5 7.5M18 11.5V18"
          stroke="#FFFFFF"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="25.5" cy="23.5" r="2.2" fill="#93C5FD" />
      </svg>
      {showWordmark && (
        <span className="text-lg font-bold tracking-tight font-display text-slate-900 dark:text-slate-100 whitespace-nowrap">
          Your Byte
        </span>
      )}
    </span>
  );
};
