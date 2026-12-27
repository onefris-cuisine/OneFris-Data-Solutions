import React from 'react';
import { WifiOff, CloudOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useApp } from '../../context/AppContext';

export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { offlineQueue, setActiveRoute } = useApp();
  const pendingCount = offlineQueue.filter((item) => item.status === 'pending').length;

  if (isOnline && pendingCount === 0) return null;

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-xs lg:px-6 ${
        !isOnline
          ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200'
          : 'border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-200'
      }`}
      role="status"
    >
      <div className="flex items-center gap-2">
        {!isOnline ? (
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
        ) : (
          <CloudOff className="h-3.5 w-3.5 shrink-0" />
        )}
        <span>
          {!isOnline
            ? 'Offline mode — browsing cached local datasets and reports. External API sync is paused until you reconnect.'
            : `Back online — ${pendingCount} queued sync action${pendingCount === 1 ? '' : 's'} awaiting retry.`}
        </span>
      </div>
      <button
        type="button"
        onClick={() => setActiveRoute('integration-health')}
        className="font-semibold underline underline-offset-2 hover:opacity-80"
      >
        View queue
      </button>
    </div>
  );
};
