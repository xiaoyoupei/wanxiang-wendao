import { createHash, randomUUID } from 'node:crypto'
import Fastify from 'fastify'
import cors from '@fastify/cors'
import jwt from '@fastify/jwt'
import argon2 from 'argon2'
import { Server } from 'socket.io'
import { createDatabase } from './database.js'
import { rankedChallenges, runProjectPython, runRankedPython } from './executor.js'
import { loadDataset, loadRequirements, loadSeason } from './content.js'
import { streamCodeReview, streamDialogue, streamFeynmanReview, streamTutorHint } from './llm.js'
import { DAILY_TASKS, chapterChecklist, milestoneByKey, objectiveFor, publicMilestones } from './progression.js'
import { buildFirstLoopCard, normalizeLearningEvent } from './interaction.js'
import { serverConfig } from './config.js'
import { localeFrom, translate, translateValue, type Locale } from './i18n.js'

const { host, port, databaseUrl, jwtSecret } = serverConfig

const app = Fastify({ logger: true })
const db = createDatabase(databaseUrl)
const banned = serverConfig.bannedWords.split(',').map((word) => word.trim()).filter(Boolean)
const recentChat = new Map<string, number[]>()
await app.register(cors, { origin: true })
await app.register(jwt, { secret: jwtSecret })
app.addHook('onSend', async (request, reply, payload) => {
  const locale = localeFrom(request.headers['accept-language'])
  if (locale === 'zh-CN' || typeof payload !== 'string' || !String(reply.getHeader('content-type') || '').includes('json')) return payload
  try { return JSON.stringify(translateValue(JSON.parse(payload), locale)) } catch { return payload }
})
await db.ensureProjectTables()
await db.ensureStoryTables()
await db.ensureLearningTables()
const season = await loadSeason()

type AuthPayload = { sub: string; username: string; role: string }
const usernamePattern = /^[\p{L}\p{N}_-]{3,24}$/u
const journeyRewards: Record<string, { score: number; stones: number }> = {
  foundation: { score: 20, stones: 8 },
  normalize: { score: 30, stones: 12 },
  summary: { score: 35, stones: 15 },
  feature: { score: 45, stones: 20 },
}
const journeyOrder = Object.keys(journeyRewards)
const projectIds = new Set(['python-data-insight', 'digit-classifier', 'rag-assistant'])
function cleanMessage(input: string) {
  const value = input.trim().slice(0, 400)
  if (!value || banned.some((word) => value.includes(word))) return ''
  return value
}
function rateAllowed(userId: string) {
  const now = Date.now()
  const recent = (recentChat.get(userId) || []).filter((time) => now - time < 10_000)
  if (recent.length >= 5) return false
  recent.push(now); recentChat.set(userId, recent); return true
}
async function responseFor(user: { id: string; username: string; role: string }) {
  const player = await db.player(user.id)
  if (!player) throw new Error('Player profile missing')
  return { token: app.jwt.sign({ sub: user.id, username: user.username, role: user.role } satisfies AuthPayload), player: { id: user.id, name: player.display_name, realm: player.realm, score: player.score, stones: player.stones, x: player.x, y: player.y } }
}

function authenticatedUser(authorization?: string) {
  const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : ''
  if (!token) return null
  try { return app.jwt.verify<AuthPayload>(token) } catch { return null }
}

async function firstLoopState(userId: string) {
  const [steps, reflection] = await Promise.all([db.journeySteps(userId), db.journeyReflection(userId, 'foundation')])
  const completed = steps.includes('foundation')
  return {
    completed,
    card: completed ? buildFirstLoopCard(reflection) : null,
  }
}

async function reviewFoundationExplanation(answer: string, locale: Locale) {
  let passed = false
  let feedback = ''
  try {
    for await (const event of streamFeynmanReview({ locale,
      milestoneTitle: translate('凝气成形：函数与平均值', locale),
      contract: translate('实现一个接收数值列表并返回平均值的 Python 函数。', locale),
      expected: translate('能够说明输入、求和、数量和返回值之间的关系。', locale),
      answer,
    })) {
      if (event.event === 'token' && event.content) feedback += event.content
      if (event.event === 'done') {
        passed = Boolean(event.passed)
        feedback = event.feedback || feedback
      }
    }
  } catch { /* A model outage must not block the first learning loop. */ }
  return {
    passed,
    feedback: feedback.trim() || '讲解已归档。下一次可以再补充函数的输入、处理规则和返回值如何对应。',
  }
}
function isModerator(user: AuthPayload | null): user is AuthPayload {
  return Boolean(user && (user.role === 'gm' || user.role === 'admin'))
}

