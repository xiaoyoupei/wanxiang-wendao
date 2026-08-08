import { CSSProperties, FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import { BarChart3, BookOpen, Bot, BrainCircuit, CheckCircle2, ChevronDown, ChevronRight, ChevronUp, CircleDot, Clock3, Code2, Compass, Database, Eye, FileText, Hammer, Home, LockKeyhole, Map as MapIcon, MapPin, MessageCircle, Navigation, RotateCcw, Search, Send, ShieldCheck, Sparkles, ScrollText, Swords, Terminal, Trophy, UserRound, Users, Wrench, X } from 'lucide-react'
import Editor from '@monaco-editor/react'
import type * as Monaco from 'monaco-editor'
import type { Socket } from 'socket.io-client'
import { PythonLanguageBridge } from './pythonLanguage'
import { GuidedWorkspace } from './GuidedWorkspace'
import { GameWorld, WORLD_SCENES, type SceneId, type SceneSnapshot, type WorldInteraction, type WorldPlayer } from './game/GameWorld'
import { characterArt } from './game/characters'
import { consumeModelStream } from './modelStream'
import { nextFirstLoopPhase, normalizeHintLevel, type FirstLoopPhase } from './firstLoop'
import { apiFetch as fetch } from './i18n'
import loginArt from '../assets/images/登录页主视觉.png'
import plazaArt from '../assets/images/外门广场-交互版.png'
import trialArt from '../assets/images/测灵台.png'
import libraryArt from '../assets/images/藏经阁-交互版.png'
import workshopArt from '../assets/images/洞府工坊-交互版.png'
import duelArt from '../assets/images/论剑坪-交互版.png'
import tavernSceneArt from '../assets/images/酒馆调查场景-交互版.png'
import councilSceneArt from '../assets/images/宗门议事厅-交互版.png'
import playerIdleArt from '../assets/images/characters/player-idle.png'

type Session = { token: string; player: WorldPlayer & { score: number; stones: number } }
type Chat = { id: string; channel: string; content: string; sender: { id: string; name: string } }
type PanelKind = 'workshop' | 'skills' | 'duel' | 'friends'
type TrialKey = 'foundation' | 'normalize' | 'summary' | 'feature'
type Journey = { steps: TrialKey[] }
type AbilityCard = { title: string; capability: string; verification: string; hintLevel: number; explanationQuality: string; feedback: string; nextAction: string; private: boolean; completedAt?: string }
type FirstLoopState = { completed: boolean; card: AbilityCard | null }
type DuelOpponent = { id: string; name: string; realm: string; score: number; difficulty: number; isBot: boolean }
type PathId = 'data' | 'deep' | 'llm' | 'frontier'
type KnowledgeState = Record<string, number>
type StoryHotspot = { id: string; label: string; kind: 'evidence' | 'clue' | 'npc'; x: number; y: number; evidence: string }
type StoryTask = { id: string; title: string; detail: string; reward: number }
type DailyTask = { id: string; title: string; detail: string; rewardStones: number }
type ProjectMilestone = { key: string; chapter: number; title: string; contract: string; testName: string; expected: string; hints: string[] }
type MainObjective = { kind: string; title: string; detail: string; sceneId: SceneId; action: string; progress: number; total: number; milestoneKey?: string }
type StoryChoice = { id: string; label: string; effect: string }
type StoryChapter = { id: string; day: number; title: string; scene: 'tavern' | 'workshop' | 'council'; focus: string; opening: string; objective: string; npc: string; hotspots: StoryHotspot[]; dailyTasks: StoryTask[]; tavernQuest: StoryTask; codeMilestone: string; decision: { prompt: string; choices: StoryChoice[] } }
type StorySeason = { id: string; title: string; subtitle: string; version: string; projectId: string; dataset: { name: string; version: string; description: string }; weeklyChallenge: { id: string; title: string; summary: string; entryFunction: string; rewardTitle: string; maxScore: number }; milestones?: ProjectMilestone[]; dailyTasks?: DailyTask[]; chapters: StoryChapter[] }
type StoryState = { progress?: { current_day: number; completed: boolean }; currentChapter?: number; objective?: MainObjective; checklist?: { evidenceCount: number; evidenceReady: boolean; choiceDone: boolean; serverPassed: boolean; codeReviewPassed: boolean; codePassed: boolean; feynmanSubmitted: boolean; feynmanPassed: boolean; ready: boolean }; events: Array<{ event_key: string; payload_json?: string }>; relations: Array<{ npc_id: string; relation_level: number }>; daily: Array<{ task_id: string }>; dailyTasks?: DailyTask[]; milestones?: Array<{ milestone_key: string; server_passed: boolean; local_runs: number; server_attempts: number }>; feynman?: Array<{ milestone_key: string; submitted?: boolean; passed: boolean; feedback?: string }>; codeReviews?: Array<{ milestone_key: string; passed: boolean; feedback: string }> }
type ChapterArchive = {
  evidence: string[]
  choiceId: string
  completed: boolean
  checklist: { evidenceCount: number; evidenceReady: boolean; choiceDone: boolean; serverPassed: boolean; codeReviewPassed: boolean; codePassed: boolean; feynmanSubmitted: boolean; feynmanPassed: boolean; ready: boolean }
}
type ConceptNode = { id: string; title: string; subtitle: string; chapter: string; path: PathId; requires: string[]; trial?: TrialKey; prompt: string }
type KnowledgePath = { id: PathId; title: string; shortTitle: string; icon: string; accent: string; summary: string; concepts: ConceptNode[] }
const saved = () => { try { return JSON.parse(localStorage.getItem('wendao-online-session') || 'null') as Session | null } catch { return null } }
const nextTrial = (steps: TrialKey[]): TrialKey | null => (['foundation', 'normalize', 'summary', 'feature'] as TrialKey[]).find((step) => !steps.includes(step)) ?? null
const journeyMission = (steps: TrialKey[]) => {
  const trial = nextTrial(steps)
  if (trial === 'foundation') return '点击测灵台，开启第一场试炼。'
  if (trial === 'normalize') return '洞府已亮起新卷宗：完成数据归一化。'
  if (trial === 'summary') return '回到洞府，提炼一份可解释的数据摘要。'
  if (trial === 'feature') return '洞府终卷开启：选出最值得信赖的模型指标。'
  return 'Python 数据洞察已完成。藏经阁将为你开启下一门功法。'
}
const knowledgePaths: KnowledgePath[] = [
  { id: 'data', title: '数据与传统机器学习', shortTitle: '数据', icon: '数', accent: '#63dfcc', summary: '从数据清洗到可解释的监督学习。', concepts: [
    { id: 'data-python', title: 'Python 函数与数据结构', subtitle: '输入、输出与可复用逻辑', chapter: 'Python 筑基', path: 'data', requires: [], trial: 'foundation', prompt: '用自己的话解释函数如何把输入映射成输出。' },
    { id: 'data-clean', title: '数据清洗', subtitle: '缺失值、重复值与异常值', chapter: 'Python 筑基', path: 'data', requires: ['data-python'], prompt: '说明为什么清洗规则必须可追溯。' },
    { id: 'data-numpy', title: 'NumPy 数组', subtitle: '向量化与广播', chapter: '数据灵阵', path: 'data', requires: ['data-clean'], prompt: '用一个例子说明向量化为何减少 Python 循环。' },
    { id: 'data-pandas', title: 'Pandas 表格', subtitle: '索引、连接与分组', chapter: '数据灵阵', path: 'data', requires: ['data-numpy'], prompt: '解释分组聚合的输入、输出和边界。' },
    { id: 'data-viz', title: '数据可视化', subtitle: '用图形发现分布与偏差', chapter: '数据灵阵', path: 'data', requires: ['data-pandas'], prompt: '选择一种图并说明它最容易误导人的地方。' },
    { id: 'data-regression', title: '回归', subtitle: '用连续值预测连续值', chapter: '监督学习', path: 'data', requires: ['data-viz'], prompt: '说明回归目标与分类目标的区别。' },
    { id: 'data-classification', title: '分类', subtitle: '决策边界与类别概率', chapter: '监督学习', path: 'data', requires: ['data-regression'], prompt: '为什么准确率可能掩盖严重错误？' },
    { id: 'data-features', title: '特征工程', subtitle: '把领域知识变成可学习信号', chapter: '监督学习', path: 'data', requires: ['data-classification'], prompt: '举例说明一个泄漏特征。' },
    { id: 'data-eval', title: '模型评估', subtitle: '交叉验证与误差分析', chapter: '监督学习', path: 'data', requires: ['data-features'], prompt: '解释验证集为什么不能参与调参后的最终报告。' },
    { id: 'data-ensemble', title: '集成学习', subtitle: '让多个弱判断共同决策', chapter: '监督学习', path: 'data', requires: ['data-eval'], prompt: '说明随机森林为什么能降低方差。' },
  ] },
  { id: 'deep', title: '深度学习', shortTitle: '深度', icon: '深', accent: '#d7b86d', summary: '从张量与梯度走向 DNN、LSTM 与 Transformer。', concepts: [
    { id: 'deep-tensor', title: '张量与自动微分', subtitle: '数据形状与梯度记录', chapter: '神经网络筑基', path: 'deep', requires: [], prompt: '解释张量的 shape 为什么会影响矩阵运算。' },
    { id: 'deep-dnn', title: 'DNN', subtitle: '线性层、激活函数与损失', chapter: '神经网络筑基', path: 'deep', requires: ['deep-tensor'], prompt: '说明激活函数如何让网络表达非线性。' },
    { id: 'deep-cnn', title: 'CNN', subtitle: '卷积、局部感受野与池化', chapter: '视觉经脉', path: 'deep', requires: ['deep-dnn'], prompt: '为什么图像任务不直接把所有像素连到一层？' },
    { id: 'deep-rnn', title: 'RNN', subtitle: '序列状态与时间依赖', chapter: '序列经脉', path: 'deep', requires: ['deep-cnn'], prompt: '解释隐藏状态在序列任务中扮演什么角色。' },
    { id: 'deep-lstm', title: 'LSTM', subtitle: '遗忘门、输入门与输出门', chapter: '序列经脉', path: 'deep', requires: ['deep-rnn'], prompt: '用类比解释遗忘门如何控制长期记忆。' },
    { id: 'deep-gru', title: 'GRU', subtitle: '更紧凑的门控结构', chapter: '序列经脉', path: 'deep', requires: ['deep-lstm'], prompt: 'GRU 与 LSTM 的主要取舍是什么？' },
    { id: 'deep-attention', title: '注意力机制', subtitle: '让模型选择相关上下文', chapter: '注意天书', path: 'deep', requires: ['deep-gru'], prompt: '为什么注意力可以缓解长距离依赖？' },
    { id: 'deep-transformer', title: 'Transformer', subtitle: '自注意力与位置编码', chapter: '注意天书', path: 'deep', requires: ['deep-attention'], prompt: '解释位置编码解决了什么问题。' },
    { id: 'deep-train', title: '训练策略', subtitle: '正则化、学习率与早停', chapter: '炼器篇', path: 'deep', requires: ['deep-transformer'], prompt: '如何判断模型是在学习还是在记忆训练集？' },
    { id: 'deep-deploy', title: '模型部署', subtitle: '导出、推理与资源约束', chapter: '炼器篇', path: 'deep', requires: ['deep-train'], prompt: '部署前为什么要测延迟与显存，而不只看准确率？' },
  ] },
  { id: 'llm', title: '大模型应用', shortTitle: '大模型', icon: '模', accent: '#e39b87', summary: 'Prompt、RAG、LangChain 与智能体工作流。', concepts: [
    { id: 'llm-prompt', title: 'Prompt 结构', subtitle: '目标、上下文与约束', chapter: '问道入门', path: 'llm', requires: [], prompt: '说明一个好 Prompt 如何降低歧义。' },
    { id: 'llm-output', title: '结构化输出', subtitle: '让模型结果可被程序消费', chapter: '问道入门', path: 'llm', requires: ['llm-prompt'], prompt: '为什么 JSON Schema 比“请输出 JSON”更可靠？' },
    { id: 'llm-embedding', title: 'Embedding', subtitle: '把语义映射到向量空间', chapter: '检索真言', path: 'llm', requires: ['llm-output'], prompt: '解释向量相似度并不等于事实正确。' },
    { id: 'llm-vector', title: '向量数据库', subtitle: '索引、召回与过滤', chapter: '检索真言', path: 'llm', requires: ['llm-embedding'], prompt: '召回数量过大或过小会分别带来什么问题？' },
    { id: 'llm-rag', title: 'RAG', subtitle: '检索增强生成', chapter: '检索真言', path: 'llm', requires: ['llm-vector'], prompt: '指出 RAG 仍然可能答错的两个环节。' },
    { id: 'llm-langchain', title: 'LangChain', subtitle: '把模型调用编排成链', chapter: '应用炼器', path: 'llm', requires: ['llm-rag'], prompt: '链式编排和直接调用模型的边界是什么？' },
    { id: 'llm-tools', title: '工具调用', subtitle: '让模型选择受控函数', chapter: '应用炼器', path: 'llm', requires: ['llm-langchain'], prompt: '为什么工具参数必须做白名单校验？' },
    { id: 'llm-agent', title: '智能体', subtitle: '规划、行动与观察循环', chapter: '应用炼器', path: 'llm', requires: ['llm-tools'], prompt: '智能体失控通常来自哪个循环缺少边界？' },
    { id: 'llm-eval', title: '应用评测', subtitle: '离线集、人工评审与回归', chapter: '应用评测', path: 'llm', requires: ['llm-agent'], prompt: '为什么 Demo 能用不代表应用可靠？' },
    { id: 'llm-finetune', title: '微调与服务', subtitle: '成本、数据与部署取舍', chapter: '应用评测', path: 'llm', requires: ['llm-eval'], prompt: '什么时候应该先改 Prompt 而不是微调模型？' },
  ] },
  { id: 'frontier', title: 'AI 拓展', shortTitle: '拓展', icon: '拓', accent: '#b5a5df', summary: '知识图谱、强化学习、图网络与多模态。', concepts: [
    { id: 'frontier-graph', title: '知识图谱', subtitle: '实体、关系与图查询', chapter: '旁门入道', path: 'frontier', requires: [], prompt: '说明知识图谱和普通数据库表的核心差异。' },
    { id: 'frontier-kg', title: '图谱构建', subtitle: '实体抽取与关系对齐', chapter: '旁门入道', path: 'frontier', requires: ['frontier-graph'], prompt: '实体消歧为什么是图谱质量的关键？' },
    { id: 'frontier-rl', title: '强化学习', subtitle: '状态、动作、奖励与策略', chapter: '动奖励篇', path: 'frontier', requires: [], prompt: '强化学习和监督学习的反馈信号有什么不同？' },
    { id: 'frontier-mdp', title: '马尔可夫决策', subtitle: '价值、策略与环境', chapter: '动奖励篇', path: 'frontier', requires: ['frontier-rl'], prompt: '马尔可夫性假设在什么情况下会失效？' },
    { id: 'frontier-q', title: 'Q 学习', subtitle: '价值迭代与探索', chapter: '动奖励篇', path: 'frontier', requires: ['frontier-mdp'], prompt: '探索与利用为什么必须动态平衡？' },
    { id: 'frontier-gnn', title: '图神经网络', subtitle: '消息传递与节点表示', chapter: '结构观想', path: 'frontier', requires: ['frontier-kg'], prompt: '消息传递层数过深会有什么风险？' },
    { id: 'frontier-multimodal', title: '多模态', subtitle: '图像、文本与跨模态对齐', chapter: '结构观想', path: 'frontier', requires: ['frontier-gnn'], prompt: '跨模态对齐的监督信号可以从哪里来？' },
    { id: 'frontier-causal', title: '因果推断', subtitle: '相关、干预与反事实', chapter: '研究心法', path: 'frontier', requires: ['frontier-multimodal'], prompt: '相关关系为什么不能直接支持干预决策？' },
    { id: 'frontier-safety', title: 'AI 安全', subtitle: '鲁棒性、隐私与对齐', chapter: '研究心法', path: 'frontier', requires: ['frontier-causal'], prompt: '安全评测应该覆盖哪些失败模式？' },
    { id: 'frontier-capstone', title: '拓展综合实验', subtitle: '把一条支脉接入真实系统', chapter: '研究心法', path: 'frontier', requires: ['frontier-safety'], prompt: '讲清楚你的系统边界、风险和下一步实验。' },
  ] },
]
const loadKnowledge = (playerId?: string): KnowledgeState => { try { return JSON.parse(localStorage.getItem(`wendao-knowledge-${playerId || 'local'}`) || '{}') as KnowledgeState } catch { return {} } }
const isConceptUnlocked = (node: ConceptNode, state: KnowledgeState) => node.requires.every((id) => (state[id] || 0) >= 5)

function archiveForChapter(chapter: StoryChapter, story: StoryState): ChapterArchive {
  const evidencePrefix = `hotspot:${chapter.id}:`
  const eventKeys = new Set(story.events.map((item) => item.event_key))
  const evidence = chapter.hotspots
    .filter((hotspot) => hotspot.kind !== 'npc' && eventKeys.has(`${evidencePrefix}${hotspot.id}`))
    .map((hotspot) => hotspot.evidence)
  const choiceEvent = story.events.find((item) => item.event_key.startsWith(`choice:${chapter.id}:`))?.event_key || ''
  const milestone = story.milestones?.find((item) => item.milestone_key === chapter.codeMilestone)
  const reflection = story.feynman?.find((item) => item.milestone_key === chapter.codeMilestone)
  const feynmanSubmitted = Boolean(reflection?.submitted ?? reflection)
  const feynmanPassed = Boolean(reflection?.passed)
  const codeReviewPassed = Boolean(story.codeReviews?.some((item) => item.milestone_key === chapter.codeMilestone && item.passed))
  const completed = eventKeys.has(`chapter:${chapter.id}:complete`)
  const evidenceReady = completed || evidence.length >= 2
  const choiceDone = completed || Boolean(choiceEvent)
  const serverPassed = completed || Boolean(milestone?.server_passed)
  const reviewPassed = completed || codeReviewPassed
  const explanationPassed = completed || feynmanPassed
  const explanationSubmitted = completed || feynmanSubmitted
  const codePassed = serverPassed
  return {
    evidence,
    choiceId: choiceEvent.split(':').at(-1) || '',
    completed,
    checklist: {
      evidenceCount: evidence.length,
      evidenceReady,
      choiceDone,
      serverPassed,
      codeReviewPassed: reviewPassed,
      codePassed,
      feynmanSubmitted: explanationSubmitted,
      feynmanPassed: explanationPassed,
      ready: evidenceReady && choiceDone && codePassed && explanationSubmitted,
    },
  }
}

export default function OnlineApp() {
  const [session, setSession] = useState<Session | null>(saved)
  const [serverUrl, setServerUrl] = useState(localStorage.getItem('wendao-server-url') || '')
  const [socket, setSocket] = useState<Socket | null>(null)
  const [messages, setMessages] = useState<Chat[]>([])
  const [journey, setJourney] = useState<Journey>({ steps: [] })
  const [knowledge, setKnowledge] = useState<KnowledgeState>(() => loadKnowledge(saved()?.player.id))
  const [storyState, setStoryState] = useState<StoryState | null>(null)
  const [trialKey, setTrialKey] = useState<TrialKey | null>(null)
  const [panel, setPanel] = useState<PanelKind | null>(null)
  const [storyOpen, setStoryOpen] = useState(false)
  const [worldError, setWorldError] = useState('')
  const [activeScene, setActiveScene] = useState<SceneId>('plaza')
  const [sceneSnapshot, setSceneSnapshot] = useState<SceneSnapshot>()
  const [worldMapOpen, setWorldMapOpen] = useState(false)
  const [dialogueNpc, setDialogueNpc] = useState<WorldInteraction | null>(null)
  const [sceneTransition, setSceneTransition] = useState(false)
  const [firstLoop, setFirstLoop] = useState<FirstLoopState | null>(null)
  const [firstLoopError, setFirstLoopError] = useState('')
  const [firstLoopReload, setFirstLoopReload] = useState(0)
  const [abilityCardOpen, setAbilityCardOpen] = useState(false)
  const [firstLoopPaused, setFirstLoopPaused] = useState(false)
  useEffect(() => { if (!localStorage.getItem('wendao-server-url')) window.wendao?.getDefaultServerUrl().then(setServerUrl) }, [])
  useEffect(() => { localStorage.setItem('wendao-server-url', serverUrl) }, [serverUrl])
  useEffect(() => { if (session) localStorage.setItem('wendao-online-session', JSON.stringify(session)) }, [session])
  const refreshStory = useCallback(async () => {
    if (!session || !serverUrl) return
    try {
      const response = await fetch(`${serverUrl.replace(/\/$/, '')}/api/season/progress`, { headers: { Authorization: `Bearer ${session.token}` } })
      if (response.ok) setStoryState(await response.json() as StoryState)
    } catch { /* The HUD keeps its last authoritative objective while offline. */ }
  }, [serverUrl, session])
  useEffect(() => { void refreshStory() }, [refreshStory])
  useEffect(() => {
    if (session) localStorage.setItem(`wendao-knowledge-${session.player.id}`, JSON.stringify(knowledge))
  }, [knowledge, session])
  useEffect(() => {
    if (!session) return
    fetch(`${serverUrl.replace(/\/$/, '')}/api/learning/progress`, { headers: { Authorization: `Bearer ${session.token}` } })
      .then(async (response) => response.ok ? await response.json() as { progress: Array<{ concept_id: string; stage: number }> } : null)
      .then((data) => {
        if (!data?.progress) return
        setKnowledge(Object.fromEntries(data.progress.map((item) => [item.concept_id, Number(item.stage)])))
      })
      .catch(() => undefined)
  }, [session, serverUrl])
  useEffect(() => {
    if (!session) { setFirstLoop(null); setFirstLoopError(''); return }
    let cancelled = false
    setFirstLoop(null)
    setFirstLoopError('')
    fetch(`${serverUrl.replace(/\/$/, '')}/api/onboarding/first-loop`, { headers: { Authorization: `Bearer ${session.token}` } })
      .then(async (response) => {
        if (!response.ok) throw new Error('首次修炼状态读取失败')
        return await response.json() as FirstLoopState
      })
      .then((state) => { if (!cancelled) setFirstLoop(state) })
      .catch(() => { if (!cancelled) setFirstLoopError('无法读取首次修炼状态，请检查服务器连接。') })
    return () => { cancelled = true }
  }, [firstLoopReload, serverUrl, session])
  useEffect(() => {
    if (!firstLoopError) return
    const retryWhenOnline = () => setFirstLoopReload((value) => value + 1)
    window.addEventListener('online', retryWhenOnline)
    return () => window.removeEventListener('online', retryWhenOnline)
  }, [firstLoopError])
  useEffect(() => {
    if (!session) return
    const loadJourney = async () => {
      try {
        const response = await fetch(`${serverUrl.replace(/\/$/, '')}/api/journey`, { headers: { Authorization: `Bearer ${session.token}` } })
        const data = await response.json() as Journey
        if (response.ok) setJourney(data)
      } catch { /* Story state owns the visible objective. */ }
    }
    loadJourney()
  }, [session, serverUrl])
  const onSocket = useCallback((next: Socket) => { setSocket(next); next.on('chat:message', (message: Chat) => setMessages((items) => [...items.slice(-79), message])); next.on('chat:error', (message: string) => setMessages((items) => [...items, { id: String(Date.now()), channel: 'system', content: message, sender: { id: 'system', name: '阵眼' } }])); }, [])
  const leave = () => { localStorage.removeItem('wendao-online-session'); setSession(null); setSocket(null); setMessages([]); setWorldError(''); setFirstLoop(null); setFirstLoopError(''); setFirstLoopPaused(false); socket?.disconnect() }
  const switchScene = useCallback((scene: SceneId) => {
    if (scene === activeScene) return
    setSceneTransition(true)
    setActiveScene(scene)
    window.setTimeout(() => setSceneTransition(false), 460)
  }, [activeScene])
  const interact = useCallback((interaction: WorldInteraction) => {
    if (interaction.kind === 'npc') { setPanel(null); setDialogueNpc(interaction); return }
    if (interaction.kind === 'evidence') { setStoryOpen(true); return }
    const facilityActions: Record<string, () => void> = {
      'daily-board': () => setStoryOpen(true),
      'tavern-board': () => setStoryOpen(true),
      'warehouse-workbench': () => { setPanel('workshop'); setStoryOpen(false) },
      'project-workbench': () => setPanel('workshop'),
      'environment-stone': () => setPanel('workshop'),
      'checkpoint-shelf': () => setPanel('workshop'),
      'knowledge-atlas': () => setPanel('skills'),
      'public-evidence': () => setStoryOpen(true),
      'duel-gate': () => setPanel('duel'),
      'weekly-scroll': () => setStoryOpen(true),
      'weekly-ranking': () => setStoryOpen(true),
      'transit-nexus': () => setWorldMapOpen(true),
    }
    facilityActions[interaction.id]?.()
  }, [])
  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      if (event.key === 'Escape') {
        if (dialogueNpc) setDialogueNpc(null)
        else if (worldMapOpen) setWorldMapOpen(false)
        else if (trialKey) setTrialKey(null)
        else if (storyOpen) setStoryOpen(false)
        else if (panel) setPanel(null)
        return
      }
      if (event.key.toLowerCase() === 'j') setStoryOpen(true)
      if (event.key.toLowerCase() === 'm') setWorldMapOpen(true)
      if (event.key.toLowerCase() === 'k') setPanel('skills')
      if (event.key === 'Tab') { event.preventDefault(); setStoryOpen(true) }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [dialogueNpc, panel, storyOpen, trialKey, worldMapOpen])
  const completeTrial = async (key: TrialKey) => {
    if (!session) return
    try {
      const response = await fetch(`${serverUrl.replace(/\/$/, '')}/api/journey/${key}/complete`, { method: 'POST', headers: { Authorization: `Bearer ${session.token}` } })
      const data = await response.json() as Journey & { reward?: { score: number; stones: number }; player?: { score: number; stones: number } }
      if (!response.ok) throw new Error('卷宗记录失败')
      setJourney({ steps: data.steps })
      if (data.player) setSession((current) => current ? { ...current, player: { ...current.player, score: data.player!.score, stones: data.player!.stones } } : current)
      if (key === 'foundation') updateKnowledge('data-python', 5)
      setTrialKey(null)
      await refreshStory()
    } catch { setWorldError('本次试炼已通过，但阵眼未能记录进度，请检查服务器后重试。') }
  }
  const updateKnowledge = useCallback((conceptId: string, stage: number) => {
    setKnowledge((current) => ({ ...current, [conceptId]: Math.max(current[conceptId] || 0, stage) }))
    if (!session) return
    fetch(`${serverUrl.replace(/\/$/, '')}/api/learning/progress/${encodeURIComponent(conceptId)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.token}` }, body: JSON.stringify({ stage }),
    }).catch(() => undefined)
  }, [serverUrl, session])
  const objective = storyState?.objective || { kind: 'loading', title: '正在读取主线卷宗', detail: '连接宗门阵眼并校验学习进度。', sceneId: 'plaza' as SceneId, action: '查看卷宗', progress: 0, total: 1 }
  if (!session) return <AuthGate serverUrl={serverUrl} setServerUrl={setServerUrl} onSession={(next) => { localStorage.setItem('wendao-online-session', JSON.stringify(next)); setSession(next); setJourney({ steps: [] }); setKnowledge(loadKnowledge(next.player.id)) }} />
  const firstLoopLocked = !firstLoop?.completed
  return <main className={`online-shell ${firstLoopLocked ? 'first-loop-locked' : ''}`}>
    <GameWorld serverUrl={serverUrl} token={session.token} activeScene={activeScene} paused={Boolean(firstLoopLocked || dialogueNpc || storyOpen || panel || trialKey || worldMapOpen)} onSocket={onSocket} onInteract={interact} onSceneRequest={switchScene} onTransitRequest={() => { if (!firstLoopLocked) setWorldMapOpen(true) }} onSceneState={setSceneSnapshot} onError={setWorldError} />
    {!firstLoopLocked && <CharacterHud player={session.player} abilityCardAvailable={Boolean(firstLoop?.card)} onAbilityCard={() => setAbilityCardOpen(true)} onSkills={() => setPanel('skills')} onFriends={() => setPanel('friends')} onLogout={leave} />}
    {!firstLoopLocked && <QuestTracker objective={objective} snapshot={sceneSnapshot} onOpenTasks={() => setStoryOpen(true)} />}
    {!firstLoopLocked && <SceneHeading key={activeScene} scene={activeScene} />}
    {!firstLoopLocked && <MiniMap activeScene={activeScene} objectiveScene={objective.sceneId} onOpen={() => setWorldMapOpen(true)} />}
    {sceneTransition && <div className="scene-transition" aria-hidden="true"><Compass size={20} /><span>切换场景中…</span></div>}
    {!firstLoopLocked && <ChatPanel socket={socket} messages={messages} />}
    {worldError && <div className="world-error" role="status"><strong>{worldError}</strong><button onClick={leave}>退出并重新登录</button></div>}
    {!firstLoopLocked && panel && <WorldPanel kind={panel} journey={journey} socket={socket} player={session.player} serverUrl={serverUrl} token={session.token} knowledge={knowledge} onKnowledgeChange={updateKnowledge} onReward={(player) => setSession((current) => current ? { ...current, player: { ...current.player, score: player.score, stones: player.stones } } : current)} onClose={() => setPanel(null)} onTrial={(key) => { setPanel(null); setTrialKey(key) }} />}
    {!firstLoopLocked && storyOpen && <StoryInstance playerId={session.player.id} serverUrl={serverUrl} token={session.token} onClose={() => { setStoryOpen(false); void refreshStory() }} onProgress={(state) => setStoryState(state)} onReward={(player) => setSession((current) => current ? { ...current, player: { ...current.player, score: player.score, stones: player.stones } } : current)} />}
    {!firstLoopLocked && trialKey && <TrialPanel trialKey={trialKey} playerId={session.player.id} serverUrl={serverUrl} token={session.token} onClose={() => setTrialKey(null)} onComplete={completeTrial} />}
    {!firstLoopLocked && worldMapOpen && <WorldMapOverlay activeScene={activeScene} objectiveScene={objective.sceneId} onSelect={(scene) => { switchScene(scene); setWorldMapOpen(false) }} onClose={() => setWorldMapOpen(false)} />}
    {dialogueNpc && <CinematicDialogue interaction={dialogueNpc} serverUrl={serverUrl} token={session.token} onAction={() => { const actionId = dialogueNpc.id; setDialogueNpc(null); if (actionId === 'duel-guide') setPanel('duel'); else setStoryOpen(true) }} onClose={() => setDialogueNpc(null)} />}
    {firstLoop === null && <div className={`first-loop-loading ${firstLoopError ? 'failed' : ''}`} role="status">{firstLoopError ? <><Terminal size={24} /><strong>{firstLoopError}</strong><p>网络恢复后会自动重试，本机代码与讲解草稿仍保留。</p><div><button onClick={() => setFirstLoopReload((value) => value + 1)}><RotateCcw size={15} />重新连接</button><button className="quiet" onClick={leave}>退出登录</button></div></> : <><Sparkles size={24} /><strong>正在恢复你的修炼进度…</strong></>}</div>}
    {firstLoop && !firstLoop.completed && !firstLoopPaused && <TrialPanel firstLoop trialKey="foundation" playerId={session.player.id} serverUrl={serverUrl} token={session.token} onClose={() => setFirstLoopPaused(true)} onComplete={() => undefined} onFirstLoopComplete={(data) => { setFirstLoop({ completed: true, card: data.card }); setJourney((current) => ({ steps: current.steps.includes('foundation') ? current.steps : ['foundation', ...current.steps] })); if (data.player) setSession((current) => current ? { ...current, player: { ...current.player, score: data.player!.score, stones: data.player!.stones } } : current); setAbilityCardOpen(true) }} />}
    {firstLoop && !firstLoop.completed && firstLoopPaused && <div className="first-loop-paused" role="dialog" aria-modal="true"><section><Sparkles size={28} /><span>首次修炼 · 已自动保存</span><h2>随时从当前步骤继续</h2><p>完成一次学习、编码、验证与讲解后，外门世界将全部开放。</p><button onClick={() => setFirstLoopPaused(false)}>继续首次修炼 <ChevronRight size={17} /></button><button className="quiet" onClick={leave}>退出登录</button></section></div>}
    {abilityCardOpen && firstLoop?.card && <AbilityCardOverlay card={firstLoop.card} onClose={() => setAbilityCardOpen(false)} />}
  </main>
}

