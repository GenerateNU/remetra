import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AppMessageScreen } from './AppMessageScreen';

type Props = { children: ReactNode };
type State = { error: Error | null };

/**
 * Catches a render crash anywhere below it and shows a "Try again" screen instead of closing the app.
 * Try again re-mounts the children from scratch. Errors in event handlers and promises aren't render
 * crashes, so they don't reach here.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('App crashed while rendering', error, info.componentStack);
  }

  private reset = () => this.setState({ error: null });

  render() {
    if (this.state.error) {
      return (
        <AppMessageScreen
          title="Something went wrong"
          message="Remetra hit a problem. Try again, and if it keeps happening, close and reopen the app."
          actionLabel="Try again"
          onAction={this.reset}
        />
      );
    }
    return this.props.children;
  }
}