app.get('/api/health', async () => ({ ok: true, version: '1.0.0', minClientVersion: '1.0.0', world: '万象宗 · 外门', host, online: io.engine.clientsCount }))
app.get('/api/config', async () => ({ version: '1.0.0', minClientVersion: '1.0.0', features: { authoritativeMilestones: true, aiTutor: true, chapterObjectives: true } }))
app.post<{ Body: { username?: string; password?: string } }>('/api/auth/register', async (request, reply) => {
  const username = request.body.username?.trim() || ''
  const password = request.body.password || ''
  if (!usernamePattern.test(username) || password.length < 8 || password.length > 128) return reply.code(400).send({ error: '用户名需为 3-24 位字符；密码至少 8 位。' })
  if (await db.findUser(username)) return reply.code(409).send({ error: '该道号已被占用。' })
  const user = { id: randomUUID(), username, role: 'player' }
  await db.createUser(user.id, user.username, await argon2.hash(password))
  return responseFor(user)
})
app.post<{ Body: { username?: string; password?: string } }>('/api/auth/login', async (request, reply) => {
  const user = await db.findUser(request.body.username?.trim() || '')
  if (!user || !(await argon2.verify(user.password_hash, request.body.password || ''))) return reply.code(401).send({ error: '道号或口令不正确。' })
  return responseFor(user)
})
app.get('/api/journey', async (request, reply) => {
  const user = authenticatedUser(request.headers.authorization)
  if (!user) return reply.code(401).send({ error: '认证失效，请重新登录。' })
  return { steps: await db.journeySteps(user.sub) }
})
app.get('/api/onboarding/first-loop', async (request, reply) => {
  const user = authenticatedUser(request.headers.authorization)
  if (!user) return reply.code(401).send({ error: '认证失效，请重新登录。' })
  return firstLoopState(user.sub)
})
app.post<{ Body: { explanation?: string; hintLevel?: number; durationMs?: number; localPassed?: boolean } }>('/api/onboarding/first-loop/complete', async (request, reply) => {
  const user = authenticatedUser(request.headers.authorization)
  if (!user) return reply.code(401).send({ error: '认证失效，请重新登录。' })
  const explanation = String(request.body.explanation || '').trim().slice(0, 4000)
  if (!request.body.localPassed) return reply.code(409).send({ error: '请先通过本机 Python 试炼。' })
  if (explanation.length < 12) return reply.code(400).send({ error: '请先写下你的实现思路。' })
  const hintLevel = Math.max(0, Math.min(3, Math.trunc(Number(request.body.hintLevel) || 0)))
  const durationMs = Number.isFinite(request.body.durationMs) ? Math.max(0, Math.min(3_600_000, Number(request.body.durationMs))) : null
  const review = await reviewFoundationExplanation(explanation, localeFrom(request.headers['accept-language']))
  await db.recordJourneyReflection(user.sub, 'foundation', explanation, hintLevel, durationMs, review.passed, review.feedback)
  const reward = journeyRewards.foundation
  const isNew = await db.completeJourneyStep(user.sub, 'foundation', reward.score, reward.stones)
  await db.saveLearningProgress(user.sub, 'data-python', 5)
  await db.recordLearningEvent(user.sub, 'first_loop_completed', 'foundation', hintLevel, durationMs)
  return { ...(await firstLoopState(user.sub)), isNew, reward: isNew ? reward : { score: 0, stones: 0 }, player: await db.player(user.sub) }
})
app.post<{ Body: { eventName?: string; scope?: string; hintLevel?: number; durationMs?: number } }>('/api/learning-events', async (request, reply) => {
  const user = authenticatedUser(request.headers.authorization)
  if (!user) return reply.code(401).send({ error: '认证失效，请重新登录。' })
  const event = normalizeLearningEvent(request.body)
  if (!event) return reply.code(400).send({ error: '学习事件无效。' })
  await db.recordLearningEvent(user.sub, event.eventName, event.scope, event.hintLevel, event.durationMs)
  return { ok: true }
})
app.get('/api/learning/progress', async (request, reply) => {
  const user = authenticatedUser(request.headers.authorization)
  if (!user) return reply.code(401).send({ error: '认证失效，请重新登录。' })
  return { progress: await db.learningProgress(user.sub) }
})
app.post<{ Params: { conceptId: string }; Body: { stage?: number } }>('/api/learning/progress/:conceptId', async (request, reply) => {
  const user = authenticatedUser(request.headers.authorization)
  if (!user) return reply.code(401).send({ error: '认证失效，请重新登录。' })
  const conceptId = String(request.params.conceptId || '').trim().slice(0, 120)
  const stage = Math.max(0, Math.min(5, Math.trunc(Number(request.body.stage) || 0)))
  if (!conceptId) return reply.code(400).send({ error: '功法节点不能为空。' })
  return { progress: await db.saveLearningProgress(user.sub, conceptId, stage) }
})
app.get('/api/season/current', async (request) => {
  const localizedSeason = await loadSeason(localeFrom(request.headers['accept-language']))
  return {
  id: localizedSeason.id,
  title: localizedSeason.title,
  subtitle: localizedSeason.subtitle,
  version: localizedSeason.version,
  projectId: localizedSeason.projectId,
  dataset: localizedSeason.dataset,
  weeklyChallenge: localizedSeason.weeklyChallenge,
  milestones: publicMilestones(),
  dailyTasks: DAILY_TASKS,
  chapters: localizedSeason.chapters,
}})
app.get('/api/season/requirements', async (request, reply) => {
  if (!authenticatedUser(request.headers.authorization)) return reply.code(401).send({ error: '认证失效，请重新登录。' })
  return { projectId: season.projectId, content: await loadRequirements() }
})
app.get<{ Params: { name: string } }>('/api/season/datasets/:name', async (request, reply) => {
  if (!authenticatedUser(request.headers.authorization)) return reply.code(401).send({ error: '认证失效，请重新登录。' })
  const dataset = await loadDataset(request.params.name, localeFrom(request.headers['accept-language']))
  if (!dataset) return reply.code(404).send({ error: '数据集不存在。' })
  return dataset
})
async function storyResponse(userId: string, locale: Locale = 'zh-CN') {
  const state = await db.storyState(userId, season.id)
  const chapterNumber = Number(state.progress?.current_day || 1)
  const contentSeason = locale === 'en-US' ? await loadSeason(locale) : season
  const chapter = contentSeason.chapters.find((item) => item.day === chapterNumber) || contentSeason.chapters[0]
  const checklist = chapterChecklist(chapter, state)
  const objective = state.progress?.completed
    ? { kind: 'season-complete', title: '第一季调查完成', detail: '所有证据与项目里程碑均已归档。', sceneId: 'council', action: '查看卷宗', progress: 1, total: 1 }
    : objectiveFor(chapter, state)
  return { ...state, currentChapter: chapterNumber, checklist, objective, dailyTasks: DAILY_TASKS }
}

