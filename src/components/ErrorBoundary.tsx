import React from 'react';
import { ShieldAlert } from 'lucide-react';

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="h-screen w-screen bg-[#18110e] text-[#f6e7cb] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#2f201a] border-2 border-[#d9624d] rounded-sm p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3 text-[#d9624d]">
              <ShieldAlert className="w-5 h-5 shrink-0" />
              <h1 className="font-stencil text-lg font-bold tracking-wider uppercase">System Runtime Exception</h1>
            </div>
            <p className="text-xs text-[#c6b092]">
              An unexpected error occurred while running Factory Empire.
            </p>
            <pre className="text-xs font-mono-num bg-[#18110e] border border-[#6e574e] rounded-sm p-3 overflow-x-auto text-[#f6e7cb]">
              {this.state.error.message}
            </pre>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-sm bg-[#eaa828] hover:bg-[#f2b632] text-[#24160b] font-stencil text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
