import { stored } from "./stored.js";

// Whether this browser was signed in when it last asked /me. A hint, never
// a credential: the HttpOnly session cookie decides. With it, the first
// page's reads start along with /me only when they are likely to answer,
// so the sign-in screen does not cost a /keys 401 per load (#92). Storage
// can be missing or throw (a private window, blocked site data): then there
// is no hint, and the reads wait for /me.

const hint = stored("ocra.signed-in");

export const wasSignedIn = (): boolean => hint.read() === "1";

export const rememberSignedIn = (signedIn: boolean): void => hint.write(signedIn ? "1" : null);
