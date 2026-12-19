import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RefreshCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Props {
  children: ReactNode;
  /** Optional custom fallback renderer. Receives the captured error. */
  fallback?: (error: Error, reset: () => void) => ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * App-wide React error boundary. Catches unhandled render errors so a single
 * broken page doesn't blank the whole shell. Logs to the browser console for
 * debugging and exposes a "Try again" button that resets the boundary.
 *
 * Note: error boundaries do NOT catch errors thrown in event handlers,
 * promises, or async code — those still need explicit try/catch + toast.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // eslint-disable-next-line no-console
    console.error("[ErrorBoundary] caught render error", error, info);
  }

  reset = (): void => {
    this.setState({ error: null });
  };

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (this.props.fallback) return this.props.fallback(error, this.reset);

    return (
      <div className="min-h-[100dvh] flex items-center justify-center p-6 bg-background">
        <div className="max-w-md w-full rounded-2xl border border-border bg-card p-8 shadow-sm text-center space-y-5">
          <div className="mx-auto w-12 h-12 rounded-full bg-destructive/10 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6 text-destructive" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-semibold tracking-tight">
              Something went wrong
            </h1>
            <p className="text-sm text-muted-foreground">
              The page hit an unexpected error and couldn&apos;t finish loading.
              Reloading usually fixes it, and your data is safe.
            </p>
          </div>
          <pre className="text-left text-xs bg-muted/40 rounded-md p-3 overflow-auto max-h-40 text-muted-foreground">
            {error.message || String(error)}
          </pre>
          <div className="flex gap-2 justify-center">
            <Button variant="outline" onClick={this.reset}>
              <RefreshCcw className="w-4 h-4 mr-2" />
              Try again
            </Button>
            <Button onClick={() => window.location.reload()}>
              Reload page
            </Button>
          </div>
        </div>
      </div>
    );
  }
}