function SceneHeading({ scene }: { scene: SceneId }) {
  const definition = WORLD_SCENES[scene]
  return <header className="scene-heading" aria-live="polite">
    <span aria-hidden="true" />
    <div><strong>{definition.title}</strong><small>{definition.subtitle}</small></div>
    <span aria-hidden="true" />
  </header>
}

function CharacterHud({ player, abilityCardAvailable, onAbilityCard, onSkills, onFriends, onLogout }: { player: Session['player']; abilityCardAvailable: boolean; onAbilityCard: () => void; onSkills: () => void; onFriends: () => void; onLogout: () => void }) {
  const progress = Math.min(100, Math.max(8, player.score % 100))
  return <header className="character-hud">
    <div className="character-portrait"><img src={playerIdleArt} alt="" /><span>{player.name.slice(0, 1)}</span><i /></div>
    <div className="character-core">
      <small>万象宗 · 一区</small>
      <div className="character-name"><strong>{player.name}</strong><span>{player.realm}</span></div>
      <div className="character-stats"><span><CircleDot size={11} />道行 <b>{player.score}</b></span><span><Sparkles size={11} />灵石 <b>{player.stones}</b></span></div>
      <div className="character-progress" title={`当前修炼进度 ${progress}%`}><i style={{ width: `${progress}%` }} /></div>
    </div>
    <div className="character-actions">{abilityCardAvailable && <button title="能力卡" onClick={onAbilityCard}><BarChart3 size={16} /></button>}<button title="功法 (K)" onClick={onSkills}><Swords size={16} /></button><button title="道友" onClick={onFriends}><Users size={16} /></button><button title="退出登录" onClick={onLogout}><X size={16} /></button></div>
  </header>
}

