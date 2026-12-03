import TriangleAlert from "lucide-react/icons/triangle-alert";
import { Component, type ReactNode } from "react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { isChunkGone, reloadForNewBuild } from "./stale-build.js";
import { PageHead } from "./ui.js";

// A page that throws: when what failed is code a deploy replaced, the tab
// loads the new build; otherwise the page says so, with what went wrong, and
// the rest of the console keeps working.

type State = { error: Error | null; reloading: boolean };

/** Keeps a page that throws from blanking the whole console. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null, reloading: false };
  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }
  componentDidCatch(error: unknown) {
    if (isChunkGone(error) && reloadForNewBuild()) this.setState({ reloading: true });
  }
  render() {
    const { error, reloading } = this.state;
    if (!error) return this.props.children;
    if (reloading) return null;
    return (
      <>
        <PageHead title="Something went wrong" standalone />
        <div className="card">
          <EmptyState
            role="alert"
            icon={TriangleAlert}
            title="This page could not be shown"
            action={
              <>
                <Button type="button" variant="outline" onClick={() => location.reload()}>
                  Reload
                </Button>
                <details className="page-error">
                  <summary>Details</summary>
                  <code>{`${error.name}: ${error.message}`}</code>
                </details>
              </>
            }
          >
            Reload to try again. The rest of the console still works.
          </EmptyState>
        </div>
      </>
    );
  }
}
