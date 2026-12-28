const BACKOFF_MS = 1_500

function isTimeoutError(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  if (error.name === "TimeoutError" || error.name === "AbortError") return true
  const msg = error.message.toLowerCase()
  return msg.includes("timed out") || msg.includes("timeout") || msg.includes("aborted")
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function fetchOnce(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  return fetch(url, {
    ...init,
    signal: AbortSignal.timeout(timeoutMs),
  })
}

export async function fetchWithRetry(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  try {
    return await fetchOnce(url, init, timeoutMs)
  } catch (error) {
    if (!isTimeoutError(error)) throw error
    await sleep(BACKOFF_MS)
    return fetchOnce(url, init, timeoutMs)
  }
}

export async function getJson<T>(url: string, timeoutMs: number): Promise<T> {
  const response = await fetchWithRetry(
    url,
    { method: "GET", headers: { Accept: "application/json" } },
    timeoutMs,
  )
  if (!response.ok) {
    throw new Error(`${url} returned HTTP ${response.status}`)
  }
  return (await response.json()) as T
}

export async function postJson<T>(
  url: string,
  body: unknown,
  timeoutMs: number,
): Promise<T> {
  const response = await fetchWithRetry(
    url,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
    },
    timeoutMs,
  )
  if (!response.ok) {
    throw new Error(`${url} returned HTTP ${response.status}`)
  }
  const data = (await response.json()) as T & { err_msg?: unknown }
  if (typeof data.err_msg === "string" && data.err_msg.trim()) {
    throw new Error(data.err_msg.trim())
  }
  return data
}

export function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
