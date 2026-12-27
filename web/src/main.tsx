import { StrictMode, Suspense, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { completeAgents } from "./agent-prefs.js";
import { ApiError, api, type Me, prefetch } from "./api.js";
import { cacheFor, clearCache } from "./cache.js";
import { Footer, TopBar } from "./chrome.js";
import { useInstance } from "./instance.js";
import { lazyPage } from "./lazy-page.js";
import { ErrorBoundary } from "./page-error.js";
import { PrefsProvider } from "./prefs.js";
import { prepareWith, searchParam, usePath } from "./router.js";
import { loadLikelyPages, matchRoute, prefetchRoute } from "./routes.js";
import { Frame, routeTitle } from "./shell.js";
import { useShip } from "./ship/state.js";
import { rememberSignedIn, wasSignedIn } from "./signed-in.js";
import { SignIn } from "./signin.js";
import { reloadOnMissingChunks } from "./stale-build.js";
import { followTheme } from "./theme.js";
import { setRouteTitle } from "./title.js";
import { ToastProvider } from "./toast.js";
import { LoadError, Loading, NotFound, useLoad } from "./ui.js";
import "./styles.css";

const Privacy = lazyPage(() => import("./pages/Privacy.js"), "Privacy");
const Demo = lazyPage(() => import("./pages/Demo.js"), "Demo");
const EvidenceDemo = lazyPage(() => import("./demo/evidence.js"), "EvidenceDemo");
const Setup = lazyPage(() => import("./setup/Setup.js"), "Setup");

async function loadSession(): Promise<Me | null> {
  let me: Me;
  try {
    me = await api<Me>("/me");
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    rememberSignedIn(false);
    void clearCache();
    return null;
  }
  rememberSignedIn(true);
  await cacheFor(me.login);
  return me;
}

function App() {
  const path = usePath();
  const publicPage = path === "/demo" || path === "/privacy";
  const evidence = path === "/demo" && searchParam("view") === "evidence";
  useEffect(() => {
    // With /me, not after it, in a browser that was signed in: the first
    // page's reads are already on their way.
    if (wasSignedIn()) {
      const found = matchRoute(location.pathname);
      for (const load of found?.route.loads ?? []) load().catch(() => {});
      for (const read of found?.route.reads?.(found.params) ?? []) prefetch(read);
    }
  }, []);
  const { data: me, error, reload } = useLoad(loadSession);
  useEffect(() => {
    if (!me) return;
    prepareWith((to, intent) => prefetchRoute(to, me, intent));
    // A shared demo or policy link may be the whole visit.
    if (publicPage) return;
    let active = true;
    const idle = window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 1000));
    idle(() => {
      if (active) loadLikelyPages(me);
    });
    return () => {
      active = false;
    };
  }, [me, publicPage]);
  // A self-hosted server nobody can sign in to yet opens on its settings page.
  const instance = useInstance();
  const setupNeeded = instance === undefined ? undefined : instance?.needed === true;
  const found = matchRoute(path, me ?? undefined);
  const { ship } = useShip(!publicPage && !!me?.autoReview);
  useEffect(() => {
    setRouteTitle(
      evidence
        ? "Review decisions"
        : path === "/demo"
          ? "Live demo"
          : me
            ? routeTitle(found?.route, ship)
            : undefined,
    );
  }, [evidence, found?.route, me, path, ship]);

  if (path === "/demo") {
    return (
      <>
        <TopBar me={me ?? null} />
        <main className="content solo demo-solo">
          <Suspense fallback={<Loading what={evidence ? "review decisions" : "the live demo"} />}>
            {evidence ? <EvidenceDemo /> : <Demo signedIn={Boolean(me)} />}
          </Suspense>
        </main>
        <Footer />
      </>
    );
  }
  if (path === "/privacy") {
    return (
      <>
        <TopBar me={me ?? null} />
        <main className="content solo">
          <Suspense fallback={<Loading what="the data policy" />}>
            <Privacy />
          </Suspense>
        </main>
        <Footer />
      </>
    );
  }
  if (path === "/setup" || (me === null && setupNeeded)) {
    return (
      <>
        <TopBar me={me ?? null} />
        <main className="content solo">
          <Suspense fallback={<Loading what="the settings" />}>
            <Setup />
          </Suspense>
        </main>
        <Footer />
      </>
    );
  }
  if (error)
    return (
      <>
        <TopBar me={null} />
        <main className="content solo">
          <LoadError what="your session" error={error} retry={reload} />
        </main>
        <Footer />
      </>
    );
  if (me === undefined || (me === null && setupNeeded === undefined)) return <TopBar me={null} />;
  const next = location.pathname + location.search + location.hash;
  if (me === null)
    return (
      <>
        <TopBar me={null} />
        <SignIn next={next === "/" ? undefined : next} />
        <Footer />
      </>
    );
  return (
    <Frame me={me} route={found?.route} path={path}>
      <PrefsProvider clean={completeAgents} idle={!found?.route.prefs}>
        <ErrorBoundary key={path}>
          <Suspense fallback={<Loading what="the page" />}>
            {found ? found.route.page(me, found.params) : <NotFound />}
          </Suspense>
        </ErrorBoundary>
      </PrefsProvider>
    </Frame>
  );
}

followTheme();
reloadOnMissingChunks();
const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <ToastProvider>
        <App />
      </ToastProvider>
    </StrictMode>,
  );
}
