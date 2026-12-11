import { Component, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

/**
 * If a page's file can't be loaded (connection dropped, or a deploy is still finishing),
 * show a short message with a Reload button instead of a blank screen.
 */
export class PageLoadBoundary extends Component<{ children: ReactNode; resetKey?: string }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidUpdate(prev: { resetKey?: string }) {
    // Moving to another page tries again.
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-24 text-center">
        <p className="text-base font-medium">We couldn't open this page.</p>
        <p className="text-sm text-muted-foreground">Check your connection, then reload.</p>
        <Button onClick={() => window.location.reload()}>Reload</Button>
      </div>
    );
  }
}
