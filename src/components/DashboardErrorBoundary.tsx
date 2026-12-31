import React from 'react';
import { recordDashboardError } from '../services/dashboardRecovery';

interface RecoveryProps {
  children: React.ReactNode;
  resetKey?: string;
}
interface RecoveryState { failed: boolean; recovering: boolean }

export class DashboardErrorBoundary extends React.Component<RecoveryProps, RecoveryState> {
  // This project does not include @types/react; type the inherited members used here.
  declare props: RecoveryProps;
  declare setState: (state: Partial<RecoveryState>) => void;
  state = { failed: false, recovering: false };
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private lastAutomaticRecovery = -Infinity;

  constructor(props: RecoveryProps) { super(props); }

  static getDerivedStateFromError() { return { failed: true, recovering: false }; }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    recordDashboardError(error, info.componentStack ?? undefined);
    // One automatic attempt per minute. A persistent error keeps a usable fallback.
    if (Date.now() - this.lastAutomaticRecovery >= 60_000) {
      this.lastAutomaticRecovery = Date.now();
      this.setState({ recovering: true });
      this.retryTimer = setTimeout(this.restore, 1000);
    }
  }

  componentDidUpdate(previous: Readonly<{ children: React.ReactNode; resetKey?: string }>) {
    if (previous.resetKey !== this.props.resetKey && this.state.failed) this.restore();
  }

  componentWillUnmount() { clearTimeout(this.retryTimer); }

  private restore = () => {
    clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
    this.setState({ failed: false, recovering: false });
  };

  render() {
    if (!this.state.failed) return this.props.children;
    return <div className="flex min-h-[240px] flex-1 items-center justify-center bg-slate-100 p-6">
      <section role="alert" className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-lg font-bold text-slate-900">Dashboard interrupted</h1>
        <p className="mt-2 text-sm text-slate-600">{this.state.recovering
          ? 'Restoring the dashboard…'
          : 'The dashboard could not display. Restore it to continue, or reload the page if this keeps happening.'}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={this.restore} className="rounded-md bg-indigo-600 px-3 py-2 text-sm font-semibold text-white">Restore dashboard</button>
          <button type="button" onClick={() => window.location.reload()} className="rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700">Reload page</button>
        </div>
      </section>
    </div>;
  }
}
