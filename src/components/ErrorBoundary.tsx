import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';

interface ErrorBoundaryProps {
  readonly children: ReactNode;
}

interface ErrorBoundaryState {
  readonly hasError: boolean;
  readonly errorMessage: string;
  readonly errorStack: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    errorStack: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Unexpected rendering error.',
      errorStack: error.stack ?? '',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('LeadTrack ErrorBoundary caught:', error, info);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '2rem',
            backgroundColor: '#f8fafc',
            fontFamily: 'Inter, system-ui, sans-serif',
          }}
        >
          <div
            style={{
              maxWidth: '40rem',
              width: '100%',
              backgroundColor: '#ffffff',
              border: '1px solid #fecaca',
              borderRadius: '1rem',
              padding: '1.5rem',
              boxShadow: '0 10px 25px -10px rgb(23 37 84 / 0.14)',
            }}
          >
            <h1 style={{ margin: '0 0 0.5rem', color: '#dc2626', fontSize: '1.25rem' }}>
              Something went wrong rendering this dashboard
            </h1>
            <p style={{ margin: '0 0 1rem', color: '#334155', fontSize: '0.9rem' }}>
              {this.state.errorMessage}
            </p>
            {this.state.errorStack && (
              <pre
                style={{
                  backgroundColor: '#f1f5f9',
                  padding: '0.75rem',
                  borderRadius: '0.5rem',
                  fontSize: '0.72rem',
                  overflowX: 'auto',
                  color: '#1e293b',
                  maxHeight: '14rem',
                }}
              >
                {this.state.errorStack}
              </pre>
            )}
            <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem' }}>
              <button
                type="button"
                onClick={() => window.location.reload()}
                style={{
                  padding: '0.55rem 1rem',
                  backgroundColor: '#2563eb',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '0.5rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Reload Page
              </button>
              <button
                type="button"
                onClick={() => {
                  window.localStorage.clear();
                  window.location.href = '/login';
                }}
                style={{
                  padding: '0.55rem 1rem',
                  backgroundColor: '#f1f5f9',
                  color: '#1e293b',
                  border: '1px solid #cbd5e1',
                  borderRadius: '0.5rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Reset Session &amp; Sign In
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
