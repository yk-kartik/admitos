import "server-only";

export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = 15_000,
): Promise<Response> {
  const timeout = Math.max(250, Math.min(60_000, Math.floor(timeoutMs)));
  const timeoutSignal = AbortSignal.timeout(timeout);
  const signal = init.signal ? AbortSignal.any([init.signal, timeoutSignal]) : timeoutSignal;
  return fetch(input, { ...init, signal });
}
