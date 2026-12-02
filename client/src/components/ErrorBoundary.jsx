import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('[ErrorBoundary]:', error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
    if (this.props.onReset) {
      this.props.onReset();
    } else {
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="atelier-plate p-7 sm:p-9 rounded-3xl border border-signal/35 text-center max-w-lg mx-auto my-10 space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-signal-soft text-signal flex items-center justify-center mx-auto border border-signal/30">
            <AlertCircle className="w-7 h-7" />
          </div>
          <div>
            <h3 className="font-editorial text-2xl sm:text-3xl text-ink">
              {this.props.fallbackTitle || 'Error al cargar esta sección'}
            </h3>
            <p className="text-sm text-ink-secondary mt-2">
              {this.state.error?.message || 'Error inesperado al renderizar la vista.'}
            </p>
            {this.state.error && (
              <details className="text-left text-xs bg-recessed p-3.5 mt-4 rounded-xl text-signal font-mono overflow-auto max-h-36 border border-line">
                <summary className="cursor-pointer text-ink-muted font-sans font-semibold">
                  Detalles técnicos
                </summary>
                <pre className="mt-2 whitespace-pre-wrap text-[11px] text-ink-secondary">
                  {this.state.error.stack || String(this.state.error)}
                </pre>
              </details>
            )}
          </div>
          <button
            type="button"
            onClick={this.handleReset}
            className="min-h-touch px-6 py-3 rounded-xl bg-ink text-plate font-semibold text-sm inline-flex items-center justify-center gap-2 touch-press"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Reintentar</span>
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
