/**
 * How long a provider may take to start answering (audit C5). Long: a
 * reasoning model's whole answer can come before its headers when the
 * client does not stream. Once it starts, the answer may take its time.
 */
export const HEADERS_TIMEOUT_MS = 5 * 60_000;

/** The status of a call still being forwarded. */
export const PENDING = 0;

/** Recorded when the client went away (499) or upstream broke off (502) mid-answer. */
export const END_STATUS = { cancelled: 499, failed: 502 } as const;

/** Recorded when the provider did not start answering within HEADERS_TIMEOUT_MS. */
export const TIMED_OUT = 504;
