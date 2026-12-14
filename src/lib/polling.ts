export function pollDelay(interval: number, failures: number) {
  return Math.round(interval * Math.pow(2, Math.min(failures, 3)) * (0.9 + Math.random() * 0.2))
}

// Older gateways omit versions. An absent section on a new gateway has no snapshot yet.
export function changedSections(
  versions: Record<string, number> | undefined,
  seen: Partial<Record<string, number | null>>,
  fallback: boolean,
) {
  return (['patterns', 'playlists', 'schedule', 'led'] as const).filter((section) =>
    versions ? (versions[section] ?? 0) > (seen[section] ?? 0) : fallback,
  )
}

export function singleFlightPoll(fn: () => void | Promise<void>, interval: number) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let running = false
  let active = false
  let failures = 0
  const schedule = () => {
    clearTimeout(timer)
    if (active && !running) timer = setTimeout(run, pollDelay(interval, failures))
  }
  async function run() {
    if (!active || running) return
    clearTimeout(timer)
    running = true
    try {
      await fn()
      failures = 0
    } catch {
      failures++
    } finally {
      running = false
      schedule()
    }
  }
  return {
    start() {
      if (!active) {
        active = true
        schedule()
      }
    },
    stop() {
      active = false
      clearTimeout(timer)
    },
    resume() {
      active = true
      void run()
    },
  }
}
