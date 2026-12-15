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
        <div className="h-screen w-screen bg-[#101419] text-[#E5E9EC] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#1D252D] border border-[#C46F65] rounded-sm p-6 space-y-4">
            <div className="flex items-center gap-3 text-[#C46F65]">
              <ShieldAlert className="w-5 h-5 shrink-0" />
              <h1 className="font-tech text-lg font-semibold">System Runtime Exception</h1>
            </div>
            <p className="text-xs text-[#9BA6AF]">
              An unexpected error occurred while running Factory Empire.
            </p>
            <pre className="text-xs font-mono-num bg-[#101419] border border-[#35414B] rounded-sm p-3 overflow-x-auto text-[#E5E9EC]">
              {this.state.error.message}
            </pre>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-sm bg-[#86B88A] hover:bg-[#78A987] text-[#101419] text-xs font-semibold cursor-pointer"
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
