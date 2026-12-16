import React, { useId } from 'react';
import type { DriveType, FileFormatCategory } from '../types/yourbyte';

export interface Icon3DProps {
  size?: number;
  className?: string;
}

/**
 * 3D Isometric Virtual RAM + NVMe Drive Icon
 */
export const Icon3DVirtualDrive: React.FC<Icon3DProps> = ({ size = 36, className = '' }) => {
  const uid = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${uid}-top`} x1="8" y1="6" x2="40" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#93C5FD" />
          <stop offset="100%" stopColor="#3B82F6" />
        </linearGradient>
        <linearGradient id={`${uid}-left`} x1="8" y1="18" x2="24" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#1E3A8A" />
        </linearGradient>
        <linearGradient id={`${uid}-right`} x1="24" y1="22" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1D4ED8" />
          <stop offset="100%" stopColor="#172554" />
        </linearGradient>
        <linearGradient id={`${uid}-base`} x1="6" y1="30" x2="42" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#475569" />
          <stop offset="100%" stopColor="#0F172A" />
        </linearGradient>
      </defs>
      {/* Shadow Base */}
      <path d="M24 44L6 34.5L24 25L42 34.5L24 44Z" fill="#0F172A" fillOpacity="0.22" />
      {/* Pedestal Plinth */}
      <path d="M24 27L8 35.5L24 43.5L40 35.5L24 27Z" fill={`url(#${uid}-base)`} />
      <path d="M8 35.5V38L24 46V43.5L8 35.5Z" fill="#1E293B" />
      <path d="M40 35.5V38L24 46V43.5L40 35.5Z" fill="#0F172A" />
      {/* Isometric Floating RAM Core Cube */}
      <path d="M24 6L39 14.5L24 23L9 14.5L24 6Z" fill={`url(#${uid}-top)`} />
      <path d="M9 14.5L24 23V38.5L9 30V14.5Z" fill={`url(#${uid}-left)`} />
      <path d="M39 14.5L24 23V38.5L39 30V14.5Z" fill={`url(#${uid}-right)`} />
      {/* Edge Highlight & Inner Circuit Bars */}
      <path d="M24 6L39 14.5L24 23L9 14.5L24 6Z" stroke="#DBEAFE" strokeOpacity="0.65" strokeWidth="1" />
      <path d="M13 20.5L20.5 24.7V27.5L13 23.3V20.5Z" fill="#BFDBFE" fillOpacity="0.85" />
      <path d="M13 26L20.5 30.2V32.8L13 28.6V26Z" fill="#60A5FA" fillOpacity="0.8" />
      <path d="M27.5 24.7L35 20.5V23.3L27.5 27.5V24.7Z" fill="#93C5FD" fillOpacity="0.65" />
    </svg>
  );
};

/**
 * 3D Isometric NVMe / SATA SSD Module Icon
 */
export const Icon3DSsdDrive: React.FC<Icon3DProps> = ({ size = 36, className = '' }) => {
  const uid = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${uid}-top`} x1="6" y1="10" x2="42" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#64748B" />
          <stop offset="100%" stopColor="#1E293B" />
        </linearGradient>
        <linearGradient id={`${uid}-chip`} x1="18" y1="14" x2="32" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34D399" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
      </defs>
      <path d="M24 41L6 31.5L24 22L42 31.5L24 41Z" fill="#0F172A" fillOpacity="0.2" />
      {/* Gold PCIe M.2 Pins */}
      <path d="M10 30L5 32.5L9.5 35L14.5 32.5L10 30Z" fill="#FACC15" />
      <path d="M14.5 32.5L9.5 35V36.8L14.5 34.3V32.5Z" fill="#CA8A04" />
      {/* SSD Sleek Slab Body */}
      <path d="M26 11L42 19.5L22 30.5L6 22L26 11Z" fill={`url(#${uid}-top)`} />
      <path d="M6 22L22 30.5V35.5L6 27V22Z" fill="#334155" />
      <path d="M42 19.5L22 30.5V35.5L42 24.5V19.5Z" fill="#0F172A" />
      {/* Copper Heatpipe Rails */}
      <path d="M23 15L35 21.5L32.5 23L20.5 16.5L23 15Z" fill="#F59E0B" />
      <path d="M18 17.8L30 24.3L27.5 25.8L15.5 19.3L18 17.8Z" fill="#D97706" />
      {/* NAND Flash Emerald Chip */}
      <path d="M25.5 13.5L33 17.5L27 20.8L19.5 16.8L25.5 13.5Z" fill={`url(#${uid}-chip)`} />
      {/* Emerald Activity Strip */}
      <path d="M25 32L39 24.3V25.8L25 33.5V32Z" fill="#34D399" />
    </svg>
  );
};