function QuestTracker({ objective, snapshot, onOpenTasks }: { objective: MainObjective; snapshot?: SceneSnapshot; onOpenTasks: () => void }) {
  const [expanded, setExpanded] = useState(false)
  const nearby = snapshot?.nearby
  const action = objective.sceneId === snapshot?.id
    ? objective.kind === 'code'
      ? '打开推演台并运行步骤测试'
      : objective.kind === 'explain'
        ? '打开推演台并提交讲解'
        : objective.action
    : objective.action
  const location = nearby ? `附近 · ${nearby.label}` : objective.sceneId === snapshot?.id ? '目标位于当前场景' : `前往 · ${WORLD_SCENES[objective.sceneId]?.title || '外门广场'}`
  return <aside className={`quest-tracker ${expanded ? 'expanded' : ''}`}>
    <header><span><ScrollText size={13} />当前任务</span><div><button title="打开任务卷宗 (J)" onClick={onOpenTasks}><FileText size={14} /></button><button title={expanded ? '收起任务详情' : '展开任务详情'} aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>{expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</button></div></header>
    <button className="quest-summary" type="button" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
      <i>主</i><span><strong>{objective.title}</strong><small><MapPin size={11} />{location}</small><em>{action}</em></span><b>{objective.progress}/{objective.total}</b>
    </button>
    {expanded && <div className="quest-details"><p>{objective.detail}</p><span><i>近</i><b>{nearby ? nearby.label : '暂无附近目标'}</b><small>{nearby ? '点击目标交互' : '点击地面行走 · 点击目标交互'}</small></span></div>}
  </aside>
}

function MiniMap({ activeScene, objectiveScene, onOpen }: { activeScene: SceneId; objectiveScene: SceneId; onOpen: () => void }) {
  const scene = WORLD_SCENES[activeScene]
  return <button className="mini-map" title={`打开世界地图 (M) · 当前位于${scene.title}`} aria-label={`打开世界地图，当前位于${scene.title}`} onClick={onOpen}>
    <span className="mini-map-grid">
      <small className={`mini-map-kind ${scene.shared ? 'shared' : ''}`}>{scene.shared ? <Users size={11} /> : <UserRound size={11} />}{scene.shared ? '共享' : '个人'}</small>
      <i className="mini-map-landmark one" /><i className="mini-map-landmark two" /><i className="mini-map-landmark three" />
      {objectiveScene === activeScene && <i className="mini-map-objective" title="任务目标位于此处"><MapPin size={13} /></i>}
      <b className="mini-map-player"><Navigation size={16} /></b>
    </span>
    <span className="mini-map-hint"><MapIcon size={12} /><span>地图</span><kbd>M</kbd></span>
  </button>
}

function WorldMapOverlay({ activeScene, objectiveScene, onSelect, onClose }: { activeScene: SceneId; objectiveScene: SceneId; onSelect: (scene: SceneId) => void; onClose: () => void }) {
  const placements: Record<SceneId, { x: number; y: number }> = {
    plaza: { x: 50, y: 51 }, tavern: { x: 27, y: 67 }, warehouse: { x: 14, y: 43 }, workshop: { x: 77, y: 25 }, library: { x: 28, y: 25 }, council: { x: 51, y: 17 }, duel: { x: 76, y: 64 }, weekly: { x: 89, y: 82 },
  }
  return <section className="world-map-backdrop" role="dialog" aria-modal="true" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <div className="world-map-overlay">
      <header><div><span>万象宗 · 山河阵图</span><h2>选择目的地</h2><p>点击场景节点即可前往。</p></div><button title="关闭地图" onClick={onClose}><X size={18} /></button></header>
      <div className="world-map-surface" style={{ backgroundImage: `url(${plazaArt})` }}>{(Object.keys(WORLD_SCENES) as SceneId[]).map((id) => { const scene = WORLD_SCENES[id]; const position = placements[id]; const target = objectiveScene === id; return <button type="button" key={id} disabled={id === activeScene} aria-current={id === activeScene ? 'location' : undefined} aria-label={`前往${scene.title}`} className={`map-node ${id === activeScene ? 'active' : ''} ${scene.shared ? 'shared' : ''} ${target ? 'objective' : ''}`} style={{ left: `${position.x}%`, top: `${position.y}%` }} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); onSelect(id) }}><i>{id === 'plaza' ? <Home size={17} /> : id === 'duel' ? <Swords size={17} /> : id === 'weekly' ? <Trophy size={17} /> : <MapPin size={17} />}</i><span><strong>{scene.title}</strong><small>{id === activeScene ? '当前位置' : target ? '当前任务目标 · 点击前往' : '点击前往'}</small></span></button> })}</div>
      <footer><span><i className="shared-dot" />共享世界</span><span><i />个人剧情与学习实例</span><strong>点击传送</strong></footer>
    </div>
  </section>
}

const npcChoices: Record<string, string[]> = {
  'wen-qiu': ['今日宗门有什么异动？', '我应该先修炼哪一项？', '打开今日任务卷宗'],
  'su-yan': ['账本是谁最后碰过的？', '酒馆后门昨夜发生了什么？', '让我查看酒馆委托'],
  'gu-qinghe': ['你看见了谁？', '按时间顺序再讲一遍', '我会保护你的证词'],
  'elder-xuan': ['我该如何组织证据链？', '模型结论的边界是什么？', '进入宗门公审卷宗'],
  'lu-jingchen': ['你为何掌握地下样本？', '这份交易想换什么？', '我只接受可验证证据'],
  'duel-guide': ['论剑如何判定胜负？', '傀儡对手会不会泄题？', '立即进入论剑'],
}

function CinematicDialogue({ interaction, serverUrl, token, onAction, onClose }: { interaction: WorldInteraction; serverUrl: string; token: string; onAction: () => void; onClose: () => void }) {
  const choices = npcChoices[interaction.id] || ['你知道这里发生了什么吗？', '我接下来该去哪里？', '结束交谈']
  const portrait = characterArt(interaction.id)
  const [content, setContent] = useState(interaction.description || `${interaction.label}正在等你开口。`)
  const [source, setSource] = useState<'scene' | 'llm' | 'fallback'>('scene')
  const [busy, setBusy] = useState(false)
  const ask = useCallback(async (choice: string, index: number) => {
    if (index === 2 && /打开|进入|卷宗|论剑/.test(choice)) { onAction(); return }
    if (choice === '结束交谈') { onClose(); return }
    setBusy(true)
    try {
      const base = serverUrl.replace(/\/$/, '')
      const [seasonResponse, progressResponse] = await Promise.all([
        fetch(`${base}/api/season/current`),
        fetch(`${base}/api/season/progress`, { headers: { Authorization: `Bearer ${token}` } }),
      ])
      if (!seasonResponse.ok || !progressResponse.ok) throw new Error('剧情阵眼没有回应')
      const season = await seasonResponse.json() as StorySeason
      const progress = await progressResponse.json() as StoryState
      const day = Number(progress.progress?.current_day || 1)
      const chapter = season.chapters.find((item) => item.day === day) || season.chapters[0]
      const knownEvidence = progress.events.filter((item) => item.event_key.startsWith('hotspot:')).slice(-6).map((item) => item.event_key)
      setContent('')
      const response = await fetch(`${base}/api/season/dialogue`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ chapterId: chapter.id, npcId: interaction.id, choice, knownEvidence }) })
      const result = await consumeModelStream(response, (nextContent, nextSource) => {
        setContent(nextContent)
        setSource(nextSource)
      })
      setContent(result.content)
      setSource(result.source)
    } catch (caught) {
      setContent(caught instanceof Error ? `${caught.message}。${interaction.description || '先在附近寻找可核验证据。'}` : interaction.description || '先在附近寻找可核验证据。')
      setSource('fallback')
    } finally { setBusy(false) }
  }, [interaction, onAction, onClose, serverUrl, token])
  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if (busy) return
      const index = Number(event.key) - 1
      if (index >= 0 && index < choices.length) ask(choices[index], index)
    }
    window.addEventListener('keydown', keyboard)
    return () => window.removeEventListener('keydown', keyboard)
  }, [ask, busy, choices])
  return <section className="cinematic-dialogue" role="dialog" aria-modal="true">
    <div className="dialogue-cinema-bar top" />
    <button className="dialogue-close" title="结束交谈" onClick={onClose}><X size={18} /></button>
    <div className="dialogue-portrait"><div className="dialogue-avatar">{portrait ? <img src={portrait} alt={interaction.label} /> : <span>{interaction.label.slice(-1)}</span>}<i /></div><small>{WORLD_SCENES[interaction.sceneId].title}</small><strong>{interaction.label}</strong><em>关系尚浅 · 可通过任务与选择改变</em></div>
    <div className="dialogue-copy"><header><MessageCircle size={15} /><span>{source === 'llm' ? '动态对话' : source === 'fallback' ? '剧情回退' : '场景对话'}</span></header><p>{busy && !content ? '对方正在斟酌你的问题……' : content}</p><div className="dialogue-choices">{choices.map((choice, index) => <button key={choice} disabled={busy} onClick={() => ask(choice, index)}><kbd>{index + 1}</kbd><span>{choice}</span><ChevronRight size={15} /></button>)}</div><small>数字键 1-{choices.length} 选择 · Esc 结束交谈</small></div>
    <div className="dialogue-cinema-bar bottom" />
  </section>
}

