import { useEffect, useState } from 'react';
import type { CodeUpdateStatus as UpdateStatus } from '../server/codeUpdateStatus';

const dateLabel = (value: string | null) => value ? new Date(value).toLocaleString('en-GB', {
  timeZone: 'Asia/Kathmandu', day: '2-digit', month: 'short', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hour12: true,
}) : 'Unknown';

export function CodeUpdateStatus() {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const refresh = async () => {
      try {
        const response = await fetch('/api/code-update', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('Code status unavailable');
        const value: UpdateStatus = await response.json();
        if (!controller.signal.aborted) setStatus(value);
      } catch {
        if (!controller.signal.aborted) setStatus(null);
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, []);
  return <div role="status" aria-label="Code update status"
    className="min-w-0 max-w-full rounded border border-slate-200 bg-slate-50 px-1.5 py-1 text-slate-600"
    style={{ fontSize: '8px', lineHeight: '12px' }}>
    {status ? <>SAVED · <b>{dateLabel(status.savedAt)} NEPAL</b></> : 'SAVED · Unknown'}
  </div>;
}