/**
 * 3D Isometric Hard Disk Drive (HDD) with Magnetic Platter & Actuator Arm
 */
export const Icon3DHddDrive: React.FC<Icon3DProps> = ({ size = 36, className = '' }) => {
  const uid = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${uid}-deck`} x1="8" y1="8" x2="40" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#94A3B8" />
          <stop offset="100%" stopColor="#334155" />
        </linearGradient>
        <linearGradient id={`${uid}-platter`} x1="14" y1="12" x2="34" y2="26" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F8FAFC" />
          <stop offset="55%" stopColor="#CBD5E1" />
          <stop offset="100%" stopColor="#64748B" />
        </linearGradient>
      </defs>
      <path d="M24 43L6 33.5L24 24L42 33.5L24 43Z" fill="#0F172A" fillOpacity="0.22" />
      {/* 3.5" Drive Chassis */}
      <path d="M24 9L41 18L24 27L7 18L24 9Z" fill={`url(#${uid}-deck)`} />
      <path d="M7 18L24 27V37L7 28V18Z" fill="#475569" />
      <path d="M41 18L24 27V37L41 28V18Z" fill="#1E293B" />
      {/* Recessed Platter Well */}
      <ellipse cx="23.5" cy="18" rx="10.5" ry="5.8" fill="#0F172A" fillOpacity="0.55" />
      {/* Brushed Magnetic Platter */}
      <ellipse cx="23.5" cy="17.5" rx="9.4" ry="5.1" fill={`url(#${uid}-platter)`} stroke="#E2E8F0" strokeWidth="0.8" />
      <ellipse cx="23.5" cy="17.5" rx="3.1" ry="1.7" fill="#334155" />
      <ellipse cx="23.5" cy="17.5" rx="1.4" ry="0.8" fill="#F8FAFC" />
      {/* Copper Actuator Arm */}
      <path d="M33.5 19.8L25.5 17.6L26.5 16.4L34.5 18.4L33.5 19.8Z" fill="#F59E0B" />
      <circle cx="34.2" cy="19.2" r="1.8" fill="#D97706" />
      {/* Front Amber Activity LED */}
      <path d="M10 24.5L21 30.3V32L10 26.2V24.5Z" fill="#FBBF24" />
    </svg>
  );
};

/**
 * 3D Isometric USB Flash Drive Icon
 */
export const Icon3DUsbFlash: React.FC<Icon3DProps> = ({ size = 36, className = '' }) => {
  const uid = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${uid}-body`} x1="14" y1="12" x2="40" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#A855F7" />
          <stop offset="100%" stopColor="#4C1D95" />
        </linearGradient>
        <linearGradient id={`${uid}-metal`} x1="6" y1="22" x2="18" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F1F5F9" />
          <stop offset="100%" stopColor="#94A3B8" />
        </linearGradient>
      </defs>
      <path d="M24 41L7 32L25 22L42 31L24 41Z" fill="#0F172A" fillOpacity="0.2" />
      {/* Metallic USB Plug Neck */}
      <path d="M15 22L22 25.8L13.5 30.5L6.5 26.7L15 22Z" fill={`url(#${uid}-metal)`} />
      <path d="M6.5 26.7L13.5 30.5V34L6.5 30.2V26.7Z" fill="#64748B" />
      <path d="M22 25.8L13.5 30.5V34L22 29.3V25.8Z" fill="#475569" />
      {/* Gold Contact Pins */}
      <path d="M13 24.4L15 25.5L11.5 27.4L9.5 26.3L13 24.4Z" fill="#FACC15" />
      <path d="M16 26L18 27.1L14.5 29L12.5 27.9L16 26Z" fill="#FACC15" />
      {/* Thumb Drive Main Housing */}
      <path d="M30 11L41 17L24 26.5L13 20.5L30 11Z" fill={`url(#${uid}-body)`} />
      <path d="M13 20.5L24 26.5V34L13 28V20.5Z" fill="#6D28D9" />
      <path d="M41 17L24 26.5V34L41 24.5V17Z" fill="#3B0764" />
      {/* Glowing Tail Ring */}
      <path d="M27.5 14.5L36 19.2L34 20.4L25.5 15.7L27.5 14.5Z" fill="#E9D5FF" fillOpacity="0.85" />
    </svg>
  );
};

