import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import type { Locale } from './i18n.js'

export type StoryHotspot = { id: string; label: string; kind: 'evidence' | 'clue' | 'npc'; x: number; y: number; evidence: string }
export type StoryTask = { id: string; title: string; detail: string; reward: number }
export type StoryChoice = { id: string; label: string; effect: string }
export type StoryChapter = {
  id: string
  day: number
  title: string
  scene: 'tavern' | 'workshop' | 'council'
  focus: string
  opening: string
  objective: string
  npc: string
  hotspots: StoryHotspot[]
  dailyTasks: StoryTask[]
  tavernQuest: StoryTask
  codeMilestone: string
  decision: { prompt: string; choices: StoryChoice[] }
}

type SeasonManifest = {
  id: string
  title: string
  subtitle: string
  projectId: string
  version: string
  dataset: { name: string; version: string; description: string }
  chapters: string[]
  weeklyChallenge: { id: string; title: string; summary: string; entryFunction: string; rewardTitle: string; maxScore: number }
}

const seasonRoot = new URL('../content/season-001/', import.meta.url)

async function readJson<T>(url: URL): Promise<T> {
  return JSON.parse(await readFile(url, 'utf8')) as T
}

export async function loadSeason(locale: Locale = 'zh-CN') {
  const contentRoot = locale === 'en-US' ? new URL('locales/en-US/', seasonRoot) : seasonRoot
  const manifest = await readJson<SeasonManifest>(new URL('manifest.json', contentRoot))
  const chapters = await Promise.all(manifest.chapters.map((name) => readJson<StoryChapter>(new URL(`chapters/${name}`, contentRoot))))
  return { ...manifest, chapters }
}

export async function loadDataset(name: string, locale: Locale = 'zh-CN') {
  const season = await loadSeason(locale)
  if (name !== season.dataset.name) return null
  const content = await readFile(new URL(`datasets/${name}`, seasonRoot), 'utf8')
  return { ...season.dataset, content, sha256: createHash('sha256').update(content).digest('hex') }
}

export async function loadRequirements() {
  return readFile(new URL('requirements.txt', seasonRoot), 'utf8')
}
