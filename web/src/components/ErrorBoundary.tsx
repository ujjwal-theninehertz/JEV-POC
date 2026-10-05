import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Component, type ReactNode } from 'react';
import { Button, Card, EmptyState } from './ui.tsx';

/** Keeps one broken page from blanking the whole app. Resets when the route changes. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }

  componentDidCatch(error: Error) {
    console.error('Page crashed:', error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <Card>
        <EmptyState
          icon={<AlertTriangle className="size-5" />}
          title="This page hit an unexpected error"
          action={
            <Button icon={<RotateCcw className="size-4" />} onClick={() => this.setState({ error: null })}>
              Try again
            </Button>
          }
        >
          <span className="font-mono text-xs break-words">{this.state.error.message}</span>
        </EmptyState>
      </Card>
    );
  }
}
