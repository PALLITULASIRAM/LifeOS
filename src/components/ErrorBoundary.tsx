import { Component, type ReactNode } from 'react';

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-light-bg px-4 dark:bg-navy-950">
          <div className="card max-w-md p-8 text-center">
            <h1 className="text-xl font-extrabold">Something went wrong</h1>
            <p className="mt-2 text-sm text-slate-500 dark:text-ink-muted">
              The app hit an unexpected error. Reloading the page usually fixes it.
            </p>
            <button onClick={() => window.location.reload()} className="btn-primary mt-6">Reload</button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