function AuthGate({ serverUrl, setServerUrl, onSession }: { serverUrl: string; setServerUrl: (value: string) => void; onSession: (value: Session) => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login'); const [username, setUsername] = useState(''); const [password, setPassword] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false)
  const submit = async (event: FormEvent) => { event.preventDefault(); setBusy(true); setError(''); try { const res = await fetch(`${serverUrl.replace(/\/$/, '')}/api/auth/${mode}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) }); const data = await res.json(); if (!res.ok) throw new Error(data.error || '阵眼没有回应'); onSession(data) } catch (err) { setError(err instanceof Error ? err.message : '无法连接统一服务器') } finally { setBusy(false) } }
  return <main className="auth-world" style={{ '--auth-art': `url(${loginArt})` } as CSSProperties}><section className="auth-intro"><p>万象宗 · 一区</p><h1>万象问道</h1><strong>以代码为灵根，以模型为道途。</strong><span>注册后进入共享外门广场。你的修炼、论剑与交易都由统一服务器记录。</span></section><form className="auth-panel" onSubmit={submit}><div className="auth-tabs"><button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => setMode('login')}><span>入宗</span><small>登录</small></button><button type="button" className={mode === 'register' ? 'active' : ''} onClick={() => setMode('register')}><span>立道号</span><small>注册</small></button></div><label>统一服务器<input value={serverUrl} onChange={(e) => setServerUrl(e.target.value)} /></label><label>道号<input value={username} minLength={3} maxLength={24} onChange={(e) => setUsername(e.target.value)} placeholder="3-24 位字符" required /></label><label>口令<input type="password" value={password} minLength={8} onChange={(e) => setPassword(e.target.value)} placeholder="至少 8 位" required /></label>{error && <p className="auth-error">{error}</p>}<button className="enter-world" disabled={busy}>{busy ? '正在通传阵眼…' : mode === 'login' ? '登录并进入外门广场' : '注册道号并进入世界'}</button><small>统一服务器监听局域网地址；本机启动时会自动填入当前局域网 IP。</small></form></main>
}

function ChatPanel({ socket, messages }: { socket: Socket | null; messages: Chat[] }) {
  const [text, setText] = useState('')
  const [channel, setChannel] = useState<'world' | 'sect' | 'direct'>('world')
  const [targetName, setTargetName] = useState('')
  const [collapsed, setCollapsed] = useState(true)
  const [unread, setUnread] = useState(0)
  const knownMessageCount = useRef(messages.length)
  useEffect(() => {
    if (messages.length > knownMessageCount.current && collapsed) setUnread((value) => value + messages.length - knownMessageCount.current)
    knownMessageCount.current = messages.length
  }, [collapsed, messages.length])
  const label = channel === 'world' ? '世界' : channel === 'sect' ? '宗门' : '私聊'
  const visible = messages.filter((message) => message.channel === channel)
  const send = (event: FormEvent) => { event.preventDefault(); if (!text.trim() || (channel === 'direct' && !targetName.trim())) return; socket?.emit('chat:send', { channel, content: text, targetName }); setText('') }
  if (collapsed) return <button className="chat-toggle" title="展开聊天" onClick={() => { setCollapsed(false); setUnread(0) }}><MessageCircle size={18} /><span><small>{label}</small><strong>消息</strong></span>{unread > 0 && <b>{unread > 99 ? '99+' : unread}</b>}</button>
  return <aside className={`chat-panel ${channel === 'direct' ? 'has-target' : ''}`}><header><MessageCircle size={16} />{(['world', 'sect', 'direct'] as const).map((item) => <button type="button" key={item} className={channel === item ? 'active' : ''} onClick={() => setChannel(item)}>{item === 'world' ? '世界' : item === 'sect' ? '宗门' : '私聊'}</button>)}<button className="chat-collapse" title="收起聊天" onClick={() => setCollapsed(true)}><ChevronDown size={15} /></button></header>{channel === 'direct' && <input className="chat-target" value={targetName} maxLength={24} onChange={(event) => setTargetName(event.target.value)} placeholder="输入对方道号" />}<div className="chat-list">{visible.length ? visible.map((message) => <p key={message.id}><b>{message.sender.name}</b>{message.content}</p>) : <p className="chat-empty">{label}频道已开启。文明问道，勿扰同修。</p>}</div><form onSubmit={send}><input value={text} maxLength={400} onChange={(e) => setText(e.target.value)} placeholder={`发送${label}消息`} /><button aria-label="发送消息"><Send size={15} /></button></form></aside>
}

function WorldPanel({ kind, journey, socket, player, serverUrl, token, knowledge, onKnowledgeChange, onReward, onClose, onTrial }: { kind: PanelKind; journey: Journey; socket: Socket | null; player: Session['player']; serverUrl: string; token: string; knowledge: KnowledgeState; onKnowledgeChange: (id: string, stage: number) => void; onReward: (player: { score: number; stones: number }) => void; onClose: () => void; onTrial: (key: TrialKey) => void }) {
  const [notice, setNotice] = useState('')
  const titles = { workshop: ['洞府工坊', '把课程落成真正可运行的项目'], skills: ['藏经阁', '选择本次修炼携带的功法'], duel: ['论剑坪', '以知识和调试能力分胜负'], friends: ['道友录', '查看同区在线修士'] } as const
  const panelArt = { workshop: workshopArt, skills: libraryArt, duel: duelArt, friends: plazaArt }[kind]
  return <section className="world-panel-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><div className="world-panel" style={{ '--panel-art': `url(${panelArt})` } as CSSProperties}><header><div><span>万象宗 · 外门设施</span><h2>{titles[kind][0]}</h2><p>{titles[kind][1]}</p></div><button title="关闭" onClick={onClose}><X size={19} /></button></header>
    {kind === 'workshop' && <WorkshopBoard playerId={player.id} journey={journey} serverUrl={serverUrl} token={token} onTrial={onTrial} onNotice={setNotice} />}
    {kind === 'skills' && <KnowledgeAtlas knowledge={knowledge} onKnowledgeChange={onKnowledgeChange} onTrial={onTrial} />}
    {kind === 'duel' && <DuelArena socket={socket} player={player} onReward={onReward} onNotice={setNotice} />}
    {kind === 'friends' && <div className="facility-body friends-body"><div className="friend-row"><i /><span><strong>当前只有你在线</strong><small>邀请同一局域网的道友注册后，会实时出现在广场和这里。</small></span></div><button onClick={() => setNotice('已刷新在线状态：当前 1 人。')}>刷新在线状态</button></div>}
    {notice && <footer className="facility-notice">{notice}</footer>}
  </div></section>
}

function KnowledgeAtlas({ knowledge, onKnowledgeChange, onTrial }: { knowledge: KnowledgeState; onKnowledgeChange: (id: string, stage: number) => void; onTrial: (key: TrialKey) => void }) {
  const [pathId, setPathId] = useState<PathId>('data')
  const [selectedId, setSelectedId] = useState('data-python')
  const [explanation, setExplanation] = useState('')
  const path = knowledgePaths.find((item) => item.id === pathId) || knowledgePaths[0]
  const selected = path.concepts.find((item) => item.id === selectedId) || path.concepts[0]
  const chapters = Array.from(new Set(path.concepts.map((item) => item.chapter)))
  const mastered = path.concepts.filter((item) => (knowledge[item.id] || 0) >= 5).length
  const submitExplanation = () => {
    const text = explanation.trim()
    if (text.length < 12) return
    onKnowledgeChange(selected.id, Math.min(5, (knowledge[selected.id] || 0) + 1))
    setExplanation('')
  }
  return <div className="atlas-board">
    <nav className="atlas-path-tabs" aria-label="AI 道途">
      {knowledgePaths.map((item) => <button key={item.id} className={`atlas-path-tab ${item.id === path.id ? 'active' : ''}`} style={{ '--atlas-accent': item.accent } as CSSProperties} onClick={() => { setPathId(item.id); setSelectedId(item.concepts[0].id); setExplanation('') }}><b>{item.icon}</b><span>{item.shortTitle}</span></button>)}
    </nav>
    <header className="atlas-heading"><div><span>知识星图 · {path.title}</span><h3>{path.summary}</h3></div><strong>{mastered}<small> / {path.concepts.length} 已掌握</small></strong></header>
    <div className="atlas-progress"><i style={{ width: `${(mastered / path.concepts.length) * 100}%`, background: path.accent }} /></div>
    <div className="atlas-layout">
      <div className="atlas-chapters">{chapters.map((chapter) => <section className="atlas-chapter" key={chapter}><h4>{chapter}</h4><div className="atlas-node-list">{path.concepts.filter((item) => item.chapter === chapter).map((node) => {
        const stage = knowledge[node.id] || 0
        const unlocked = isConceptUnlocked(node, knowledge)
        const status = stage >= 5 ? 'done' : unlocked ? 'current' : 'locked'
        return <button key={node.id} className={`atlas-node ${status} ${selected.id === node.id ? 'selected' : ''}`} disabled={!unlocked} onClick={() => { setSelectedId(node.id); setExplanation('') }}><i>{status === 'done' ? <CheckCircle2 size={14} /> : status === 'locked' ? <LockKeyhole size={14} /> : <CircleDot size={14} />}</i><span><b>{node.title}</b><small>{node.subtitle}</small></span><em>{stage}/5</em></button>
      })}</div></section>)}</div>
      <aside className="atlas-detail"><span className="atlas-detail-kicker">当前观照</span><h3>{selected.title}</h3><p>{selected.subtitle}</p><div className="atlas-contract"><b>任务契约</b><span>{selected.prompt}</span></div><div className="atlas-stage-list">{['观念理解', '代码观察', '局部实现', '本机运行', '费曼讲解'].map((label, index) => <span key={label} className={(knowledge[selected.id] || 0) > index ? 'done' : (knowledge[selected.id] || 0) === index ? 'active' : ''}><i>{index + 1}</i>{label}</span>)}</div>{selected.trial ? <button className="atlas-action" onClick={() => onTrial(selected.trial!)}>进入代码试炼 <ChevronRight size={15} /></button> : <><textarea className="atlas-explanation" value={explanation} onChange={(event) => setExplanation(event.target.value)} placeholder="用自己的话讲清楚它，至少写 12 个字…" /><button className="atlas-action" disabled={explanation.trim().length < 12 || (knowledge[selected.id] || 0) >= 5} onClick={submitExplanation}>{(knowledge[selected.id] || 0) >= 5 ? '本节点已掌握' : '提交费曼讲解'} <ChevronRight size={15} /></button></>}</aside>
    </div>
  </div>
}

function DuelArena({ socket, player, onReward, onNotice }: { socket: Socket | null; player: Session['player']; onReward: (player: { score: number; stones: number }) => void; onNotice: (value: string) => void }) {
  const [phase, setPhase] = useState<'idle' | 'queue' | 'battle' | 'settled'>('idle')
  const [remaining, setRemaining] = useState(60)
  const [opponent, setOpponent] = useState<DuelOpponent | null>(null)
  const [code, setCode] = useState('def is_even(value):\n    # TODO: 判断 value 是否为偶数，并返回布尔值\n    pass\n\nprint(is_even(42))')
  const [result, setResult] = useState('')
  const [won, setWon] = useState<boolean | null>(null)
  const [battleRemaining, setBattleRemaining] = useState(0)
  const botSeconds = opponent ? Math.max(18, 48 - (opponent.difficulty - 1) * 5) : 0
  useEffect(() => {
    if (!socket) return
    const matched = (next: DuelOpponent) => { setOpponent(next); setBattleRemaining(next.isBot ? Math.max(18, 48 - (next.difficulty - 1) * 5) : 0); setPhase('battle'); setResult(next.isBot ? '同题卷轴已展开。请在傀儡完成推演前通过本机测试。' : '已匹配真人道友。首个通过同题测试者胜出。') }
    const rewarded = (data: { player?: { score: number; stones: number }; reward?: { score: number; stones: number } }) => {
      if (data.player) onReward(data.player)
      const reward = data.reward
      if (reward?.score) setResult((message) => `${message} 获得 ${reward.score} 道行、${reward.stones} 灵石。`)
    }
    socket.on('duel:match', matched)
    socket.on('duel:reward', rewarded)
    socket.on('duel:opponent-won', () => { setWon(false); setPhase('settled'); setResult('对手先一步通过了同题测试。本场不扣除你的道行与灵石。') })
    socket.on('duel:error', onNotice)
    return () => { socket.off('duel:match', matched); socket.off('duel:reward', rewarded); socket.off('duel:opponent-won'); socket.off('duel:error', onNotice) }
  }, [onNotice, onReward, socket])
  useEffect(() => {
    if (phase !== 'queue') return
    const startedAt = Date.now()
    const timer = window.setInterval(() => setRemaining(Math.max(0, 60 - Math.floor((Date.now() - startedAt) / 1000))), 250)
    const fallback = window.setTimeout(() => socket?.emit('duel:fallback'), 61_000)
    return () => { window.clearInterval(timer); window.clearTimeout(fallback) }
  }, [phase, socket])
  useEffect(() => {
    if (phase !== 'battle' || !opponent?.isBot || won !== null) return
    const startedAt = Date.now()
    const interval = window.setInterval(() => setBattleRemaining(Math.max(0, botSeconds - Math.floor((Date.now() - startedAt) / 1000))), 250)
    const timer = window.setTimeout(() => {
      setWon(false); setPhase('settled'); setResult(`${opponent.name} 先一步通过了同题卷轴。本场不扣除你的道行与灵石。`); socket?.emit('duel:claim', { won: false })
    }, botSeconds * 1000)
    return () => { window.clearInterval(interval); window.clearTimeout(timer) }
  }, [botSeconds, opponent, phase, socket, won])
  const queue = () => { if (!socket?.connected) return onNotice('阵眼未连接，暂时无法进入论剑队列。'); setRemaining(60); setOpponent(null); setResult('正在向同区道友发起匹配…'); setWon(null); setPhase('queue'); socket.emit('duel:queue') }
  const cancel = () => { socket?.emit('duel:cancel'); setPhase('idle'); setResult('已离开论剑候场。') }
  const run = async () => {
    const execution = window.wendao ? await window.wendao.runPython({ code, command: 'python' }) : { ok: code.includes('is_even'), stdout: 'True', stderr: '' }
    if (execution.ok && execution.stdout.trim() === 'True') { setWon(true); setPhase('settled'); setResult('你先一步通过同题测试，论剑胜出。'); socket?.emit('duel:claim', { won: true }) }
    else setResult(`尚未通过同题测试。期望输出 True。${execution.stderr || execution.stdout}`)
  }
  if (phase === 'idle') return <div className="duel-arena"><div className="duel-banner"><Swords /><span><strong>同题论剑</strong><small>真人优先匹配；60 秒无人应战时，将由试炼傀儡补位。</small></span></div><div className="duel-rules"><p><b>同题代码</b>双方都必须通过本机 Python 测试</p><p><b>傀儡标识</b>所有机器人会明确标注，不伪装真人</p><p><b>胜败代价</b>胜得道行灵石，败不扣已有资产</p></div><button onClick={queue}><Swords size={15} />进入候场</button></div>
  if (phase === 'queue') return <div className="duel-arena duel-queue"><Clock3 /><strong>正在匹配同区道友</strong><b>{remaining}s</b><p>60 秒内优先寻找真人对手；倒计时结束后会唤醒与你境界相称的试炼傀儡。</p><button onClick={cancel}>取消候场</button></div>
  return <div className="duel-arena duel-battle"><header><div><span>{opponent?.isBot ? '试炼傀儡 · 明示身份' : '真人道友 · 同题论剑'}</span><strong>{opponent?.name}</strong><small>{opponent?.realm} · 道行 {opponent?.score}</small></div>{opponent?.isBot && <div className="duel-timer"><Clock3 size={15} /><b>{phase === 'battle' ? `${battleRemaining}s` : won ? '胜' : '负'}</b></div>}</header><div className="duel-code"><div><p>同题卷轴：实现 <code>is_even</code>，并输出 <code>True</code></p><textarea value={code} spellCheck={false} disabled={phase !== 'battle'} onChange={(event) => setCode(event.target.value)} /><button disabled={phase !== 'battle'} onClick={run}><Wrench size={15} />提交本机测试</button></div><aside>{opponent?.isBot ? <Bot size={25} /> : <Users size={25} />}<strong>{opponent?.name}</strong><small>{opponent?.isBot ? `难度 ${opponent?.difficulty} · 试炼傀儡` : '真人道友 · 首个通过者胜出'}</small><p>{phase === 'battle' ? opponent?.isBot ? `傀儡正在推演。预计 ${battleRemaining} 秒完成。` : '双方都在本机完成同一段 Python 代码，首个通过者胜出。' : won ? '你的代码先通过了验证。' : '本轮已结束，继续修炼后可再次挑战。'}</p></aside></div>{result && <p className={`duel-result ${won ? 'won' : won === false ? 'lost' : ''}`}>{won === true ? <Trophy size={16} /> : won === false ? <ShieldCheck size={16} /> : <ChevronUp size={16} />}{result}</p>}<button className="duel-return" onClick={() => { socket?.emit('duel:leave'); setPhase('idle'); setOpponent(null); setWon(null); setResult('') }}>返回论剑坪</button></div>
}

function WorkshopBoard({ playerId, journey, serverUrl, token, onTrial, onNotice }: { playerId: string; journey: Journey; serverUrl: string; token: string; onTrial: (key: TrialKey) => void; onNotice: (value: string) => void }) {
  const [workspaceProject, setWorkspaceProject] = useState<string | null>(null)
  const completed = journey.steps
  const active = nextTrial(completed)
  const completedCount = completed.length
  const activeTitles: Record<TrialKey, string> = { foundation: '凝气：函数与平均值', normalize: '摄取：数据归一化', summary: '推演：统计摘要', feature: '交付：选择关键指标' }
  const activeDetails: Record<TrialKey, string> = { foundation: '先让本机 Python 跑通一个可复用函数。', normalize: '把原始数值映射到统一的 0-1 区间。', summary: '将一组数据整理成可读的统计摘要。', feature: '用指标做出可解释的模型选择。' }
  const milestones: { key: TrialKey; label: string; reward: string }[] = [
    { key: 'foundation', label: '函数与平均值', reward: '+20 道行' },
    { key: 'normalize', label: '数据归一化', reward: '+30 道行' },
    { key: 'summary', label: '统计摘要', reward: '+35 道行' },
    { key: 'feature', label: '关键指标选择', reward: '+45 道行' },
  ]
  return <div className="workshop-board">
    <section className="workshop-hero">
      <div className="project-seal"><BarChart3 size={26} /></div>
      <div><span>当前主线工程 · 第一卷</span><h3>Python 数据洞察</h3><p>从原始数据到可解释结论。每一步都必须通过本机 Python 的真实验证。</p></div>
      <strong>{completedCount} <small>/ 4 里程碑</small></strong>
    </section>
    <div className="workshop-columns">
      <section className="milestone-list">
        {milestones.map((milestone, index) => {
          const done = completed.includes(milestone.key)
          const current = active === milestone.key
          const locked = !done && !current
          return <button key={milestone.key} className={`${done ? 'done' : ''} ${current ? 'current' : ''} ${locked ? 'locked' : ''}`} disabled={locked} onClick={() => current ? onTrial(milestone.key) : onNotice(done ? `该节点已收录：${milestone.label}。可以回顾代码，但奖励不重复结算。` : '')}>
            <i>{done ? <CheckCircle2 size={16} /> : current ? <CircleDot size={16} /> : <LockKeyhole size={15} />}</i><span><b>第 {index + 1} 式 · {milestone.label}</b><small>{done ? '已悟道 · 卷宗已归档' : current ? '当前可修炼 · 点击进入' : '需完成前一式'}</small></span><em>{milestone.reward}</em>
          </button>
        })}
      </section>
      <aside className="workshop-next">
        <span>{active ? '下一步修炼' : '本卷圆满'}</span>
        <strong>{active ? activeTitles[active] : 'Python 数据洞察已结项'}</strong>
        <p>{active ? activeDetails[active] : '你已完成第一个可运行项目的核心链路。下一卷“手写数字识别”将开放。'}</p>
        {active ? <button onClick={() => onTrial(active)}>继续修炼 <ChevronRight size={15} /></button> : <button onClick={() => onNotice('手写数字识别已解锁：将在下一次更新中接入数据集、训练曲线与模型评测。')}>查看下一卷 <ChevronRight size={15} /></button>}
      </aside>
    </div>
    <section className="project-shelf">
      <article className="shelf-item active"><Database size={19} /><div><span>已在修</span><strong>Python 数据洞察</strong><small>函数 · 数据清洗 · 特征理解 · 可解释结论</small></div><b>{completedCount}/4</b><button className="shelf-open" title="打开项目工作区" onClick={() => setWorkspaceProject('python-data-insight')}><Code2 size={15} /></button></article>
      <article className={completedCount === 4 ? 'shelf-item unlockable' : 'shelf-item'} onClick={() => completedCount === 4 ? setWorkspaceProject('digit-classifier') : onNotice('完成 Python 数据洞察四个里程碑后，手写数字识别项目才会开放。')}><BrainCircuit size={19} /><div><span>{completedCount === 4 ? '已解锁' : '筑基后开放'}</span><strong>手写数字识别</strong><small>训练集 · MLP/CNN · 评估指标</small></div>{completedCount === 4 ? <ChevronRight size={17} /> : <LockKeyhole size={16} />}</article>
      <article className={completedCount === 4 ? 'shelf-item unlockable' : 'shelf-item'} onClick={() => completedCount === 4 ? setWorkspaceProject('rag-assistant') : onNotice('完成 Python 数据洞察四个里程碑后，知识库问答助手会开放项目骨架。')}><BookOpen size={19} /><div><span>{completedCount === 4 ? '已解锁' : '筑基后开放'}</span><strong>知识库问答助手</strong><small>文档切分 · RAG · 召回评测</small></div>{completedCount === 4 ? <ChevronRight size={17} /> : <LockKeyhole size={16} />}</article>
    </section>
    {workspaceProject && <GuidedWorkspace playerId={playerId} projectId={workspaceProject} serverUrl={serverUrl} token={token} onClose={() => setWorkspaceProject(null)} onNotice={onNotice} />}
  </div>
}

function ProjectWorkspace({ projectId, serverUrl, token, onClose, onNotice, onTestPassed, onFeynmanPassed }: { projectId: string; serverUrl: string; token: string; onClose: () => void; onNotice: (value: string) => void; onTestPassed?: () => void; onFeynmanPassed?: () => void }) {
  const projectTitles: Record<string, { title: string; realm: string }> = {
    'python-data-insight': { title: '灵脉账影：异常交易识别', realm: '数据与传统机器学习 · 第一卷' },
    'digit-classifier': { title: '手写数字识别', realm: '深度学习 · 第二卷' },
    'rag-assistant': { title: '知识库问答助手', realm: '大模型应用 · 第三卷' },
  }
  const fallbackFiles: Record<string, Record<string, string>> = {
    'python-data-insight': {
      'main.py': 'from pathlib import Path\n\nimport pandas as pd\nfrom sklearn.linear_model import LogisticRegression\nfrom sklearn.model_selection import train_test_split\n\nDATA_FILE = Path(__file__).parent / "data" / "ledger_anomalies.csv"\n\ndef load_ledger(path=DATA_FILE):\n    return pd.read_csv(path)\n\ndef deduplicate_transactions(frame):\n    return frame.drop_duplicates(subset=["transaction_id"]).copy()\n\ndef prepare_features(frame):\n    clean = deduplicate_transactions(frame)\n    clean["amount"] = clean["amount"].fillna(clean["amount"].median())\n    return clean, clean[["amount", "quantity", "hour", "missing_flag"]], clean["label"]\n\ndef train_model(frame):\n    clean, features, labels = prepare_features(frame)\n    x_train, x_test, y_train, y_test = train_test_split(features, labels, test_size=0.3, random_state=42, stratify=labels)\n    model = LogisticRegression(max_iter=500).fit(x_train, y_train)\n    return model, clean\n\nif __name__ == "__main__":\n    model, clean = train_model(load_ledger())\n    print(f"clean_rows={len(clean)}")\n',
      'README.md': '# 灵脉账影：异常交易识别\n\n使用 Pandas 与 scikit-learn 完成数据读取、清洗、特征构造、分类和评估。\n',
      'requirements.txt': 'numpy>=1.26,<3\npandas>=2.1,<3\nscikit-learn>=1.4,<2\nmatplotlib>=3.8,<4\n',
      'data/ledger_anomalies.csv': 'transaction_id,source,category,amount,quantity,hour,missing_flag,label\nT-101,tavern,herb,128,4,19,0,0\nT-104,tavern,herb,980,18,23,0,1\nT-104,tavern,herb,980,18,23,0,1\nT-105,warehouse,herb,,6,12,1,1\nT-106,warehouse,ore,4720,3,12,0,1\n',
      'tests/test_main.py': 'from main import deduplicate_transactions, load_ledger, prepare_features\n\ndef test_deduplication_contract():\n    clean = deduplicate_transactions(load_ledger())\n    assert clean["transaction_id"].is_unique\n\ndef test_preparation_contract():\n    clean, features, labels = prepare_features(load_ledger())\n    assert not features["amount"].isna().any()\n    assert len(features) == len(labels)\n',
    },
    'digit-classifier': {
      'main.py': "def predict(features):\n    # TODO: 根据输入特征返回一个 0-9 的数字\n    pass\n\n\nprint(predict([0, 1, 0]))\n",
      'README.md': '# 手写数字识别\n\n先完成一个不依赖第三方库的分类器骨架，再接入 NumPy、MLP 或 CNN。\n',
      'tests/test_main.py': 'from main import predict\n\ndef test_predict_returns_digit():\n    assert isinstance(predict([0, 1, 0]), int)\n    assert 0 <= predict([0, 1, 0]) <= 9\n',
    },
    'rag-assistant': {
      'main.py': "def retrieve(query, documents):\n    # TODO: 返回与 query 最相关的文档\n    pass\n\n\nprint(retrieve('python', ['python basics', 'cooking']))\n",
      'README.md': '# 知识库问答助手\n\n先用规则完成可解释的检索，再接入 Embedding、RAG 和大模型服务。\n',
      'tests/test_main.py': "from main import retrieve\n\ndef test_retrieve():\n    assert retrieve('python', ['python basics', 'cooking']) == 'python basics'\n",
    },
  }
  const fileNames = projectId === 'python-data-insight' ? ['main.py', 'README.md', 'requirements.txt', 'data/ledger_anomalies.csv', 'tests/test_main.py'] : ['main.py', 'README.md', 'tests/test_main.py']
  const [activeFile, setActiveFile] = useState('main.py')
  const [files, setFiles] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [output, setOutput] = useState('等待运行本机测试…')
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState<{ stage: number; tests_passed: number; last_passed: boolean } | null>(null)
  const [explanation, setExplanation] = useState('')
  const [feynmanFeedback, setFeynmanFeedback] = useState('')
  useEffect(() => {
    let cancelled = false
    const fallback = fallbackFiles[projectId] || fallbackFiles['python-data-insight']
    const load = async () => {
      try {
        if (projectId === 'python-data-insight') {
          try {
            const datasetResponse = await fetch(`${serverUrl.replace(/\/$/, '')}/api/season/datasets/ledger_anomalies.csv`, { headers: { Authorization: `Bearer ${token}` } })
            if (datasetResponse.ok) {
              const dataset = await datasetResponse.json() as { content: string; version: string }
              if (window.wendao?.writeProjectFile) await window.wendao.writeProjectFile({ projectId, fileName: 'data/ledger_anomalies.csv', content: dataset.content })
              else localStorage.setItem(`wendao-workspace-${projectId}-data/ledger_anomalies.csv`, dataset.content)
            }
            const requirementsResponse = await fetch(`${serverUrl.replace(/\/$/, '')}/api/season/requirements`, { headers: { Authorization: `Bearer ${token}` } })
            if (requirementsResponse.ok) {
              const requirements = await requirementsResponse.json() as { content: string }
              if (window.wendao?.writeProjectFile) await window.wendao.writeProjectFile({ projectId, fileName: 'requirements.txt', content: requirements.content })
            }
          } catch { onNotice('服务器暂不可用，已继续使用本机缓存的数据集。') }
        }
        const loaded = window.wendao?.readProjectFile
          ? await Promise.all(fileNames.map(async (fileName) => [fileName, (await window.wendao!.readProjectFile({ projectId, fileName })).content] as const))
          : fileNames.map((fileName) => [fileName, localStorage.getItem(`wendao-workspace-${projectId}-${fileName}`) || fallback[fileName]] as const)
        if (!cancelled) setFiles(Object.fromEntries(loaded))
      } catch {
        if (!cancelled) setFiles(fallback)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [onNotice, projectId, serverUrl, token])
  useEffect(() => {
    let cancelled = false
    fetch(`${serverUrl.replace(/\/$/, '')}/api/projects/${projectId}/progress`, { headers: { Authorization: `Bearer ${token}` } })
      .then((response) => response.ok ? response.json() as Promise<{ progress: { stage: number; tests_passed: number; last_passed: boolean } }> : null)
      .then((data) => { if (!cancelled && data) setProgress(data.progress) })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [projectId, serverUrl, token])
  const reportRun = async (runKind: 'entry' | 'test', execution: PythonResult, startedAt: number) => {
    try {
      const response = await fetch(`${serverUrl.replace(/\/$/, '')}/api/projects/${projectId}/runs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ runKind, passed: execution.ok, output: execution.stderr || execution.stdout, durationMs: Date.now() - startedAt }),
      })
      if (response.ok) setProgress((await response.json() as { progress: { stage: number; tests_passed: number; last_passed: boolean } }).progress)
    } catch { onNotice('本次运行完成，但服务器暂时未记录运行履历。') }
  }
  const submitFeynman = async () => {
    setRunning(true)
    setFeynmanFeedback('正在请模型点评…')
    try {
      const response = await fetch(`${serverUrl.replace(/\/$/, '')}/api/projects/${projectId}/feynman`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ milestoneKey: 'foundation', answer: explanation }),
      })
      const result = await consumeModelStream(response, (content) => setFeynmanFeedback(`模型点评中：${content}`))
      const data = result.done
      if (typeof data?.passed !== 'boolean') throw new Error('模型没有返回有效的讲解结论。')
      setFeynmanFeedback(`${data.passed ? '讲解合格' : '继续推演'}：${data.feedback || result.content}`)
      if (data.progress) setProgress(data.progress)
      if (data.passed) { setExplanation(''); onFeynmanPassed?.() }
    } catch (error) { setFeynmanFeedback(error instanceof Error ? error.message : '讲解未能提交') } finally { setRunning(false) }
  }
  const code = files[activeFile] || ''
  const updateCode = (value?: string) => setFiles((current) => ({ ...current, [activeFile]: value || '' }))
  const run = async () => {
    setRunning(true)
    const startedAt = Date.now()
    if (window.wendao?.writeProjectFile) await Promise.all(Object.entries(files).map(([fileName, content]) => window.wendao!.writeProjectFile({ projectId, fileName, content })))
    const execution = window.wendao?.runProject
      ? await window.wendao.runProject({ projectId, entry: 'main.py', command: 'python' })
      : window.wendao?.runPython
        ? await window.wendao.runPython({ code: files['main.py'] || '', command: 'python' })
        : { ok: false, stdout: '', stderr: '请在 Electron 客户端中运行。' }
    setOutput(execution.ok ? `入口运行通过\n${execution.stdout || 'main.py 执行完成'}` : `入口运行失败\n${execution.stderr || execution.stdout || '请继续修复代码。'}`)
    await reportRun('entry', execution, startedAt)
    setRunning(false)
  }
  const test = async () => {
    setRunning(true)
    const startedAt = Date.now()
    if (window.wendao?.writeProjectFile) await Promise.all(Object.entries(files).map(([fileName, content]) => window.wendao!.writeProjectFile({ projectId, fileName, content })))
    const execution = window.wendao?.testProject
      ? await window.wendao.testProject({ projectId, command: 'python' })
      : projectId === 'python-data-insight' && window.wendao?.runPython
        ? await window.wendao.runPython({ code: `${files['main.py'] || ''}\nassert mean([2, 4, 6]) == 4.0\nprint('TESTS_PASS 1')`, command: 'python' })
        : { ok: false, stdout: '', stderr: '测试套件需要在 Electron 客户端中运行。' }
    setOutput(execution.ok ? `测试通过\n${execution.stdout || 'TESTS_PASS'}` : `测试失败\n${execution.stderr || execution.stdout || '请继续修复代码。'}`)
    await reportRun('test', execution, startedAt)
    if (execution.ok) onTestPassed?.()
    setRunning(false)
  }
  const save = async () => {
    try {
      if (window.wendao?.writeProjectFile) {
        await Promise.all(Object.entries(files).map(([fileName, content]) => window.wendao!.writeProjectFile({ projectId, fileName, content })))
        const checkpoint = await window.wendao.checkpointProject({ projectId })
        onNotice(`检查点已保存：${checkpoint.stamp}`)
      } else {
        Object.entries(files).forEach(([name, content]) => localStorage.setItem(`wendao-workspace-${projectId}-${name}`, content))
        onNotice('项目工作区检查点已保存到本机。')
      }
    } catch (error) { onNotice(`保存失败：${error instanceof Error ? error.message : '未知错误'}`) }
  }
  const meta = projectTitles[projectId] || projectTitles['python-data-insight']
  return <section className="workspace-backdrop" role="dialog" aria-modal="true"><div className="workspace-shell">
    <header><div><span>洞府工作区 · {meta.realm}</span><h2>{meta.title}</h2><p>文件直接保存到本机项目目录；运行与检查点都由桌面端执行。</p></div><button title="关闭工作区" onClick={onClose}><X size={19} /></button></header>
    <div className="workspace-grid">
      <nav className="workspace-files">{fileNames.map((name) => <button key={name} className={activeFile === name ? 'active' : ''} onClick={() => setActiveFile(name)}><Code2 size={14} /><span>{name}</span></button>)}</nav>
      <div className="workspace-editor">{loading ? <div className="workspace-loading">正在读取项目文件…</div> : <Editor height="100%" language={activeFile.endsWith('.md') ? 'markdown' : activeFile.endsWith('.py') ? 'python' : 'plaintext'} theme="vs-dark" value={code} onChange={updateCode} options={{ minimap: { enabled: false }, fontSize: 13, lineNumbers: 'on', wordWrap: 'on', padding: { top: 14 } }} />}</div>
      <aside className="workspace-inspector"><span>任务契约</span><h3>{projectId === 'python-data-insight' ? '清除重复交易、处理缺失金额，并保留可复现的特征处理流程' : '先让入口程序稳定运行，再补齐测试契约'}</h3><p>原始数据由服务器发布。只修改代码，不改标签或测试；完成后讲清你对实现思路的理解。</p><div className="workspace-actions"><button onClick={run} disabled={running || loading}><Wrench size={15} />{running ? '运行中…' : '运行入口文件'}</button><button onClick={test} disabled={running || loading}><ShieldCheck size={15} />运行测试</button><button onClick={save} disabled={loading}><CheckCircle2 size={15} />保存检查点</button></div><div className="workspace-feynman"><b>费曼验收</b><small>测试通过后，用自己的话讲清楚你为什么这样实现。</small><textarea value={explanation} onChange={(event) => setExplanation(event.target.value)} placeholder="说说你的实现思路和判断依据…" disabled={(progress?.tests_passed ?? 0) < 1} /><button onClick={submitFeynman} disabled={running || (progress?.tests_passed ?? 0) < 1 || explanation.trim().length < 12}>{running ? '模型点评中…' : '提交讲解'}</button>{feynmanFeedback && <p className={feynmanFeedback.startsWith('讲解合格') ? 'pass' : ''}>{feynmanFeedback}</p>}</div><div className="workspace-checkpoint"><b>服务端履历</b><span>测试通过 {progress?.tests_passed ?? 0} 次 · 最近状态 {progress?.last_passed ? '通过' : '未通过或暂无记录'}</span><small>目录：客户端启动目录\projects\{projectId}\</small></div></aside>
    </div>
    <footer className="workspace-console"><Terminal size={15} /><strong>运行输出</strong><pre>{output}</pre></footer>
  </div></section>
}

