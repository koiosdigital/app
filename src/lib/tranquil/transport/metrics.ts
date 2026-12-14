// Inspect the last 100 events in the Performance panel. Never include device IDs,
// URLs, command payloads, access tokens, or coordinates in diagnostics.
export function sampleTransport(
  transport: 'cloud' | 'lan',
  stage: string,
  start: number,
  bytes = 0,
  requestId?: string,
) {
  if (!import.meta.env.DEV) return
  const name = `tranquil:${transport}:${stage}`
  if (performance.getEntriesByName(name).length >= 100) performance.clearMeasures(name)
  performance.measure(name, { start, detail: { bytes, requestId } })
}
