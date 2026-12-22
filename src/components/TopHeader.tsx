import React from 'react';
import { Download, Menu, Upload } from 'lucide-react';

interface TopHeaderProps {
  breadcrumbLabel: string;
  onOpenMobileNav: () => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  onUploadFiles: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onOpenStageModal: () => void;
}

export const TopHeader: React.FC<TopHeaderProps> = ({
  breadcrumbLabel,
  onOpenMobileNav,
  fileInputRef,
  onUploadFiles,
  onOpenStageModal,
}) => {
  return (
    <header className="h-14 px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-8 sticky top-0 z-20">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          className="lg:hidden p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
          aria-label="Open menu"
        >
          <Menu className="w-4 h-4" />
        </button>
        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap font-medium">
            {breadcrumbLabel.startsWith('Pipeline') ? 'Pipeline & Cache' : 'Virtual Drive'}
          </span>
          <span className="text-slate-400">/</span>
          <span className="font-mono font-medium text-slate-900 dark:text-slate-100 truncate">
            {breadcrumbLabel.startsWith('Pipeline') ? 'Storage Telemetry' : breadcrumbLabel}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          onChange={onUploadFiles}
          className="hidden"
          aria-label="Upload file to virtual drive"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="hidden sm:inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 transition-colors"
        >
          <Upload className="w-3.5 h-3.5" />
          Stage Local File
        </button>
        <button
          type="button"
          onClick={onOpenStageModal}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0 transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          Stage Download
        </button>
      </div>
    </header>
  );
};