function StoryInstance({ playerId, serverUrl, token, onClose, onProgress, onReward }: { playerId: string; serverUrl: string; token: string; onClose: () => void; onProgress: (state: StoryState) => void; onReward: (player: { score: number; stones: number }) => void }) {
  const [season, setSeason] = useState<StorySeason | null>(null)
  const [story, setStory] = useState<StoryState>({ events: [], relations: [], daily: [] })
  const [viewingDay, setViewingDay] = useState<number | null>(null)
  const [tab, setTab] = useState<'scene' | 'tasks' | 'weekly'>('scene')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [dialogue, setDialogue] = useState('')
  const [dialogueSource, setDialogueSource] = useState<'llm' | 'fallback' | ''>('')
  const [workspaceOpen, setWorkspaceOpen] = useState(false)
  const [confirmChapter, setConfirmChapter] = useState(false)
  const [completingChapter, setCompletingChapter] = useState(false)
  const [notice, setNotice] = useState('')
  const [weeklyCode, setWeeklyCode] = useState("def audit_transactions(rows):\n    # TODO: 返回需要复核的交易编号列表\n    pass\n")
  const [weekly, setWeekly] = useState<Array<{ name: string; realm: string; score: number; duration_ms: number }>>([])
  const [weeklyResult, setWeeklyResult] = useState('')

  const refresh = async () => {
    try {
      const [seasonResponse, stateResponse] = await Promise.all([
        fetch(`${serverUrl.replace(/\/$/, '')}/api/season/current`),
        fetch(`${serverUrl.replace(/\/$/, '')}/api/season/progress`, { headers: { Authorization: `Bearer ${token}` } }),
      ])
      if (!seasonResponse.ok || !stateResponse.ok) throw new Error('卷宗阵眼暂不可用')
      const nextSeason = await seasonResponse.json() as StorySeason
      const nextState = await stateResponse.json() as StoryState
      const nextCurrentDay = Number(nextState.progress?.current_day || 1)
      setSeason(nextSeason)
      setStory(nextState)
      setViewingDay((day) => day ?? nextCurrentDay)
      onProgress(nextState)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '剧情卷宗读取失败')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void refresh() }, [serverUrl, token])
  const currentDay = Number(story.progress?.current_day || 1)
  const displayedDay = viewingDay ?? currentDay
  const chapter = season?.chapters.find((item) => item.day === displayedDay) || season?.chapters[0]
  const chapterArchive = chapter ? archiveForChapter(chapter, story) : null
  const isCurrentChapter = displayedDay === currentDay
  const isEditableChapter = isCurrentChapter && !story.progress?.completed && !chapterArchive?.completed
  const isArchivedChapter = !isEditableChapter
  const relations = new Map(story.relations.map((item) => [item.npc_id, Number(item.relation_level)]))
  const doneTasks = new Set(story.daily.map((item) => item.task_id))
  const sceneArt = chapter?.scene === 'tavern' ? tavernSceneArt : chapter?.scene === 'workshop' ? workshopArt : councilSceneArt
  const chosenChoice = chapter?.decision.choices.find((choice) => choice.id === chapterArchive?.choiceId)
  const displayedObjective = isEditableChapter ? story.objective : undefined
  const chapterTaskHistory = chapterArchive ? [
    { title: '收集两条证据', detail: `已归档 ${chapterArchive.evidence.length} 条可核验证据。`, done: chapterArchive.checklist.evidenceReady },
    { title: '作出剧情选择', detail: chosenChoice ? `选择：${chosenChoice.label}` : '剧情选择已归档。', done: chapterArchive.checklist.choiceDone },
    { title: '服务端边界复验', detail: '代码已在服务端执行器中通过复验。', done: chapterArchive.checklist.serverPassed },
    { title: '模型代码审查', detail: '模型审查是改进建议，不影响本章结案。', done: chapterArchive.checklist.codeReviewPassed },
    { title: '费曼讲解', detail: chapterArchive.checklist.feynmanPassed ? '讲解已提交并获得肯定反馈。' : '讲解已提交；反馈可用于后续复习。', done: chapterArchive.checklist.feynmanSubmitted },
  ] : []

  useEffect(() => {
    setDialogue('')
    setDialogueSource('')
    setNotice('')
    setConfirmChapter(false)
    setWorkspaceOpen(false)
  }, [displayedDay])

  const showChapter = (day: number) => {
    if (day > currentDay) return
    setViewingDay(day)
  }
  const event = async (eventKey: string, payload: unknown = {}) => {
    const response = await fetch(`${serverUrl.replace(/\/$/, '')}/api/season/events`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ eventKey, payload }) })
    const data = await response.json() as { error?: string; state?: StoryState; player?: { score: number; stones: number }; isNew?: boolean }
    if (!response.ok) throw new Error(data.error || '剧情事件未能记录')
    if (data.state) { setStory(data.state); onProgress(data.state) }
    if (data.player) onReward(data.player)
    return data
  }
  const speak = async (choice: string) => {
    if (!chapter || !isEditableChapter || !chapterArchive) return
    setDialogue('')
    setDialogueSource('')
    const response = await fetch(`${serverUrl.replace(/\/$/, '')}/api/season/dialogue`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ chapterId: chapter.id, choice, knownEvidence: chapterArchive.evidence }) })
    const result = await consumeModelStream(response, (nextContent, nextSource) => {
      setDialogue(nextContent)
      setDialogueSource(nextSource)
    })
    setDialogue(result.content)
    setDialogueSource(result.source)
  }
  const inspect = async (hotspot: StoryHotspot) => {
    if (!chapter) return
    if (!isEditableChapter) {
      setNotice(hotspot.kind === 'npc' ? '历史人物互动已封存，不会再次写入剧情进度。' : `归档证据：${hotspot.evidence}`)
      return
    }
    setNotice('')
    try {
      await event(`hotspot:${chapter.id}:${hotspot.id}`, { label: hotspot.label })
      if (hotspot.kind === 'npc') await speak(`我想问问你关于“${hotspot.label}”的事。`)
    } catch (caught) { setNotice(caught instanceof Error ? caught.message : '线索未能归档') }
  }
  const choose = async (choice: StoryChoice) => {
    if (!chapter || !isEditableChapter) return
    try {
      await event(`choice:${chapter.id}:${choice.id}`, { label: choice.label, effect: choice.effect })
      await speak(choice.label)
      setNotice(`选择已记录：${choice.effect}`)
    } catch (caught) { setNotice(caught instanceof Error ? caught.message : '选择未能记录') }
  }
  const completeChapter = async () => {
    if (!chapter || !isEditableChapter) return
    setCompletingChapter(true)
    try {
      const closingDay = chapter.day
      const response = await fetch(`${serverUrl.replace(/\/$/, '')}/api/season/chapters/${chapter.id}/complete`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } })
      const data = await response.json() as { error?: string; state?: StoryState; player?: { score: number; stones: number } }
      if (!response.ok) throw new Error(data.error || '结案条件尚未满足。')
      if (data.state) { setStory(data.state); onProgress(data.state) }
      if (data.player) onReward(data.player)
      setViewingDay(closingDay)
      setConfirmChapter(false)
      setNotice(closingDay >= (season?.chapters.length || 5)
        ? '第一季调查已结案，全部章节仍可在上方回看。'
        : `第 ${closingDay} 章已结案，第 ${closingDay + 1} 章已经解锁。你可以继续回看本章，准备好后再进入。`)
      await refresh()
    } catch (caught) {
      setConfirmChapter(false)
      setNotice(caught instanceof Error ? caught.message : '结案未能记录')
    } finally {
      setCompletingChapter(false)
    }
  }
  const loadWeekly = async () => {
    const response = await fetch(`${serverUrl.replace(/\/$/, '')}/api/season/weekly/leaderboard`)
    if (response.ok) setWeekly((await response.json() as { records: Array<{ name: string; realm: string; score: number; duration_ms: number }> }).records)
  }
  useEffect(() => { if (tab === 'weekly') void loadWeekly() }, [tab])
  const submitWeekly = async () => {
    setWeeklyResult('正在送入服务器沙箱…')
    try {
      const response = await fetch(`${serverUrl.replace(/\/$/, '')}/api/season/weekly/submit`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ code: weeklyCode }) })
      const data = await response.json() as { error?: string; passed?: boolean; score?: number; records?: Array<{ name: string; realm: string; score: number; duration_ms: number }> }
      if (!response.ok) throw new Error(data.error || '周赛提交失败')
      setWeeklyResult(data.passed ? `通过周赛验收，获得 ${data.score} 分。` : '代码未通过服务器复验，继续修炼后再提交。')
      if (data.records) setWeekly(data.records)
    } catch (caught) { setWeeklyResult(caught instanceof Error ? caught.message : '周赛暂不可用') }
  }

  if (loading) return <section className="story-backdrop"><div className="story-loading"><Sparkles size={26} /><strong>卷宗正在显形…</strong><span>读取章节、数据集和宗门状态</span></div></section>
  if (!season || !chapter || !chapterArchive) return <section className="story-backdrop"><div className="story-loading"><strong>{error || '当前没有可用剧情'}</strong><button onClick={onClose}>返回外门</button></div></section>
  return <section className="story-backdrop" role="dialog" aria-modal="true"><div className="story-shell">
    <header className="story-header">
      <div><span>万象宗 · 调查卷宗 / 第一季 {season.version}</span><h2>{season.title}</h2><p>{season.subtitle}</p></div>
      <div className="story-header-actions"><span className={`story-day ${isArchivedChapter ? 'archived' : ''}`}>{isArchivedChapter ? '历史回看 · ' : ''}第 {displayedDay} 章 / {season.chapters.length}</span><button title="关闭卷宗" onClick={onClose}><X size={19} /></button></div>
    </header>
    <nav className="story-tabs"><button className={tab === 'scene' ? 'active' : ''} onClick={() => setTab('scene')}><MapPin size={15} />主线卷宗</button><button className={tab === 'tasks' ? 'active' : ''} onClick={() => setTab('tasks')}><FileText size={15} />{isArchivedChapter ? '章节任务' : '今日修炼'}</button><button className={tab === 'weekly' ? 'active' : ''} onClick={() => setTab('weekly')}><Trophy size={15} />周赛榜</button></nav>
    <nav className="story-chapter-rail" aria-label="章节记录">
      {season.chapters.map((item) => {
        const archive = archiveForChapter(item, story)
        const unlocked = item.day <= currentDay
        const classes = [item.day === displayedDay ? 'active' : '', archive.completed ? 'done' : '', item.day === currentDay ? 'current' : ''].filter(Boolean).join(' ')
        return <button key={item.id} className={classes} disabled={!unlocked} onClick={() => showChapter(item.day)} title={unlocked ? `查看第 ${item.day} 章：${item.title}` : `第 ${item.day} 章尚未解锁`}>
          <i>{archive.completed ? <CheckCircle2 size={14} /> : unlocked ? <CircleDot size={13} /> : <LockKeyhole size={13} />}</i>
          <span><b>第 {item.day} 章</b><small>{archive.completed ? '已结案' : item.day === currentDay ? '当前调查' : '尚未解锁'}</small></span>
        </button>
      })}
    </nav>
    {tab === 'scene' && <div className="story-body">
      <div className={`story-scene ${isArchivedChapter ? 'archived' : ''}`} style={{ backgroundImage: `linear-gradient(90deg, rgba(4,12,18,.25), rgba(4,12,18,.08)), url(${sceneArt})` }}>
        <div className="scene-vignette" />
        <div className="scene-caption"><span>{isArchivedChapter ? '历史卷宗' : '主线调查'} · {chapter.focus}</span><h3>{chapter.title}</h3><p>{chapter.opening}</p></div>
        {chapter.hotspots.map((hotspot) => <button key={hotspot.id} className={`scene-hotspot ${hotspot.kind} ${isArchivedChapter ? 'archived' : ''}`} style={{ left: `${hotspot.x}%`, top: `${hotspot.y}%` }} onClick={() => inspect(hotspot)} title={isArchivedChapter ? `查看归档：${hotspot.label}` : `调查 ${hotspot.label}`}><i>{hotspot.kind === 'npc' ? <Users size={15} /> : hotspot.kind === 'evidence' ? <Search size={15} /> : <Sparkles size={15} />}</i><span>{hotspot.label}</span></button>)}
      </div>
      <aside className="story-sidebar">
        <section className="story-objective">
          <span>{isArchivedChapter ? '章节归档' : '当前唯一目标'}</span>
          <h3>{isArchivedChapter ? `第 ${chapter.day} 章${chapterArchive.completed ? '已结案' : '只读回看'}` : displayedObjective?.title || chapter.objective}</h3>
          <p>{isArchivedChapter ? chapter.objective : displayedObjective?.detail}</p>
          <small>数据集：{season.dataset.name} · {season.dataset.version}</small>
          {isArchivedChapter && displayedDay < currentDay ? <button onClick={() => showChapter(currentDay)}><Navigation size={15} />返回第 {currentDay} 章</button> : null}
          {isEditableChapter && (displayedObjective?.kind === 'code' || displayedObjective?.kind === 'code-review' || displayedObjective?.kind === 'explain') ? <button onClick={() => setWorkspaceOpen(true)}><Code2 size={15} />{displayedObjective.action}</button> : null}
        </section>
        <section className="chapter-checklist">
          <span className={chapterArchive.checklist.evidenceReady ? 'done' : ''}><i>{chapterArchive.checklist.evidenceReady ? <CheckCircle2 size={14} /> : '1'}</i>收集两条证据</span>
          <span className={chapterArchive.checklist.choiceDone ? 'done' : ''}><i>{chapterArchive.checklist.choiceDone ? <CheckCircle2 size={14} /> : '2'}</i>作出剧情选择</span>
          <span className={chapterArchive.checklist.serverPassed ? 'done' : ''}><i>{chapterArchive.checklist.serverPassed ? <CheckCircle2 size={14} /> : '3'}</i>通过服务端复验</span>
          <span className={chapterArchive.checklist.codeReviewPassed ? 'done' : ''}><i>{chapterArchive.checklist.codeReviewPassed ? <CheckCircle2 size={14} /> : '4'}</i>查看模型审查建议</span>
          <span className={chapterArchive.checklist.feynmanSubmitted ? 'done' : ''}><i>{chapterArchive.checklist.feynmanSubmitted ? <CheckCircle2 size={14} /> : '5'}</i>提交费曼讲解</span>
        </section>
        <section className="evidence-panel"><header><div><span>证据链</span><strong>{chapterArchive.evidence.length} 条</strong></div><small>{isArchivedChapter ? '历史归档' : '需要至少 2 条'}</small></header>{chapterArchive.evidence.length ? chapterArchive.evidence.map((item, index) => <p key={`${item}-${index}`}><b>{index + 1}</b>{item}</p>) : <div className="empty-evidence"><ScrollText size={18} /><span>调查场景中的账本、封条和证词会在这里归档。</span></div>}</section>
        <section className="choice-panel"><span>{chapter.decision.prompt}</span><strong>{isArchivedChapter ? chosenChoice ? `已归档选择：${chosenChoice.label}` : '本章选择记录不可修改' : chapterArchive.checklist.evidenceReady ? `关系等级 ${relations.get(chapter.npc) || 0} / 3` : '收集两条证据后解锁选择'}</strong>{chapter.decision.choices.map((choice) => <button className={choice.id === chapterArchive.choiceId ? 'recorded' : ''} disabled={!isEditableChapter || !chapterArchive.checklist.evidenceReady || chapterArchive.checklist.choiceDone} key={choice.id} onClick={() => choose(choice)}>{choice.label}<small>{choice.effect}</small></button>)}</section>
        {dialogue && <section className="npc-dialogue"><header><MessageCircle size={15} /><span>NPC 演出 · {dialogueSource === 'llm' ? '模型生成' : '固定回退'}</span></header><p>{dialogue}</p></section>}
        {notice && <p className="story-notice">{notice}</p>}
        {isArchivedChapter
          ? <button className="story-complete archived" disabled={displayedDay === currentDay} onClick={() => showChapter(currentDay)}>{story.progress?.completed && displayedDay === currentDay ? <><CheckCircle2 size={16} />第一季已结案</> : <><ChevronRight size={16} />进入第 {currentDay} 章</>}</button>
          : <button className="story-complete" disabled={!chapterArchive.checklist.ready} onClick={() => setConfirmChapter(true)}><CheckCircle2 size={16} />{chapterArchive.checklist.ready ? `提交第 ${displayedDay} 章结案` : '完成五项条件后结案'}</button>}
      </aside>
    </div>}
    {tab === 'tasks' && (isArchivedChapter ? <div className="story-taskboard">
      <section className="taskboard-intro"><span>第 {chapter.day} 章 · 历史任务</span><h3>{chapter.title}的结案记录</h3><p>以下状态来自服务端事件、代码复验、模型审查与费曼记录。历史章节仅供回看，不能再次提交。</p></section>
      <div className="taskboard-grid history-task-grid">{chapterTaskHistory.map((task, index) => <article className={`story-task-card ${task.done ? 'done' : ''}`} key={task.title}><span>{task.done ? '已归档' : '无完成记录'}</span><h4>{index + 1}. {task.title}</h4><p>{task.detail}</p><footer><b>{task.done ? '结案记录' : '未完成'}</b><span>{task.done ? <><CheckCircle2 size={14} />已完成</> : '只读状态'}</span></footer></article>)}</div>
      <div className="taskboard-project"><div><span>章节目标</span><h3>{chapter.objective}</h3><p>{chapter.opening}</p></div>{displayedDay < currentDay ? <button onClick={() => showChapter(currentDay)}><Navigation size={16} />返回第 {currentDay} 章</button> : <button onClick={() => setTab('scene')}><BookOpen size={16} />查看卷宗</button>}</div>
      <div className="sidequest-strip"><div><span>本章支线 · 历史记录</span><h4>{chapter.tavernQuest.title}</h4><p>{chapter.tavernQuest.detail}</p></div><strong>{story.events.some((item) => item.event_key === `sidequest:${chapter.id}:complete`) ? '已完成' : '无完成记录'} · +{chapter.tavernQuest.reward} 灵石</strong></div>
    </div> : <div className="story-taskboard">
      <section className="taskboard-intro"><span>今日修炼 · 自动记录</span><h3>任务由真实学习行为推进。</h3><p>无需领取，也不能手动完成；调查、对话、复验和讲解成功后自动结算灵石。</p></section>
      <p className="daily-purpose">每日任务用于复习与保持节奏，只奖励灵石，不替代主线能力成长。</p><div className="taskboard-grid">{(story.dailyTasks || season.dailyTasks || []).map((task) => <article className={`story-task-card ${doneTasks.has(task.id) ? 'done' : ''}`} key={task.id}><span>{doneTasks.has(task.id) ? '今日已完成' : '进行中'}</span><h4>{task.title}</h4><p>{task.detail}</p><footer><b>+{task.rewardStones} 灵石</b><span>{doneTasks.has(task.id) ? <><CheckCircle2 size={14} />已自动结算</> : '复习奖励 · 不计主线修为'}</span></footer></article>)}</div>
      <div className="taskboard-project"><div><span>当前主线下一步</span><h3>{story.objective?.title}</h3><p>{story.objective?.detail}</p></div>{story.objective?.kind === 'code' || story.objective?.kind === 'code-review' || story.objective?.kind === 'explain' ? <button onClick={() => setWorkspaceOpen(true)}><Code2 size={16} />{story.objective.action}</button> : <button onClick={() => setTab('scene')}><MapPin size={16} />返回主线卷宗</button>}</div>
      <div className="sidequest-strip"><div><span>本章支线 · 酒馆委托</span><h4>{chapter.tavernQuest.title}</h4><p>{chapter.tavernQuest.detail}</p></div><strong>{story.events.some((item) => item.event_key === `sidequest:${chapter.id}:complete`) ? '已完成' : '收集证据并作出选择后完成'} · +{chapter.tavernQuest.reward} 灵石</strong></div>
    </div>)}
    {tab === 'weekly' && <div className="weekly-board"><section className="weekly-hero"><span>本周同题竞技</span><h3>{season.weeklyChallenge.title}</h3><p>{season.weeklyChallenge.summary} 服务器会在 Docker 沙箱中重新运行你的代码。</p><div><strong>100</strong><small>满分 · 首通称号 {season.weeklyChallenge.rewardTitle}</small></div></section><div className="weekly-grid"><section className="weekly-editor"><textarea value={weeklyCode} spellCheck={false} onChange={(event) => setWeeklyCode(event.target.value)} /><button onClick={submitWeekly}><Trophy size={15} />提交周赛</button>{weeklyResult && <p className={weeklyResult.startsWith('通过') ? 'pass' : ''}>{weeklyResult}</p>}</section><section className="weekly-ranking"><header><span>灵脉榜 · 本周</span><button onClick={loadWeekly} title="刷新排行榜"><RotateCcw size={14} /></button></header>{weekly.length ? weekly.map((record, index) => <p key={`${record.name}-${index}`}><b>{index + 1}</b><span>{record.name}<small>{record.realm}</small></span><strong>{record.score}</strong></p>) : <div className="empty-evidence"><Trophy size={18} /><span>本周还没有通过记录。</span></div>}</section></div></div>}
    {confirmChapter && <div className="story-confirm-backdrop"><section className="story-confirm" role="dialog" aria-modal="true" aria-labelledby="story-confirm-title"><header><div><span>结案确认</span><h3 id="story-confirm-title">提交第 {chapter.day} 章结案</h3></div><button onClick={() => setConfirmChapter(false)} title="取消结案"><X size={17} /></button></header><p>提交后将解锁第 {Math.min(season.chapters.length, chapter.day + 1)} 章。本章仍会停留在界面中，之后也可以从章节记录随时回看。</p><div className="story-confirm-checks">{chapterTaskHistory.map((task) => <span key={task.title}><CheckCircle2 size={14} />{task.title}</span>)}</div><footer><button onClick={() => setConfirmChapter(false)}>继续检查</button><button onClick={completeChapter} disabled={completingChapter}><CheckCircle2 size={15} />{completingChapter ? '正在结案…' : '确认结案'}</button></footer></section></div>}
    {workspaceOpen && isEditableChapter && <GuidedWorkspace playerId={playerId} projectId={season.projectId} serverUrl={serverUrl} token={token} onClose={() => { setWorkspaceOpen(false); void refresh() }} onNotice={setNotice} onProgress={(state) => { const next = state as StoryState; setStory(next); onProgress(next) }} onReward={onReward} />}
  </div></section>
}