app.get('/api/season/progress', async (request, reply) => {
  const user = authenticatedUser(request.headers.authorization)
  if (!user) return reply.code(401).send({ error: '认证失效，请重新登录。' })
  return storyResponse(user.sub, localeFrom(request.headers['accept-language']))
})
function chapterFor(day: number) {
  return season.chapters.find((chapter) => chapter.day === day) || season.chapters[0]
}
app.post<{ Body: { eventKey?: string; payload?: unknown } }>('/api/season/events', async (request, reply) => {
  const user = authenticatedUser(request.headers.authorization)
  if (!user) return reply.code(401).send({ error: '认证失效，请重新登录。' })
  const eventKey = String(request.body.eventKey || '').slice(0, 120)
  if (!eventKey) return reply.code(400).send({ error: '事件标识不能为空。' })
  const state = await db.storyState(user.sub, season.id)
  if (state.progress?.completed) return reply.code(409).send({ error: '第一季已经结案，卷宗事件不可再修改。' })
  const dayMatch = eventKey.match(/^(?:hotspot|choice|chapter):day-(\d{2})/)
  const day = dayMatch ? Number(dayMatch[1]) : Number(state.progress?.current_day || 1)
  if (day !== Number(state.progress?.current_day || 1)) return reply.code(409).send({ error: '只能推进当前章节。' })
  const chapter = chapterFor(day)
  const allowed = eventKey.startsWith(`hotspot:day-${String(day).padStart(2, '0')}:`) && chapter.hotspots.some((item) => eventKey.endsWith(item.id))
    || eventKey.startsWith(`choice:day-${String(day).padStart(2, '0')}:`) && chapter.decision.choices.some((item) => eventKey.endsWith(item.id))
  if (!allowed) return reply.code(400).send({ error: '无效的剧情事件。' })
  if (eventKey.startsWith('choice:') && !chapterChecklist(chapter, state).evidenceReady) return reply.code(409).send({ error: '请先收集两条可核验证据，再作出剧情选择。' })
  const isNew = await db.recordStoryEvent(user.sub, season.id, eventKey, request.body.payload || {})
  if (eventKey.startsWith('hotspot:')) await db.completeDailyTask(user.sub, 'daily-investigate', 4)
  if (eventKey.startsWith('choice:')) {
    const choice = chapter.decision.choices.find((item) => eventKey.endsWith(item.id))
    const npc = choice?.id.includes('keeper') ? 'su-yan' : choice?.id.includes('novice') || choice?.id.includes('protect') ? 'gu-qinghe' : choice?.id.includes('deal') ? 'lu-jingchen' : chapter.npc
    if (npc && isNew) await db.changeNpcRelation(user.sub, npc, 1)
  }
  const nextState = await db.storyState(user.sub, season.id)
  const status = chapterChecklist(chapter, nextState)
  if (status.evidenceReady && status.choiceDone) await db.recordStoryEvent(user.sub, season.id, `sidequest:${chapter.id}:complete`, {}, 0, chapter.tavernQuest.reward)
  return { isNew, state: await storyResponse(user.sub, localeFrom(request.headers['accept-language'])), player: await db.player(user.sub) }
})
app.post<{ Params: { taskId: string } }>('/api/season/daily/:taskId/complete', async (request, reply) => {
  const user = authenticatedUser(request.headers.authorization)
  if (!user) return reply.code(401).send({ error: '认证失效，请重新登录。' })
  return reply.code(410).send({ error: '每日修炼由真实行为自动完成，不能手动领取。' })
})
app.post<{ Params: { chapterId: string } }>('/api/season/chapters/:chapterId/complete', async (request, reply) => {
  const user = authenticatedUser(request.headers.authorization)
  if (!user) return reply.code(401).send({ error: '认证失效，请重新登录。' })
  const state = await db.storyState(user.sub, season.id)
  const chapterNumber = Number(state.progress?.current_day || 1)
  const chapter = chapterFor(chapterNumber)
  if (chapter.id !== request.params.chapterId) return reply.code(409).send({ error: '只能提交当前章节。' })
  const checklist = chapterChecklist(chapter, state)
  if (!checklist.ready) return reply.code(409).send({ error: '结案条件尚未满足。', checklist, objective: objectiveFor(chapter, state) })
  const isNew = await db.completeStoryChapter(user.sub, season.id, chapter.id, Math.min(5, chapterNumber + 1), chapterNumber === 5, 25 + chapterNumber * 5, 10 + chapterNumber * 2)
  return { isNew, state: await storyResponse(user.sub, localeFrom(request.headers['accept-language'])), player: await db.player(user.sub) }
})
app.post<{ Body: { chapterId?: string; npcId?: string; choice?: string; knownEvidence?: string[] } }>('/api/season/dialogue', async (request, reply) => {
  const user = authenticatedUser(request.headers.authorization)
  if (!user) return reply.code(401).send({ error: '认证失效，请重新登录。' })
  const chapter = season.chapters.find((item) => item.id === request.body.chapterId)
  if (!chapter) return reply.code(404).send({ error: '章节不存在。' })
  const state = await db.storyState(user.sub, season.id)
  const npcNames: Record<string, string> = { 'su-yan': '掌柜苏砚', 'wen-qiu': '执事闻秋', 'gu-qinghe': '顾青禾', 'lu-jingchen': '陆惊尘', 'elder-xuan': '玄衡长老', 'duel-guide': '论剑引路人', 'warehouse-guard': '仓库守卫', 'tavern-guest': '行脚客', 'plaza-disciple': '外门弟子', 'workshop-disciple': '同修弟子', 'library-disciple': '温故弟子', 'duel-spectator': '论剑观众', 'weekly-spectator': '周赛记录官', 'council-guard': '议事守卫' }
  const npcId = request.body.npcId && npcNames[request.body.npcId] ? request.body.npcId : chapter.npc
  const relation = state.relations.find((item) => item.npc_id === npcId)?.relation_level || 0
  const locale = localeFrom(request.headers['accept-language'])
  const dialogueRequest = {
    locale,
    day: chapter.day,
    scene: chapter.scene,
    chapterTitle: translate(chapter.title, locale),
    chapterFocus: translate(chapter.focus, locale),
    objective: translate(chapter.objective, locale),
    npcName: translate(npcNames[npcId] || npcId, locale),
    opening: translate(chapter.opening, locale),
    choice: translate(String(request.body.choice || '继续调查'), locale),
    knownEvidence: Array.isArray(request.body.knownEvidence) ? request.body.knownEvidence.slice(-6) : [],
    recentEvents: state.events.slice(-8).map((item) => item.event_key),
    relationshipLevel: Number(relation),
  }
  await db.completeDailyTask(user.sub, 'daily-dialogue', 3)
  reply.hijack()
  reply.raw.writeHead(200, {
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'Content-Type': 'text/event-stream; charset=utf-8',
    'X-Accel-Buffering': 'no',
  })
  try {
    for await (const event of streamDialogue(dialogueRequest)) {
      if (reply.raw.destroyed) break
      reply.raw.write(`data: ${JSON.stringify(event)}\n\n`)
    }
  } finally {
    if (!reply.raw.destroyed) reply.raw.end()
  }
})
app.post<{ Params: { step: string } }>('/api/journey/:step/complete', async (request, reply) => {
  const user = authenticatedUser(request.headers.authorization)
  if (!user) return reply.code(401).send({ error: '认证失效，请重新登录。' })
  const reward = journeyRewards[request.params.step]
  if (!reward) return reply.code(404).send({ error: '未知修炼节点。' })
  if (request.params.step === 'foundation' && !(await db.journeyReflection(user.sub, 'foundation'))) return reply.code(409).send({ error: '请先完成首次试炼并提交讲解。' })
  const index = journeyOrder.indexOf(request.params.step)
  const completed = await db.journeySteps(user.sub)
  if (index > 0 && !completed.includes(journeyOrder[index - 1])) return reply.code(409).send({ error: '请先完成前一式修炼。' })
  const isNew = await db.completeJourneyStep(user.sub, request.params.step, reward.score, reward.stones)
  const player = await db.player(user.sub)
  return { steps: await db.journeySteps(user.sub), isNew, reward: isNew ? reward : { score: 0, stones: 0 }, player }
})
app.get<{ Params: { projectId: string } }>('/api/projects/:projectId/progress', async (request, reply) => {
  const user = authenticatedUser(request.headers.authorization)
  if (!user) return reply.code(401).send({ error: '认证失效，请重新登录。' })
  if (!projectIds.has(request.params.projectId)) return reply.code(404).send({ error: '项目不存在。' })
  return {
    progress: (await db.projectProgress(user.sub, request.params.projectId))[0] || { project_id: request.params.projectId, stage: 0, tests_passed: 0, last_passed: false, last_run_at: null },
    milestones: await db.milestoneProgress(user.sub, request.params.projectId),
    feynman: await db.feynmanProgress(user.sub, request.params.projectId),
    codeReviews: await db.codeReviewProgress(user.sub, request.params.projectId),
    definitions: publicMilestones(),
  }
})
app.post<{ Params: { projectId: string }; Body: { runKind?: string; passed?: boolean; output?: string; durationMs?: number; milestoneKey?: string } }>('/api/projects/:projectId/runs', async (request, reply) => {
  const user = authenticatedUser(request.headers.authorization)
  if (!user) return reply.code(401).send({ error: '认证失效，请重新登录。' })
  if (!projectIds.has(request.params.projectId)) return reply.code(404).send({ error: '项目不存在。' })
  const runKind = request.body.runKind === 'test' ? 'test' : request.body.runKind === 'entry' ? 'entry' : null
  if (!runKind) return reply.code(400).send({ error: '运行类型无效。' })
  const output = String(request.body.output || '').slice(0, 16000)
  const passed = Boolean(request.body.passed)
  const milestoneKey = String(request.body.milestoneKey || '').slice(0, 80)
  const durationMs = Number.isFinite(request.body.durationMs) ? Math.max(0, Math.min(600_000, Number(request.body.durationMs))) : null
  await db.recordProjectRun(user.sub, request.params.projectId, runKind, passed, output, durationMs, milestoneKey || undefined)
  return { localPassed: passed, authoritative: false, progress: (await db.projectProgress(user.sub, request.params.projectId))[0], milestones: await db.milestoneProgress(user.sub, request.params.projectId) }
})
app.post<{ Params: { projectId: string; milestoneKey: string }; Body: { code?: string } }>('/api/projects/:projectId/milestones/:milestoneKey/verify', async (request, reply) => {
  const user = authenticatedUser(request.headers.authorization)
  if (!user) return reply.code(401).send({ error: '认证失效，请重新登录。' })
  if (!projectIds.has(request.params.projectId)) return reply.code(404).send({ error: '项目不存在。' })
  const milestone = milestoneByKey(request.params.milestoneKey)
  if (!milestone) return reply.code(404).send({ error: '里程碑不存在。' })
  const state = await db.storyState(user.sub, season.id)
  const chapter = chapterFor(Number(state.progress?.current_day || 1))
  if (chapter.codeMilestone !== milestone.key) return reply.code(409).send({ error: '请先完成当前章节里程碑。', objective: objectiveFor(chapter, state) })
  const code = String(request.body.code || '')
  if (!code || code.length > 60_000) return reply.code(400).send({ error: '代码不能为空且不能超过 60000 字符。' })
  const execution = await runProjectPython(code, milestone.harness)
  const { verificationToken: _verificationToken, ...rawPublicExecution } = execution
  const publicExecution = { ...rawPublicExecution, stdout: execution.verificationToken ? rawPublicExecution.stdout.split(`:${execution.verificationToken}`).join('') : rawPublicExecution.stdout }
  if (/Cannot connect to the Docker daemon|pull access denied|Unable to find image/i.test(execution.stderr)) return reply.code(503).send({ error: '项目复验容器尚未就绪，请先构建并启动 executor 镜像。', execution: publicExecution })
  const passed = execution.ok && Boolean(execution.verificationToken) && execution.stdout.includes(`WENDAO_MILESTONE_PASS:${execution.verificationToken}`)
  await db.recordMilestoneVerification(user.sub, request.params.projectId, milestone.key, passed, execution.stderr || execution.stdout)
  if (passed) await db.completeDailyTask(user.sub, 'daily-verify', 6)
  return { passed, execution: publicExecution, milestone: { ...milestone, harness: undefined }, state: await storyResponse(user.sub, localeFrom(request.headers['accept-language'])), player: await db.player(user.sub) }
})
app.post<{ Params: { projectId: string; milestoneKey: string }; Body: { codeExcerpt?: string; error?: string; question?: string; conversation?: Array<{ role?: string; content?: string }>; stream?: boolean } }>('/api/projects/:projectId/milestones/:milestoneKey/hint', async (request, reply) => {
  const user = authenticatedUser(request.headers.authorization)
  if (!user) return reply.code(401).send({ error: '认证失效，请重新登录。' })
  const milestone = milestoneByKey(request.params.milestoneKey)
  if (!milestone || request.params.projectId !== season.projectId) return reply.code(404).send({ error: '里程碑不存在。' })
  const locale = localeFrom(request.headers['accept-language'])
  const tutorRequest = {
    locale,
    milestoneTitle: translate(milestone.title, locale),
    contract: translate(milestone.contract, locale),
    expected: translate(milestone.expected, locale),
    codeExcerpt: String(request.body.codeExcerpt || '').slice(0, 5000),
    error: String(request.body.error || '').slice(0, 3000),
    question: String(request.body.question || '请讲解当前步骤的起点和需要验证的条件。').slice(0, 1200),
    conversation: Array.isArray(request.body.conversation) ? request.body.conversation.filter((item) => (item?.role === 'user' || item?.role === 'assistant') && typeof item.content === 'string').slice(-12).map((item) => ({ role: item.role as 'user' | 'assistant', content: item.content!.slice(0, 1600) })) : [],
    fixedHint: translate(milestone.hints[0], locale),
  }
  reply.hijack()
  reply.raw.writeHead(200, {
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'Content-Type': 'text/event-stream; charset=utf-8',
    'X-Accel-Buffering': 'no',
  })
  try {
    for await (const event of streamTutorHint(tutorRequest)) {
      if (reply.raw.destroyed) break
      reply.raw.write(`data: ${JSON.stringify(event)}\n\n`)
    }
  } finally {
    if (!reply.raw.destroyed) reply.raw.end()
  }
})
app.post<{ Params: { projectId: string; milestoneKey: string }; Body: { code?: string } }>('/api/projects/:projectId/milestones/:milestoneKey/review', async (request, reply) => {
  const user = authenticatedUser(request.headers.authorization)
  if (!user) return reply.code(401).send({ error: '认证失效，请重新登录。' })
  if (!projectIds.has(request.params.projectId)) return reply.code(404).send({ error: '项目不存在。' })
  const milestone = milestoneByKey(request.params.milestoneKey)
  if (!milestone) return reply.code(404).send({ error: '里程碑不存在。' })
  const milestones = await db.milestoneProgress(user.sub, request.params.projectId)
  if (!milestones.some((item) => item.milestone_key === milestone.key && Boolean(item.server_passed))) return reply.code(409).send({ error: '请先通过当前里程碑的服务端边界复验。' })
  const code = String(request.body.code || '')
  if (!code || code.length > 60_000) return reply.code(400).send({ error: '代码不能为空且不能超过 60000 字符。' })
  const codeHash = createHash('sha256').update(code).digest('hex')

  reply.hijack()
  reply.raw.writeHead(200, {
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'Content-Type': 'text/event-stream; charset=utf-8',
    'X-Accel-Buffering': 'no',
  })
  const locale = localeFrom(request.headers['accept-language'])
  try {
    for await (const event of streamCodeReview({ locale, milestoneTitle: translate(milestone.title, locale), contract: translate(milestone.contract, locale), expected: translate(milestone.expected, locale), code })) {
      if (reply.raw.destroyed) break
      if (event.event !== 'done') {
        reply.raw.write(`data: ${JSON.stringify(event)}\n\n`)
        continue
      }
      if (typeof event.passed !== 'boolean' || !event.feedback) {
        reply.raw.write(`data: ${JSON.stringify({ event: 'error', detail: translate('模型代码审查结果不完整，请重新提交。', locale) })}\n\n`)
        break
      }
      await db.recordCodeReview(user.sub, request.params.projectId, milestone.key, codeHash, event.passed, event.feedback)
      reply.raw.write(`data: ${JSON.stringify(translateValue({ ...event, codeHash, codeReviews: await db.codeReviewProgress(user.sub, request.params.projectId), state: await storyResponse(user.sub, locale) }, locale))}\n\n`)
    }
  } catch (error) {
    if (!reply.raw.destroyed) reply.raw.write(`data: ${JSON.stringify({ event: 'error', detail: error instanceof Error ? error.message : translate('模型代码审查失败。', locale) })}\n\n`)
  } finally {
    if (!reply.raw.destroyed) reply.raw.end()
  }
})
app.post<{ Params: { projectId: string }; Body: { milestoneKey?: string; answer?: string } }>('/api/projects/:projectId/feynman', async (request, reply) => {
  const user = authenticatedUser(request.headers.authorization)
  if (!user) return reply.code(401).send({ error: '认证失效，请重新登录。' })
  if (!projectIds.has(request.params.projectId)) return reply.code(404).send({ error: '项目不存在。' })
  const milestoneKey = String(request.body.milestoneKey || 'foundation').slice(0, 80)
  const milestone = milestoneByKey(milestoneKey)
  if (!milestone) return reply.code(404).send({ error: '里程碑不存在。' })
  const milestones = await db.milestoneProgress(user.sub, request.params.projectId)
  if (!milestones.some((item) => item.milestone_key === milestoneKey && Boolean(item.server_passed))) return reply.code(409).send({ error: '请先通过当前里程碑的服务端复验。' })
  const answer = String(request.body.answer || '').trim().slice(0, 4000)
  if (answer.length < 12) return reply.code(400).send({ error: '请先写下你的实现思路。' })

  reply.hijack()
  reply.raw.writeHead(200, {
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'Content-Type': 'text/event-stream; charset=utf-8',
    'X-Accel-Buffering': 'no',
  })
  const locale = localeFrom(request.headers['accept-language'])
  try {
    let recorded = false
    for await (const event of streamFeynmanReview({ locale, milestoneTitle: translate(milestone.title, locale), contract: translate(milestone.contract, locale), expected: translate(milestone.expected, locale), answer })) {
      if (reply.raw.destroyed) break
      if (event.event === 'token') {
        reply.raw.write(`data: ${JSON.stringify(event)}\n\n`)
        continue
      }
      const feedback = event.event === 'done' && event.feedback
        ? event.feedback
        : event.detail || '讲解已归档。模型点评暂时不可用，你可以继续结案并在之后补充复盘。'
      const passed = event.event === 'done' && Boolean(event.passed)
      await db.recordFeynmanSubmission(user.sub, request.params.projectId, milestoneKey, answer, event.score || 0, passed, feedback)
      if (passed) await db.completeDailyTask(user.sub, 'daily-explain', 5)
      recorded = true
      reply.raw.write(`data: ${JSON.stringify(translateValue({ event: 'done', submitted: true, passed, score: event.score || 0, feedback, source: event.source || 'fallback', progress: (await db.projectProgress(user.sub, request.params.projectId))[0], state: await storyResponse(user.sub, locale), player: await db.player(user.sub) }, locale))}\n\n`)
      if (event.event === 'error' || event.event === 'done') break
    }
    if (!recorded && !reply.raw.destroyed) {
      const feedback = '讲解已归档。模型点评暂时不可用，你可以继续结案并在之后补充复盘。'
      await db.recordFeynmanSubmission(user.sub, request.params.projectId, milestoneKey, answer, 0, false, feedback)
      reply.raw.write(`data: ${JSON.stringify(translateValue({ event: 'done', submitted: true, passed: false, score: 0, feedback, source: 'fallback', state: await storyResponse(user.sub, locale), player: await db.player(user.sub) }, locale))}\n\n`)
    }
  } catch (error) {
    if (!reply.raw.destroyed) {
      const feedback = error instanceof Error ? `讲解已归档。模型点评暂时不可用：${error.message}` : '讲解已归档。模型点评暂时不可用。'
      await db.recordFeynmanSubmission(user.sub, request.params.projectId, milestoneKey, answer, 0, false, feedback)
      reply.raw.write(`data: ${JSON.stringify(translateValue({ event: 'done', submitted: true, passed: false, score: 0, feedback, source: 'fallback', state: await storyResponse(user.sub, locale), player: await db.player(user.sub) }, locale))}\n\n`)
    }
  } finally {
    if (!reply.raw.destroyed) reply.raw.end()
  }
})
app.get('/api/challenges', async () => Object.entries(rankedChallenges).map(([id, value]) => ({ id, title: value.title })))
app.post<{ Params: { id: string }; Body: { code?: string } }>('/api/challenges/:id/submit', async (request, reply) => {
  const user = authenticatedUser(request.headers.authorization)
  if (!user) return reply.code(401).send({ error: '认证失效，请重新登录。' })
  const challenge = rankedChallenges[request.params.id as keyof typeof rankedChallenges]
  if (!challenge) return reply.code(404).send({ error: '试炼不存在。' })
  const code = String(request.body.code || '')
  if (!code || code.length > 20_000) return reply.code(400).send({ error: '代码不能为空且不能超过 20000 字符。' })
  const execution = await runRankedPython(code, challenge.harness)
  if (execution.stderr.includes('Cannot connect to the Docker daemon')) return reply.code(503).send({ error: '排行试炼容器尚未启动 Docker 引擎。', execution })
  return { passed: execution.ok && execution.stdout.includes('WENDAO_PASS'), execution }
})
function currentWeekKey() {
  const date = new Date()
  const start = new Date(Date.UTC(date.getUTCFullYear(), 0, 1))
  const day = Math.floor((date.getTime() - start.getTime()) / 86_400_000)
  return `${date.getUTCFullYear()}-${String(Math.floor((day + start.getUTCDay()) / 7) + 1).padStart(2, '0')}`
}
app.get('/api/season/weekly/leaderboard', async () => {
  const challenge = season.weeklyChallenge
  return { challenge, weekKey: currentWeekKey(), records: await db.weeklyLeaderboard(challenge.id, currentWeekKey()) }
})
app.post<{ Body: { code?: string; durationMs?: number } }>('/api/season/weekly/submit', async (request, reply) => {
  const user = authenticatedUser(request.headers.authorization)
  if (!user) return reply.code(401).send({ error: '认证失效，请重新登录。' })
  const code = String(request.body.code || '')
  if (!code || code.length > 20_000) return reply.code(400).send({ error: '代码不能为空且不能超过 20000 字符。' })
  const challenge = rankedChallenges[season.weeklyChallenge.id as keyof typeof rankedChallenges]
  if (!challenge) return reply.code(503).send({ error: '本周题目尚未发布。' })
  const startedAt = Date.now()
  const execution = await runRankedPython(code, challenge.harness)
  if (execution.stderr.includes('Cannot connect to the Docker daemon')) return reply.code(503).send({ error: '周赛容器尚未启动 Docker 引擎。', execution })
  const passed = execution.ok && execution.stdout.includes('WENDAO_PASS')
  const score = passed ? 100 : 0
  const durationMs = Number.isFinite(request.body.durationMs) ? Math.max(0, Math.min(600_000, Number(request.body.durationMs))) : Date.now() - startedAt
  await db.recordWeeklySubmission(user.sub, season.weeklyChallenge.id, currentWeekKey(), score, passed, durationMs, createHash('sha256').update(code).digest('hex'))
  return { passed, score, durationMs, execution, weekKey: currentWeekKey(), records: await db.weeklyLeaderboard(season.weeklyChallenge.id, currentWeekKey()) }
})
app.post<{ Body: { targetId?: string } }>('/api/social/block', async (request, reply) => {
  const user = authenticatedUser(request.headers.authorization)
  const targetId = String(request.body.targetId || '')
  if (!user) return reply.code(401).send({ error: '认证失效，请重新登录。' })
  if (!targetId || targetId === user.sub) return reply.code(400).send({ error: '请选择另一位道友。' })
  await db.blockUser(user.sub, targetId)
  return { ok: true }
})
app.post<{ Body: { messageRef?: string; reason?: string } }>('/api/chat/report', async (request, reply) => {
  const user = authenticatedUser(request.headers.authorization)
  const messageRef = String(request.body.messageRef || '').slice(0, 100)
  const reason = String(request.body.reason || '').trim().slice(0, 300)
  if (!user) return reply.code(401).send({ error: '认证失效，请重新登录。' })
  if (!messageRef || !reason) return reply.code(400).send({ error: '请说明要举报的消息和原因。' })
  await db.reportChat(user.sub, messageRef, reason)
  return { ok: true }
})
app.get('/api/gm/chat', async (request, reply) => {
  const user = authenticatedUser(request.headers.authorization)
  if (!isModerator(user)) return reply.code(403).send({ error: '需要 GM 权限。' })
  return db.recentChat()
})
app.post<{ Body: { targetId?: string; minutes?: number; reason?: string } }>('/api/gm/mutes', async (request, reply) => {
  const user = authenticatedUser(request.headers.authorization)
  const targetId = String(request.body.targetId || '')
  const minutes = Math.max(1, Math.min(43_200, Number(request.body.minutes) || 0))
  const reason = String(request.body.reason || '').trim().slice(0, 300)
  if (!isModerator(user)) return reply.code(403).send({ error: '需要 GM 权限。' })
  if (!targetId || !reason) return reply.code(400).send({ error: '请填写目标和限言原因。' })
  await db.muteUser(user.sub, targetId, minutes, reason)
  return { ok: true }
})