export const Icon3DDriveByType: React.FC<Icon3DProps & { driveType: DriveType }> = ({
  driveType,
  size = 36,
  className = '',
}) => {
  switch (driveType) {
    case 'VIRTUAL':
      return <Icon3DVirtualDrive size={size} className={className} />;
    case 'SSD':
      return <Icon3DSsdDrive size={size} className={className} />;
    case 'HDD':
      return <Icon3DHddDrive size={size} className={className} />;
    case 'USB_FLASH':
      return <Icon3DUsbFlash size={size} className={className} />;
  }
};

/**
 * 3D Isometric Folder Icons (Downloads, Videos, Games, Archives)
 */
export const Icon3DFolder: React.FC<
  Icon3DProps & { folder: '/Downloads' | '/Videos' | '/Games' | '/Archives' }
> = ({ folder, size = 36, className = '' }) => {
  const uid = useId();
  const palette =
    folder === '/Downloads'
      ? { top: '#60A5FA', front: '#2563EB', back: '#1E40AF', accent: '#DBEAFE' }
      : folder === '/Videos'
      ? { top: '#818CF8', front: '#4F46E5', back: '#312E81', accent: '#E0E7FF' }
      : folder === '/Games'
      ? { top: '#34D399', front: '#059669', back: '#064E3B', accent: '#D1FAE5' }
      : { top: '#FBBF24', front: '#D97706', back: '#78350F', accent: '#FEF3C7' };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${uid}-front`} x1="8" y1="16" x2="38" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={palette.top} />
          <stop offset="100%" stopColor={palette.front} />
        </linearGradient>
      </defs>
      <path d="M24 43L7 34L24 25L41 34L24 43Z" fill="#0F172A" fillOpacity="0.18" />
      {/* Folder Back Plate + Tab */}
      <path d="M11 11L19 15.2L22 13L38 21.5V34L11 19.5V11Z" fill={palette.back} />
      {/* Crisp Document Sheet Inside */}
      <path d="M14 14L35 25V29L14 18V14Z" fill="#FFFFFF" fillOpacity="0.92" />
      {/* Folder Front Extruded Flap */}
      <path d="M8 17L36 31.8V41L8 26.2V17Z" fill={`url(#${uid}-front)`} />
      <path d="M36 31.8L41 29.2V38.4L36 41V31.8Z" fill={palette.back} />
      {/* 3D Emblem */}
      {folder === '/Downloads' && (
        <path d="M20 27.5V32.5L17.5 31.2L22 36L26.5 35.8L24 34.5V29.5L20 27.5Z" fill={palette.accent} />
      )}
      {folder === '/Videos' && (
        <path d="M19 26.5L27 32.5L19 34.5V26.5Z" fill={palette.accent} />
      )}
      {folder === '/Games' && (
        <path d="M18 28L25 31.7V35.2L18 31.5V28ZM26 30.5L29 32.1V34.5L26 32.9V30.5Z" fill={palette.accent} />
      )}
      {folder === '/Archives' && (
        <path d="M18 26.5L26 30.7V32.7L18 28.5V26.5ZM18 30.5L26 34.7V36.7L18 32.5V30.5Z" fill={palette.accent} />
      )}
    </svg>
  );
};

/**
 * 3D Isometric Universal File Format Icon
 */
