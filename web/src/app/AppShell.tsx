import { Suspense } from "react";
import { Link, Outlet, useLocation } from "react-router";

import { useSignOut } from "../auth/useSignOut";
import { useViewer } from "../auth/useViewer";
import LoadingIndicator from "../components/LoadingIndicator";
import RelayErrorBoundary from "../components/RelayErrorBoundary";

/** The member area's chrome: a top bar, and the page below it. */
export default function AppShell() {
  const { pathname } = useLocation();
  const { name, isDev } = useViewer();
  const signOut = useSignOut();

  return (
    <div className="flex min-h-dvh flex-col bg-surface text-ink">
      <header className="flex items-center gap-4 bg-brand px-4 py-3 text-white sm:px-6 print:hidden">
        <Link to="/app" className="font-title text-2xl font-bold no-underline">
          Tally
        </Link>
        <div className="ml-auto flex items-center gap-4">
          <span className="hidden sm:inline">{name}</span>
          <button
            type="button"
            onClick={signOut}
            className="cursor-pointer rounded-full border border-white/60 px-3 py-1 hover:bg-white/15"
          >
            Sign out
          </button>
        </div>
      </header>
      <main className="flex-1 px-4 py-6 sm:px-6">
        {/* canRetry: every page's query goes through useRetryableLazyLoadQuery. */}
        <RelayErrorBoundary
          resetKey={pathname}
          showDetailsByDefault={isDev}
          canRetry
        >
          <Suspense fallback={<LoadingIndicator />}>
            <Outlet />
          </Suspense>
        </RelayErrorBoundary>
      </main>
    </div>
  );
}
