export type FirstLoopPhase = 0 | 1 | 2 | 3

export function nextFirstLoopPhase(current: FirstLoopPhase, target: FirstLoopPhase, state: { conceptPassed: boolean; localPassed: boolean }): FirstLoopPhase {
  if (target <= current) return target
  if (target === 1) return state.conceptPassed ? 1 : current
  if (target === 2) return current >= 1 ? 2 : current
  if (target === 3) return current >= 2 && state.localPassed ? 3 : current
  return current
}

export function normalizeHintLevel(value: unknown) {
  const numeric = Number(value)
  return Number.isFinite(numeric) ? Math.max(0, Math.min(3, Math.trunc(numeric))) : 0
}