export const Icon3DFileFormat: React.FC<Icon3DProps & { category: FileFormatCategory }> = ({
  category,
  size = 34,
  className = '',
}) => {
  const uid = useId();
  const colors: Record<FileFormatCategory, { top: string; side: string; badge: string }> = {
    'Disk Image': { top: '#60A5FA', side: '#1D4ED8', badge: '#DBEAFE' },
    Video: { top: '#818CF8', side: '#4338CA', badge: '#E0E7FF' },
    Audio: { top: '#F472B6', side: '#BE185D', badge: '#FCE7F3' },
    Image: { top: '#2DD4BF', side: '#0F766E', badge: '#CCFBF1' },
    Code: { top: '#38BDF8', side: '#0369A1', badge: '#E0F2FE' },
    Document: { top: '#94A3B8', side: '#334155', badge: '#F1F5F9' },
    Archive: { top: '#FBBF24', side: '#B45309', badge: '#FEF3C7' },
    'Game Asset': { top: '#34D399', side: '#047857', badge: '#D1FAE5' },
    'AI / Model': { top: '#C084FC', side: '#6D28D9', badge: '#F3E8FF' },
    Binary: { top: '#64748B', side: '#1E293B', badge: '#E2E8F0' },
  };
  const pal = colors[category] ?? colors.Binary;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${uid}-face`} x1="10" y1="8" x2="36" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={pal.top} />
          <stop offset="100%" stopColor={pal.side} />
        </linearGradient>
      </defs>
      <path d="M24 43L9 35L24 27L39 35L24 43Z" fill="#0F172A" fillOpacity="0.16" />
      {/* Isometric 3D Slab Document */}
      <path d="M23 7L36 14L24 20.5L11 13.5L23 7Z" fill={pal.badge} />
      <path d="M11 13.5L24 20.5V40L11 33V13.5Z" fill={`url(#${uid}-face)`} />
      <path d="M36 14L24 20.5V40L36 33.5V14Z" fill={pal.side} />
      {/* 3D Category Glyph on Front Face */}
      {category === 'Disk Image' && (
        <ellipse cx="17.5" cy="26.5" rx="3.8" ry="4.5" stroke={pal.badge} strokeWidth="2" />
      )}
      {category === 'Video' && <path d="M15 22.5L21 27.5L15 30.5V22.5Z" fill={pal.badge} />}
      {category === 'Audio' && (
        <path d="M15 29V23L20 25.5V31.5" stroke={pal.badge} strokeWidth="2" strokeLinecap="round" />
      )}
      {category === 'Image' && (
        <path d="M13.5 29L16.5 25L18.5 27.5L21 26L21.5 31L13.5 29Z" fill={pal.badge} />
      )}
      {(category === 'Code' || category === 'AI / Model') && (
        <path
          d="M15 24.5L13 26.5L15 29.5M19.5 26.5L21.5 29.5L19.5 31.5"
          stroke={pal.badge}
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      )}
      {(category === 'Document' || category === 'Binary') && (
        <path
          d="M14 23L21 26.7M14 27L21 30.7M14 31L19 33.6"
          stroke={pal.badge}
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      )}
      {(category === 'Archive' || category === 'Game Asset') && (
        <path d="M14.5 23L20.5 26.2V31.5L14.5 28.3V23Z" fill={pal.badge} />
      )}
    </svg>
  );
};

/**
 * 3D Isometric Cube Icon for 3D Stage & Pipeline Headers
 */
export const Icon3DCubeStage: React.FC<Icon3DProps> = ({ size = 30, className = '' }) => {
  const uid = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${uid}-t`} x1="8" y1="4" x2="32" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#93C5FD" />
          <stop offset="100%" stopColor="#3B82F6" />
        </linearGradient>
      </defs>
      <path d="M20 4L34 12L20 20L6 12L20 4Z" fill={`url(#${uid}-t)`} />
      <path d="M6 12L20 20V36L6 28V12Z" fill="#2563EB" />
      <path d="M34 12L20 20V36L34 28V12Z" fill="#1E3A8A" />
      <path d="M20 11L26 14.5L20 18L14 14.5L20 11Z" fill="#EFF6FF" fillOpacity="0.85" />
    </svg>
  );
};

/**
 * 3D Isometric Throughput / Transfer Pipeline Icon
 */
export const Icon3DPipelineStream: React.FC<Icon3DProps> = ({ size = 30, className = '' }) => {
  const uid = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${uid}-a`} x1="4" y1="8" x2="36" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34D399" />
          <stop offset="100%" stopColor="#2563EB" />
        </linearGradient>
      </defs>
      <path d="M20 6L35 14.5L20 23L5 14.5L20 6Z" fill={`url(#${uid}-a)`} />
      <path d="M5 19.5L20 28L35 19.5L35 23L20 31.5L5 23V19.5Z" fill="#3B82F6" />
      <path d="M5 25.5L20 34L35 25.5V29L20 37.5L5 29V25.5Z" fill="#1E3A8A" />
    </svg>
  );
};
