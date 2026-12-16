import React from 'react';
import { motion } from 'motion/react';
import { Check, Copy, Moon, Sun, X } from 'lucide-react';
import type { AppRoute } from '../types/yourbyte';
import { BrandLogo } from './BrandLogo';
import {
  type Icon3DProps,
  Icon3DPipelineStream,
  Icon3DVirtualDrive,
} from './Vector3DIcons';

export type OsMountMode = 'windows' | 'unix';

interface SidebarNavProps {
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
  osMode: OsMountMode;
  onOsModeChange: (mode: OsMountMode) => void;
  darkMode: boolean;
  onToggleDark: () => void;
  mobileNavOpen: boolean;
  onCloseMobileNav: () => void;
  browserDownloadPath: string;
  copiedPath: boolean;
  onCopyDownloadPath: () => void;
}

const NAV_ITEMS: Array<{
  route: AppRoute;
  label: string;
  icon: React.FC<Icon3DProps>;
}> = [
  { route: '/', label: 'Virtual Drive', icon: Icon3DVirtualDrive },
  { route: '/pipeline', label: 'Pipeline & Cache', icon: Icon3DPipelineStream },
];

export const SidebarNav: React.FC<SidebarNavProps> = ({
  route,
  onNavigate,
  osMode,
  onOsModeChange,
  darkMode,
  onToggleDark,
  mobileNavOpen,
  onCloseMobileNav,
  browserDownloadPath,
  copiedPath,
  onCopyDownloadPath,
}) => {
  return (
    <aside
      className={`${
        mobileNavOpen ? 'fixed inset-y-0 left-0 z-40 flex shadow-xl lg:shadow-none' : 'hidden lg:flex'
      } w-64 shrink-0 flex-col justify-between bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800`}
    >
      <div>
        <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/');
            }}
            className="shrink-0"
          >
            <BrandLogo size={26} />
          </a>
          <button
            type="button"
            onClick={onCloseMobileNav}
            className="lg:hidden p-1.5 rounded text-slate-500 hover:text-slate-900 dark:hover:text-slate-100"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 border-b border-slate-200 dark:border-slate-800">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
            Virtual Drive Mount
          </p>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md">
            {(
              [
                { id: 'windows', label: 'Y:\\ WinFsp' },
                { id: 'unix', label: '~/ FUSE' },
              ] as const
            ).map((opt) => {
              const active = osMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onOsModeChange(opt.id)}
                  className={`relative px-2 py-1.5 text-xs font-mono rounded transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-slate-900 dark:text-slate-100 font-medium'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="os-mount-indicator"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 bg-white dark:bg-slate-900 rounded shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <nav className="p-3 space-y-1" aria-label="Primary">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = route === item.route;
            return (
              <a
                key={item.route}
                href={item.route}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(item.route);
                }}
                className={`relative w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'text-blue-700 dark:text-blue-300'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="sidebar-active-route"
                    transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                    className="absolute inset-0 rounded-md bg-blue-50 dark:bg-blue-950/60"
                  />
                )}
                <Icon size={20} className="relative z-10" />
                <span className="relative z-10">{item.label}</span>
              </a>
            );
          })}
        </nav>
      </div>

      <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
        <button
          type="button"
          onClick={onCopyDownloadPath}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
        >
          <span className="font-mono truncate">
            {copiedPath ? 'Copied to clipboard' : `Copy ${browserDownloadPath}`}
          </span>
          {copiedPath ? (
            <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          ) : (
            <Copy className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          )}
        </button>

        <button
          type="button"
          onClick={onToggleDark}
          className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium rounded-md text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
        >
          <span>{darkMode ? 'Dark Surface' : 'Light Surface'}</span>
          {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>
      </div>
    </aside>
  );
};
