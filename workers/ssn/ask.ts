/** A request with a time limit. AbortSignal.timeout would do, but its timer outlives the answer and keeps a campus from sleeping. */
export async function ask(stub: DurableObjectStub, url: string, patience: number, init?: RequestInit) {
  const limit = new AbortController()
  const timer = setTimeout(() => limit.abort(), patience)
  try {
    const response = await stub.fetch(url, { ...init, signal: limit.signal })
    return { ok: response.ok, status: response.status, body: await response.text() }
  } finally {
    clearTimeout(timer)
  }
}
