import { Component, type ReactNode } from "react";

/** Last line of defence: a render crash shows a recovery screen instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="mx-auto mt-24 max-w-md rounded-2xl border border-danger-line bg-danger-soft p-6 text-sm text-fg">
        <p className="text-base font-semibold text-danger">Something went wrong</p>
        <p className="mt-2 text-muted">The page hit an unexpected error. Your catalog data is not affected.</p>
        <p className="mt-2 break-words font-mono text-2xs text-subtle">{this.state.error.message}</p>
        <div className="mt-4 flex gap-2">
          <button className="rounded-xl border border-line bg-surface px-4 py-2 font-medium" onClick={() => location.reload()}>Reload</button>
          <button className="rounded-xl border border-line bg-surface px-4 py-2 font-medium" onClick={() => { try { localStorage.removeItem("nvm.conversations.v1"); } catch { /* ignore */ } location.reload(); }}>Clear saved chats &amp; reload</button>
        </div>
      </div>
    );
  }
}
