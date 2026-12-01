export const STREAM_HEARTBEAT_MS = 5_000;

/**
 * How long the DM send route holds its response back while the turn is prepared (connection discovery, the skill
 * hint) and the first model delta arrives. Within it, a refusal or a provider error on the first token still becomes
 * an HTTP status, which clients map to their own messages. Past it, the route starts the NDJSON stream and sends
 * heartbeats until the turn catches up, so the client's 15 s idle timer never fires on a slow start; anything that
 * fails after that arrives as an in-band `error` line. Measured from the moment the request arrived.
 */
export const PRESTREAM_WAIT_MS = 5_000;

export interface StreamHeartbeat {
  type: "heartbeat";
}

/**
 * Yields `{ type: "heartbeat" }` every `intervalMs` until `work` settles, then returns its value (or rethrows its
 * rejection unchanged). Each round races `work` against a timer and clears the timer in `finally`, so no timer outlives
 * the work.
 */
export async function* awaitWithHeartbeat<T>(
  work: Promise<T>,
  intervalMs: number = STREAM_HEARTBEAT_MS,
): AsyncGenerator<StreamHeartbeat, T> {
  const TICK = Symbol("heartbeat");
  // A rejection that lands between two rounds must not be reported as unhandled; the next race delivers it.
  work.catch(() => undefined);
  for (;;) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const winner = await Promise.race([
        work,
        new Promise<typeof TICK>((resolve) => {
          timer = setTimeout(() => resolve(TICK), intervalMs);
        }),
      ]);
      if (winner !== TICK) return winner as T;
    } finally {
      clearTimeout(timer);
    }
    yield { type: "heartbeat" };
  }
}
