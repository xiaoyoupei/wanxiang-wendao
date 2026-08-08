import { describe, expect, it } from 'vitest'
import { nextFirstLoopPhase, normalizeHintLevel } from '../client/src/firstLoop'
import { buildFirstLoopCard, normalizeLearningEvent } from '../server/src/interaction'
import { chapterChecklist } from '../server/src/progression'
import { localeFrom, translateValue } from '../server/src/i18n'
import { loadSeason } from '../server/src/content'

describe('first learning loop', () => {
  it('enforces concept and local-test gates between phases', () => {
    expect(nextFirstLoopPhase(0, 1, { conceptPassed: false, localPassed: false })).toBe(0)
    expect(nextFirstLoopPhase(0, 1, { conceptPassed: true, localPassed: false })).toBe(1)
    expect(nextFirstLoopPhase(2, 3, { conceptPassed: true, localPassed: false })).toBe(2)
    expect(nextFirstLoopPhase(2, 3, { conceptPassed: true, localPassed: true })).toBe(3)
  })

  it('bounds restored hint levels', () => {
    expect(normalizeHintLevel(-4)).toBe(0)
    expect(normalizeHintLevel(2.8)).toBe(2)
    expect(normalizeHintLevel(99)).toBe(3)
  })
})

describe('learning interaction contracts', () => {
  it('accepts only privacy-minimal event names and metadata', () => {
    expect(normalizeLearningEvent({ eventName: 'hint_level_opened', scope: 'foundation', hintLevel: 9, durationMs: 99 })).toEqual({ eventName: 'hint_level_opened', scope: 'foundation', hintLevel: 3, durationMs: 99 })
    expect(normalizeLearningEvent({ eventName: 'raw_code_uploaded', scope: 'foundation' })).toBeNull()
  })

  it('derives a private ability card without exposing the reflection answer', () => {
    const card = buildFirstLoopCard({ hint_level: 2, passed: false, feedback: '补充返回值说明。' })
    expect(card.private).toBe(true)
    expect(card.hintLevel).toBe(2)
    expect(card.feedback).toContain('返回值')
    expect(card).not.toHaveProperty('answer')
  })
})

describe('chapter completion', () => {
  it('allows completion after explanation submission even when model reviews do not pass', () => {
    const chapter = {
      id: 'day-01', day: 1, title: '测试章节', scene: 'tavern' as const, focus: '', opening: '', objective: '', npc: '',
      hotspots: [
        { id: 'one', label: '一', kind: 'evidence' as const, x: 0, y: 0, evidence: '' },
        { id: 'two', label: '二', kind: 'clue' as const, x: 0, y: 0, evidence: '' },
      ],
      dailyTasks: [], tavernQuest: { id: '', title: '', detail: '', reward: 0 }, codeMilestone: 'load-and-deduplicate',
      decision: { prompt: '', choices: [] },
    }
    const checklist = chapterChecklist(chapter, {
      events: [{ event_key: 'hotspot:day-01:one' }, { event_key: 'hotspot:day-01:two' }, { event_key: 'choice:day-01:evidence' }],
      milestones: [{ milestone_key: 'load-and-deduplicate', server_passed: true }],
      feynman: [{ milestone_key: 'load-and-deduplicate', submitted: true, passed: false }],
      codeReviews: [{ milestone_key: 'load-and-deduplicate', passed: false }],
    })
    expect(checklist.feynmanSubmitted).toBe(true)
    expect(checklist.feynmanPassed).toBe(false)
    expect(checklist.codeReviewPassed).toBe(false)
    expect(checklist.ready).toBe(true)
  })
})

describe('bilingual contracts', () => {
  it('negotiates English without changing stable identifiers', () => {
    expect(localeFrom('en-US,en;q=0.9')).toBe('en-US')
    expect(localeFrom('zh-CN,zh;q=0.9')).toBe('zh-CN')
    expect(translateValue({ id: 'daily-investigate', title: '灵识巡查' }, 'en-US')).toEqual({ id: 'daily-investigate', title: 'Spirit investigation' })
  })

  it('loads parallel season content with identical progress keys', async () => {
    const [chinese, english] = await Promise.all([loadSeason('zh-CN'), loadSeason('en-US')])
    expect(english.title).toBe('Ledger Shadows')
    expect(english.projectId).toBe(chinese.projectId)
    expect(english.chapters.map((chapter) => chapter.id)).toEqual(chinese.chapters.map((chapter) => chapter.id))
    expect(english.chapters.map((chapter) => chapter.codeMilestone)).toEqual(chinese.chapters.map((chapter) => chapter.codeMilestone))
  })
})