const trials: Record<TrialKey, { title: string; question: string; options: string[]; answer: number; insight: string; reasoning: string[]; initialCode: string; expected: string; tip: string; minimalExample: string }> = {
  foundation: { title: '凝气成形：函数与平均值', question: '一段可复用的 Python 函数，最准确的理解是？', options: ['只是一段不能传入数据的固定文字', '接收输入并返回结果的可复用规则', '只能在大模型训练时使用的特殊命令'], answer: 1, insight: '函数将输入映射为输出。', reasoning: ['求和', '除以数量', '返回结果'], initialCode: 'def mean(values):\n    # TODO: 返回 values 的平均值\n    pass\n\nprint(mean([2, 4, 6]))', expected: '4.0', tip: '检查函数是否真的返回了求和结果除以元素数量。', minimalExample: '最小示例：double(value) 接收一个数，返回 value * 2。把同样的“输入 → 规则 → 返回值”结构映射到当前函数。' },
  normalize: { title: '摄取灵材：数据归一化', question: '为什么在训练前常把数值特征缩放到相近范围？', options: ['让较大的数值不会无意间主导距离或梯度', '让 Python 运行得更快', '为了把所有数据都变成整数'], answer: 0, insight: '归一化让不同量纲的数据可以被公平比较。', reasoning: ['找到最小值', '按范围缩放', '检查边界'], initialCode: 'def normalize(values):\n    low, high = min(values), max(values)\n    return [(value - low) / (high - low) for value in values]\n\nprint(normalize([10, 20, 30]))', expected: '[0.0, 0.5, 1.0]', tip: '检查每个值是否都执行了 (value - low) / (high - low)。', minimalExample: '最小示例：把区间 [0, 10] 中的 5 映射为 (5 - 0) / (10 - 0) = 0.5。' },
  summary: { title: '推演阵图：统计摘要', question: '面对一组数值，哪个摘要最先帮助你判断数据规模和中心位置？', options: ['样本数量与平均值', '变量的文件名', '代码的行数'], answer: 0, insight: '描述统计是模型训练前理解数据的第一张地图。', reasoning: ['统计数量', '计算均值', '组织结果'], initialCode: "def describe(values):\n    return {'count': len(values), 'mean': sum(values) / len(values)}\n\nprint(describe([2, 4, 6]))", expected: "{'count': 3, 'mean': 4.0}", tip: '检查返回字典是否同时包含 count 和 mean。', minimalExample: "最小示例：{'count': len(values)} 会返回一个带固定字段名的摘要。" },
  feature: { title: '交付洞见：关键指标', question: '两个模型表现不同，选择主指标前最需要确认什么？', options: ['它是否贴合任务的真实风险与目标', '哪个名字更短', '哪个训练时间更长'], answer: 0, insight: '指标是决策尺度，不是装饰性的分数。', reasoning: ['读取指标', '比较数值', '给出选择'], initialCode: "def best_metric(metrics):\n    return max(metrics, key=metrics.get)\n\nprint(best_metric({'accuracy': 0.72, 'recall': 0.81}))", expected: 'recall', tip: 'max(mapping, key=mapping.get) 会比较值并返回对应的键。', minimalExample: "最小示例：max({'a': 1, 'b': 2}, key=data.get) 的目标是返回值最大的键。" },
}

