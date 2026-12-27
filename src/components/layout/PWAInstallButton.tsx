import React, { useState } from 'react';
import { Download, Share, PlusSquare, X } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { canPromptInstall, isIosSafari, isInstalled, promptInstall } = usePWAInstall();
  const [showIosGuide, setShowIosGuide] = useState(false);

  if (isInstalled || (!canPromptInstall && !isIosSafari)) {
    return null;
  }

  const handleClick = async () => {
    if (canPromptInstall) {
      await promptInstall();
    } else if (isIosSafari) {
      setShowIosGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-1.5 rounded-md border border-[#16A36A]/40 bg-[#16A36A]/10 px-2.5 py-1.5 text-xs font-medium text-[#10243A] transition-colors hover:bg-[#16A36A]/20 dark:border-[#16A36A]/50 dark:bg-[#16A36A]/15 dark:text-[#34D399]"
        title="Install OneFris DataLab as an app"
      >
        <Download className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Install App</span>
      </button>

      {showIosGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Install OneFris DataLab on iOS"
        >
          <div className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-[#10243A]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-[#10243A] dark:text-white">
                  Add to Home Screen
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  Install OneFris DataLab on your iPhone or iPad for full-screen access and offline cached workspace browsing.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ol className="mt-4 space-y-3 text-xs text-[#172B3A] dark:text-slate-200">
              <li className="flex items-center gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
                  <Share className="h-3.5 w-3.5 text-[#16A36A]" />
                </span>
                <span>Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.</span>
              </li>
              <li className="flex items-center gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
                  <PlusSquare className="h-3.5 w-3.5 text-[#16A36A]" />
                </span>
                <span>Select <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.</span>
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="mt-5 w-full rounded-md bg-[#10243A] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#193454] dark:bg-[#16A36A] dark:hover:bg-[#138A59]"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
