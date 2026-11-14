import { useEffect, useState } from 'react';
import { t } from '../strings';

export function Loading() {
  return <p className="status" role="status">{t.loading}</p>;
}

export function EmptyState({ text = t.noData }: { text?: string }) {
  return <p className="status">{text}</p>;
}

export function ErrorState({ onRetry }: { onRetry?: () => void }) {
  return (
    <div className="status" role="alert">
      <p>{t.loadError}</p>
      {onRetry && <button type="button" className="chip chip-lg" onClick={onRetry}>{t.retry}</button>}
    </div>
  );
}

/** Shown when the data on screen is not fresh: upstream was unreachable or the phone is offline. */
export function StaleNotice({ stale, fetchedAt }: { stale: boolean; fetchedAt?: string }) {
  if (!stale || !fetchedAt) return null;
  const when = new Date(fetchedAt).toLocaleString('ka-GE', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tbilisi',
  });
  return <p className="stale-notice">{t.lastUpdate}: {when}</p>;
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

export function OfflineBadge() {
  return useOnline() ? null : <span className="badge-offline">{t.offline}</span>;
}