type TrialResume = { phase: FirstLoopPhase; answer: number | null; code: string; result: string; explanation: string; hintLevel: number; localPassed: boolean; preflightDone: boolean; startedAt: number }
type FirstLoopCompletion = { card: AbilityCard; player?: { score: number; stones: number } }
const loadTrialResume = (key: string, initialCode: string): TrialResume => {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || 'null') as Partial<TrialResume> | null
    if (parsed) return { phase: parsed.phase ?? 0, answer: parsed.answer ?? null, code: parsed.code || initialCode, result: parsed.result || '', explanation: parsed.explanation || '', hintLevel: normalizeHintLevel(parsed.hintLevel), localPassed: Boolean(parsed.localPassed), preflightDone: Boolean(parsed.preflightDone), startedAt: parsed.startedAt || Date.now() }
  } catch { /* Start a clean resumable trial. */ }
  return { phase: 0, answer: null, code: initialCode, result: '', explanation: '', hintLevel: 0, localPassed: false, preflightDone: false, startedAt: Date.now() }
}

function TrialPanel({ trialKey, playerId, serverUrl, token, firstLoop = false, onClose, onComplete, onFirstLoopComplete }: { trialKey: TrialKey; playerId: string; serverUrl: string; token: string; firstLoop?: boolean; onClose: () => void; onComplete: (key: TrialKey) => void | Promise<void>; onFirstLoopComplete?: (data: FirstLoopCompletion) => void }) {
  const trial = trials[trialKey]
  const resumeKey = `wendao-trial-resume-${playerId}-${trialKey}`
  const initial = useRef(loadTrialResume(resumeKey, trial.initialCode)).current
  const [phase, setPhase] = useState<FirstLoopPhase>(initial.phase)
  const [answer, setAnswer] = useState<number | null>(initial.answer)
  const [code, setCode] = useState(initial.code)
  const [result, setResult] = useState(initial.result)
  const [explanation, setExplanation] = useState(initial.explanation)
  const [hintLevel, setHintLevel] = useState(initial.hintLevel)
  const [localPassed, setLocalPassed] = useState(initial.localPassed)
  const [preflightDone, setPreflightDone] = useState(initial.preflightDone)
  const [busy, setBusy] = useState(false)
  const [environment, setEnvironment] = useState<{ checking: boolean; found: boolean; command: string; version: string; packages: Record<string, boolean>; error?: string }>({ checking: true, found: false, command: localStorage.getItem('wendao-python-command') || 'python', version: '', packages: {} })
  const observePass = answer === trial.answer
  const base = serverUrl.replace(/\/$/, '')
  const track = useCallback((eventName: string, nextHintLevel?: number) => {
    void fetch(`${base}/api/learning-events`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ eventName, scope: trialKey, hintLevel: nextHintLevel, durationMs: Date.now() - initial.startedAt }) }).catch(() => undefined)
  }, [base, initial.startedAt, token, trialKey])

  const diagnose = useCallback(async (command?: string) => {
    if (!window.wendao?.diagnosePython) {
      setEnvironment({ checking: false, found: false, command: '', version: '', packages: {}, error: '本机 Python 试炼仅在万象问道桌面端可用。' })
      setPreflightDone(false)
      return
    }
    setEnvironment((current) => ({ ...current, checking: true }))
    const detected = command || localStorage.getItem('wendao-python-command') || (await window.wendao.detectPython()).command || 'python'
    const next = await window.wendao.diagnosePython({ command: detected })
    setEnvironment({ checking: false, found: next.found, command: next.command, version: next.python || next.version || '', packages: next.packages, error: next.error })
    if (!next.found) setPreflightDone(false)
    track('env_checked')
  }, [track])

  useEffect(() => { void diagnose() }, [diagnose])
  useEffect(() => {
    localStorage.setItem(resumeKey, JSON.stringify({ phase, answer, code, result, explanation, hintLevel, localPassed, preflightDone, startedAt: initial.startedAt } satisfies TrialResume))
  }, [answer, code, explanation, hintLevel, initial.startedAt, localPassed, phase, preflightDone, result, resumeKey])

  const selectInterpreter = async () => {
    const selection = await window.wendao?.selectPython()
    if (!selection || selection.canceled) return
    if (!selection.valid || !selection.command) {
      setEnvironment((current) => ({ ...current, error: selection.version || '所选文件不是可用的 Python 解释器。' }))
      return
    }
    localStorage.setItem('wendao-python-command', selection.command)
    await diagnose(selection.command)
  }

  const run = async () => {
    if (!window.wendao?.runPython || !environment.found) { setPreflightDone(false); return }
    setBusy(true)
    try {
      const execution = await window.wendao.runPython({ code, command: environment.command })
      const passed = execution.ok && execution.stdout.trim() === trial.expected
      setLocalPassed(passed)
      setResult(passed ? '本机 Python 测试通过。现在用自己的话讲清实现思路。' : `本机测试未通过。期望输出 ${trial.expected}。${execution.stderr || execution.stdout}`)
      if (!passed) track('local_failed')
    } finally { setBusy(false) }
  }

  const revealHint = (level: number) => {
    const next = normalizeHintLevel(Math.max(hintLevel, level))
    setHintLevel(next)
    track('hint_level_opened', next)
  }

  const submitExplanation = async () => {
    if (explanation.trim().length < 12 || busy) return
    setBusy(true)
    try {
      if (firstLoop) {
        const response = await fetch(`${base}/api/onboarding/first-loop/complete`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ explanation, hintLevel, durationMs: Date.now() - initial.startedAt, localPassed }) })
        const data = await response.json() as FirstLoopCompletion & { error?: string }
        if (!response.ok || !data.card) throw new Error(data.error || '首次修炼未能归档。')
        localStorage.removeItem(resumeKey)
        onFirstLoopComplete?.(data)
      } else {
        track('explanation_submitted', hintLevel)
        localStorage.removeItem(resumeKey)
        await onComplete(trialKey)
      }
    } catch (error) { setResult(error instanceof Error ? error.message : '讲解未能提交。') } finally { setBusy(false) }
  }

  useEffect(() => {
    const handleKeys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose() }
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault()
        if (phase === 2) void run()
        if (phase === 3) void submitExplanation()
      }
    }
    window.addEventListener('keydown', handleKeys)
    return () => window.removeEventListener('keydown', handleKeys)
  })

  if (!preflightDone) return <section className="trial-backdrop" role="dialog" aria-modal="true" aria-labelledby="trial-preflight-title"><div className="trial-room trial-preflight" style={{ '--trial-art': `url(${trialArt})` } as CSSProperties}><header><div><span>首次修炼 · 环境预检</span><h2 id="trial-preflight-title">准备本机 Python</h2></div><button onClick={onClose} title="暂离试炼"><X size={19} /></button></header><div className="preflight-body"><Terminal size={36} /><span>{environment.checking ? '正在检查解释器…' : environment.found ? 'Python 已可用' : 'Python 尚未就绪'}</span><h3>{environment.found ? `Python ${environment.version}` : '选择一个可运行的 Python 解释器'}</h3><p>{environment.error || (environment.found ? '首次试炼只使用 Python 标准能力；NumPy、Pandas 等项目依赖会在进入项目时继续检查。' : '修复环境后会回到当前步骤，已填写内容不会丢失。')}</p>{environment.found && <div className="preflight-packages">{['numpy', 'pandas', 'sklearn', 'matplotlib'].map((name) => <span className={environment.packages[name] ? 'ready' : ''} key={name}>{environment.packages[name] ? '已安装' : '项目后续需要'} · {name}</span>)}</div>}<div className="preflight-actions"><button disabled={environment.checking} onClick={() => void diagnose(environment.command)}><RotateCcw size={15} />重新检测</button><button disabled={environment.checking} onClick={() => void selectInterpreter()}><Terminal size={15} />选择解释器</button>{environment.found && <button className="primary" onClick={() => { setPreflightDone(true); track('task_opened') }}>开始首次修炼 <ChevronRight size={16} /></button>}</div></div></div></section>

  return <section className="trial-backdrop" role="dialog" aria-modal="true"><div className="trial-room" style={{ '--trial-art': `url(${trialArt})` } as CSSProperties}><header><div><span>{firstLoop ? '首次修炼 · 约 30 分钟' : '测灵台 · 个人试炼'}</span><h2>{trial.title}</h2></div><button onClick={onClose} title="暂离试炼，进度自动保存"><X size={19} /></button></header><div className="trial-steps"><b className={phase === 0 ? 'active' : ''}><Eye size={15} />理解</b><b className={phase === 1 ? 'active' : ''}><Sparkles size={15} />推演</b><b className={phase === 2 ? 'active' : ''}><Code2 size={15} />编码</b><b className={phase === 3 ? 'active' : ''}><MessageCircle size={15} />讲解</b></div>{phase === 0 && <div className="trial-content"><Eye size={34} /><p className="trial-kicker">先识其形，再问其理</p><h3>{trial.question}</h3><div className="trial-options">{trial.options.map((option, index) => <button key={option} className={answer === index ? `chosen ${index === trial.answer ? 'correct' : ''}` : ''} onClick={() => setAnswer(index)}>{option}</button>)}</div>{answer !== null && <p className={observePass ? 'trial-note pass' : 'trial-note'}>{observePass ? `理解正确。${trial.insight}` : '再检查一次：函数是否能够接收不同输入并产生对应结果？'}</p>}<button className="trial-command" disabled={!observePass} onClick={() => setPhase((current) => nextFirstLoopPhase(current, 1, { conceptPassed: observePass, localPassed }))}>进入推演 <ChevronRight size={17} /></button></div>}{phase === 1 && <div className="trial-content"><Sparkles size={34} /><p className="trial-kicker">从样本推导规律</p><h3>把思路整理成能被代码执行的顺序。</h3><div className="reasoning-strip">{trial.reasoning.map((item, index) => <span key={item}><b>{index + 1}</b>{item}</span>)}</div><p className="trial-note pass">{trial.insight} 现在让本机 Python 验证它。</p><button className="trial-command" onClick={() => setPhase((current) => nextFirstLoopPhase(current, 2, { conceptPassed: observePass, localPassed }))}>开始编码 <Hammer size={17} /></button></div>}{phase === 2 && <div className="trial-code"><div><p className="trial-kicker">本机 Python 验证</p><h3>修改代码，使输出严格为 <code>{trial.expected}</code></h3><textarea value={code} spellCheck={false} onChange={(event) => { setCode(event.target.value); setLocalPassed(false) }} /><div className="trial-run"><button disabled={busy} onClick={() => void run()}><Wrench size={16} />{busy ? '运行中…' : '运行试炼'}</button>{result && <p className={localPassed ? 'pass' : ''}>{result}</p>}</div>{result && !localPassed && <div className="trial-help"><button onClick={() => revealHint(1)}>1 · 定位失败</button>{hintLevel >= 1 && <p>先核对控制台的实际输出与期望值 <code>{trial.expected}</code>，再检查返回值是否被打印。</p>}<button disabled={hintLevel < 1} onClick={() => revealHint(2)}>2 · 概念提示</button>{hintLevel >= 2 && <p>{trial.tip}</p>}<button disabled={hintLevel < 2} onClick={() => revealHint(3)}>3 · 最小示例</button>{hintLevel >= 3 && <p>{trial.minimalExample}</p>}</div>}</div><aside><span>当前目标</span><strong>{trial.insight}</strong><small>测试失败不会扣除奖励。帮助会逐级展开，并记录到能力卡中。</small>{localPassed && <button className="trial-command" onClick={() => setPhase((current) => nextFirstLoopPhase(current, 3, { conceptPassed: observePass, localPassed }))}>进入讲解 <ChevronRight size={17} /></button>}</aside></div>}{phase === 3 && <div className="trial-content trial-explanation"><MessageCircle size={34} /><p className="trial-kicker">费曼讲解 · 必做但不评分卡关</p><h3>用自己的话说明这段函数如何从输入得到输出。</h3><textarea value={explanation} onChange={(event) => setExplanation(event.target.value)} placeholder="例如：函数接收什么、执行了什么规则、最后返回什么…" autoFocus /><small>模型点评只用于给出复习建议，无论评价结果如何，提交后都会完成首次修炼。</small>{result && !localPassed && <p className="trial-note">{result}</p>}<button className="trial-command" disabled={busy || explanation.trim().length < 12} onClick={() => void submitExplanation()}>{busy ? '正在归档…' : firstLoop ? '完成首次修炼' : '提交讲解'} <ChevronRight size={17} /></button></div>}</div></section>
}

function AbilityCardOverlay({ card, onClose }: { card: AbilityCard; onClose: () => void }) {
  return <div className="ability-card-backdrop" role="dialog" aria-modal="true" aria-labelledby="ability-card-title"><section className="ability-card"><header><div><span>首次修炼成果 · 默认私有</span><h2 id="ability-card-title">{card.title}</h2></div><button title="关闭能力卡" onClick={onClose}><X size={18} /></button></header><div className="ability-card-grid"><article><Eye size={18} /><span>掌握能力</span><strong>{card.capability}</strong></article><article><ShieldCheck size={18} /><span>验证结果</span><strong>{card.verification}</strong></article><article><Sparkles size={18} /><span>帮助依赖</span><strong>{card.hintLevel ? `展开到第 ${card.hintLevel} 级提示` : '独立完成，未展开提示'}</strong></article><article><MessageCircle size={18} /><span>讲解反馈</span><strong>{card.explanationQuality}</strong></article></div><blockquote>{card.feedback}</blockquote><footer><div><span>下一步</span><p>{card.nextAction}</p></div><button onClick={onClose}>进入外门世界 <ChevronRight size={17} /></button></footer></section></div>
}
