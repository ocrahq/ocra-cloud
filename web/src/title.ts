import { useEffect } from "react";

// The tab's title: what the page names itself, else its route's name, and the
// count of what waits on the user. A page's own name outlasts the route's,
// whichever is set last.

let route: string | undefined;
let page: string | undefined;
let count = 0;

function apply() {
  const label = page ?? route;
  const name = label ? `${label} · ocra Cloud` : "ocra Cloud";
  document.title = count > 0 ? `(${count}) ${name}` : name;
}

/** The route's name, from the shell; undefined where it has none. */
export function setRouteTitle(label: string | undefined) {
  route = label;
  apply();
}

/** What the open page is, once it knows: a pull request's or a review's name. */
export function usePageTitle(label: string | undefined) {
  useEffect(() => {
    page = label;
    apply();
    return () => {
      page = undefined;
      apply();
    };
  }, [label]);
}

/** A count of what waits on the user, shown in the tab while the page is open. */
export function useTitleCount(n: number) {
  useEffect(() => {
    count = n;
    apply();
    return () => {
      count = 0;
      apply();
    };
  }, [n]);
}
