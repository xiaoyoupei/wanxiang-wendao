export const LEARNING_EVENT_NAMES = new Set(['task_opened', 'env_checked', 'local_failed', 'hint_level_opened', 'server_passed', 'explanation_submitted', 'first_loop_completed', 'resume_opened'])

export function normalizeLearningEvent(input: { eventName?: unknown; scope?: unknown; hintLevel?: unknown; durationMs?: unknown }) {
  const eventName = String(input.eventName || '')
  if (!LEARNING_EVENT_NAMES.has(eventName)) return null
  const scope = String(input.scope || 'unknown').replace(/[^a-z0-9:_-]/gi, '').slice(0, 80) || 'unknown'
  const hintLevel = Number.isFinite(input.hintLevel) ? Math.max(0, Math.min(3, Math.trunc(Number(input.hintLevel)))) : null
  const durationMs = Number.isFinite(input.durationMs) ? Math.max(0, Math.min(3_600_000, Number(input.durationMs))) : null
  return { eventName, scope, hintLevel, durationMs }
}

export function buildFirstLoopCard(reflection?: { hint_level?: number; passed?: number | boolean; feedback?: string; created_at?: Date | string }) {
  return {
    title: 'Python 函数与数据结构',
    capability: '能够说明函数如何接收输入、执行规则并返回结果。',
    verification: '本机 Python 试炼已通过',
    hintLevel: Number(reflection?.hint_level || 0),
    explanationQuality: reflection ? reflection.passed ? '讲解清晰' : '已完成讲解，建议继续复习' : '历史完成记录',
    feedback: reflection?.feedback || '该能力来自 1.0.0 历史修炼记录；可在后续任务中继续补充讲解证据。',
    nextAction: '调查酒馆账本，并把数据判断落到真实项目中。',
    private: true,
    completedAt: reflection?.created_at,
  }
}