const io = new Server(app.server, { cors: { origin: true } })
const online = new Map<string, { id: string; name: string; realm: string; x: number; y: number; sceneId: string }>()
const onlineSockets = new Map<string, Set<string>>()
const duelQueues = new Map<string, { timer: NodeJS.Timeout; userId: string; name: string; realm: string; score: number }>()
const duelMatches = new Map<string, { sockets: [string, string]; resolved: boolean }>()

function botFor(score: number, locale: Locale) {
  const tier = Math.min(5, Math.max(1, Math.floor(score / 150) + 1))
  const realms = ['炼气一层', '炼气三层', '炼气六层', '筑基初期', '筑基后期']
  const names = ['木人·初式', '铜人·流光', '墨傀·演算', '玄甲傀·推衍', '天机傀·问道']
  return { id: `bot-${tier}`, name: translate(names[tier - 1], locale), realm: translate(realms[tier - 1], locale), score: Math.max(40, score + (tier - 2) * 35), difficulty: tier, isBot: true }
}
function clearDuelQueue(socketId: string) {
  const entry = duelQueues.get(socketId)
  if (entry) clearTimeout(entry.timer)
  duelQueues.delete(socketId)
}
io.use((socket, next) => {
  const locale = localeFrom(socket.handshake.auth.locale)
  socket.data.locale = locale
  try { socket.data.user = app.jwt.verify<AuthPayload>(socket.handshake.auth.token); next() } catch { next(new Error(translate('认证失效', locale))) }
})
io.on('connection', async (socket) => {
  const user = socket.data.user as AuthPayload
  const locale = socket.data.locale as Locale
  const profile = await db.player(user.sub)
  if (!profile) return socket.disconnect()
  const self = { id: user.sub, name: profile.display_name, realm: profile.realm, x: profile.x, y: profile.y, sceneId: 'plaza' }
  online.set(self.id, self)
  const sockets = onlineSockets.get(self.id) || new Set<string>()
  sockets.add(socket.id); onlineSockets.set(self.id, sockets)
  socket.emit('world:ready', { self, players: [...online.values()].filter((player) => player.id !== self.id) })
  socket.broadcast.emit('world:joined', self)
  socket.on('world:move', async ({ x, y }) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    self.x = Math.max(50, Math.min(1550, x)); self.y = Math.max(70, Math.min(930, y))
    socket.broadcast.emit('world:moved', { id: self.id, x: self.x, y: self.y })
    if (Math.floor(Date.now() / 3000) !== Math.floor((socket.data.lastSave || 0) / 3000)) { socket.data.lastSave = Date.now(); await db.savePosition(self.id, self.x, self.y) }
  })
  socket.on('world:scene', ({ sceneId }) => {
    if (typeof sceneId !== 'string' || !['plaza', 'tavern', 'warehouse', 'workshop', 'library', 'council', 'duel', 'weekly'].includes(sceneId)) return
    self.sceneId = sceneId
    socket.broadcast.emit('world:scene', { id: self.id, sceneId })
  })
  socket.join('sect:wanxiang')
  const summonBot = () => {
    clearDuelQueue(socket.id)
    const previous = socket.data.duel as { bot?: ReturnType<typeof botFor>; claimed?: boolean } | undefined
    if (previous?.bot && !previous.claimed) return socket.emit('duel:match', previous.bot)
    const bot = botFor(profile.score, locale)
    socket.data.duel = { bot, claimed: false }
    socket.emit('duel:match', bot)
  }
  socket.on('duel:queue', () => {
    if (duelQueues.has(socket.id)) return
    socket.data.duel = undefined
    const rival = [...duelQueues.entries()].find(([, entry]) => entry.userId !== user.sub)
    if (rival) {
      const [rivalSocketId, rivalEntry] = rival
      const rivalSocket = io.sockets.sockets.get(rivalSocketId)
      clearDuelQueue(rivalSocketId)
      if (rivalSocket?.connected) {
        const matchId = randomUUID()
        duelMatches.set(matchId, { sockets: [socket.id, rivalSocketId], resolved: false })
        socket.data.duel = { matchId, claimed: false }
        rivalSocket.data.duel = { matchId, claimed: false }
        socket.emit('duel:match', { id: rivalEntry.userId, name: rivalEntry.name, realm: translate(rivalEntry.realm, locale), score: rivalEntry.score, difficulty: 0, isBot: false })
        const rivalLocale = (rivalSocket.data.locale || 'zh-CN') as Locale
        io.to(rivalSocketId).emit('duel:match', { id: user.sub, name: self.name, realm: translate(self.realm, rivalLocale), score: profile.score, difficulty: 0, isBot: false })
        return
      }
    }
    socket.emit('duel:queued', { fallbackIn: 60 })
    const timer = setTimeout(summonBot, 60_000)
    duelQueues.set(socket.id, { timer, userId: user.sub, name: self.name, realm: self.realm, score: profile.score })
  })
  socket.on('duel:fallback', summonBot)
  socket.on('duel:cancel', () => { clearDuelQueue(socket.id); socket.data.duel = undefined })
  socket.on('duel:leave', () => { clearDuelQueue(socket.id); socket.data.duel = undefined })
  socket.on('duel:claim', async ({ won }) => {
    const duel = socket.data.duel as { bot?: ReturnType<typeof botFor>; matchId?: string; claimed?: boolean } | undefined
    if (duel?.matchId) {
      const match = duelMatches.get(duel.matchId) as { sockets: [string, string]; resolved: boolean } | undefined
      if (!match || match.resolved) return socket.emit('duel:error', translate('本场论剑已结算或不存在。', locale))
      if (!won) return
      match.resolved = true
      const reward = { score: 18, stones: 8 }
      const player = await db.rewardDuel(user.sub, reward.score, reward.stones)
      socket.emit('duel:reward', { reward, player })
      const rivalSocketId = match.sockets.find((id) => id !== socket.id)
      if (rivalSocketId) io.to(rivalSocketId).emit('duel:opponent-won')
      duelMatches.delete(duel.matchId)
      return
    }
    if (!duel?.bot || duel.claimed) return socket.emit('duel:error', translate('本场论剑已结算或不存在。', locale))
    duel.claimed = true
    if (!won) return socket.emit('duel:reward', { reward: { score: 0, stones: 0 }, player: await db.player(user.sub) })
    const reward = { score: 12 + duel.bot.difficulty * 5, stones: 5 + duel.bot.difficulty * 3 }
    const player = await db.rewardDuel(user.sub, reward.score, reward.stones)
    socket.emit('duel:reward', { reward, player })
  })
  socket.on('chat:send', async ({ channel, content, targetName }) => {
    if (!['world', 'sect', 'direct'].includes(channel) || !rateAllowed(self.id)) return socket.emit('chat:error', translate('发言过快，请稍候。', locale))
    if (await db.isMuted(self.id)) return socket.emit('chat:error', translate('你当前处于限言状态。', locale))
    const safe = cleanMessage(String(content || ''))
    if (!safe) return socket.emit('chat:error', translate('消息为空或未通过过滤。', locale))
    const target = channel === 'direct' ? await db.findUser(String(targetName || '').trim()) : undefined
    const message = { id: `${Date.now()}-${self.id}`, channel, content: safe, sender: { id: self.id, name: self.name }, targetId: target?.id, createdAt: Date.now() }
    if (channel === 'direct' && (!message.targetId || await db.isBlocked(message.targetId, self.id) || await db.isBlocked(self.id, message.targetId))) return socket.emit('chat:error', translate('私聊不可送达。', locale))
    await db.saveChat(channel, self.id, safe, message.targetId)
    if (channel === 'direct' && message.targetId) { const targets = onlineSockets.get(message.targetId); if (targets) io.to([...targets]).emit('chat:message', message); socket.emit('chat:message', message) } else if (channel === 'sect') { io.to('sect:wanxiang').emit('chat:message', message) } else { io.emit('chat:message', message) }
  })
  socket.on('disconnect', () => { clearDuelQueue(socket.id); const userSockets = onlineSockets.get(self.id); userSockets?.delete(socket.id); if (!userSockets?.size) { onlineSockets.delete(self.id); online.delete(self.id); socket.broadcast.emit('world:left', self.id) }; db.savePosition(self.id, self.x, self.y).catch(() => undefined) })
})

await app.listen({ host, port })
