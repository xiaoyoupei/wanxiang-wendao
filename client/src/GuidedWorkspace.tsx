import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Editor from '@monaco-editor/react'
import type * as Monaco from 'monaco-editor'
import { AlertTriangle, BookOpen, Bot, Check, ChevronDown, ChevronRight, CircleAlert, Code2, Database, FileCheck2, FileCode2, Focus, FolderCog, History, MessageSquareText, Play, RefreshCw, Save, Send, ShieldCheck, Sparkles, Terminal, Trash2, X } from 'lucide-react'
import { PythonLanguageBridge } from './pythonLanguage'
import { consumeModelStream } from './modelStream'
import { apiFetch as fetch } from './i18n'

type Milestone = { key: string; chapter: number; title: string; contract: string; testName: string; expected: string; hints: string[] }
type MilestoneProgress = { milestone_key: string; local_runs: number; server_attempts: number; server_passed: boolean; last_output?: string }
type FeynmanProgress = { milestone_key: string; submitted?: boolean; passed: boolean; score: number; answer?: string; feedback?: string }
type CodeReviewProgress = { milestone_key: string; code_hash: string; passed: boolean; feedback: string; updated_at?: string }
type Environment = { found: boolean; command: string; python?: string; version?: string; packages: Record<string, boolean>; error?: string }
type WorkspaceView = 'code' | 'guide' | 'data' | 'tests' | 'more'
type SaveStatus = 'saved' | 'saving' | 'error'
type ValidationStatus = 'idle' | 'local-running' | 'local-failed' | 'server-running' | 'server-failed' | 'review-running' | 'review-failed' | 'complete'
type TutorMessage = { id: string; role: 'user' | 'assistant' | 'run'; content: string; source?: 'llm' | 'fallback'; createdAt: number }
type TestDiagnostic = { title: string; expected: string; actual: string; raw: string }
type SelectedCode = { content: string; startLine: number; endLine: number }
type Props = {
  playerId: string
  projectId: string
  serverUrl: string
  token: string
  onClose: () => void
  onNotice: (value: string) => void
  onProgress?: (state: unknown) => void
  onReward?: (player: { score: number; stones: number }) => void
}
type WorkspaceResume = { milestoneKey?: string; activeView?: WorkspaceView; explanation?: string; lastFailure?: TestDiagnostic | null; helpLevel?: number; inspectorTab?: 'task' | 'tutor' }
const loadWorkspaceResume = (key: string): WorkspaceResume => {
  try { return JSON.parse(localStorage.getItem(key) || '{}') as WorkspaceResume } catch { return {} }
}

const projectFiles = ['main.py', 'README.md', 'requirements.txt', 'data/ledger_anomalies.csv', 'tests/test_main.py']
const requiredPackages = ['numpy', 'pandas', 'sklearn', 'matplotlib'] as const
const fallbackEnvironment: Environment = { found: false, command: 'python', packages: {} }
const milestoneFunctions: Record<string, string> = {
  'load-and-deduplicate': 'deduplicate_transactions',
  'clean-missing-outliers': 'prepare_features',
  'visualize-and-compare': 'summarize_sources',
  'train-classifier': 'train_model',
  'evaluate-and-explain': 'evaluate_model',
}
const publicChecks: Record<string, string[]> = {
  'load-and-deduplicate': ['返回结果中的 transaction_id 必须唯一', '去重后应只保留一份重复交易', '传入的原始 DataFrame 不能被原地修改'],
  'clean-missing-outliers': ['amount 中不再包含缺失值', 'missing_flag 仍保留在特征中', '补值规则在 clean 与 features 中一致'],
  'visualize-and-compare': ['每个 source 都返回 count', '平均金额字段名为 mean_amount', '异常率字段名为 anomaly_rate'],
  'train-classifier': ['模型提供 predict 方法', '测试集与预测结果长度一致', 'label 不进入模型特征'],
  'evaluate-and-explain': ['返回 accuracy、precision、recall', 'confusion_matrix 为 2×2 列表', '无正例时也能稳定计算'],
}
const failureCopy: Record<string, Omit<TestDiagnostic, 'raw'>> = {
  'load-and-deduplicate': { title: '重复交易仍未被隔离', expected: 'transaction_id 唯一，且原始 DataFrame 保持不变。', actual: 'deduplicate_transactions 返回的数据仍包含重复交易；请检查去重方法的返回值是否被保存。' },
  'clean-missing-outliers': { title: '缺失金额尚未完成处理', expected: 'amount 无缺失值，同时保留 missing_flag。', actual: '当前特征中仍检测到缺失金额，或审计标记被移除。' },
  'visualize-and-compare': { title: '分组摘要结构不符合契约', expected: '每个 source 都包含 count、mean_amount、anomaly_rate。', actual: 'summarize_sources 的返回值缺少分组或必要字段。' },
  'train-classifier': { title: '基线模型尚未形成可验证结果', expected: '模型已拟合，测试集和预测长度一致，且 label 不泄漏。', actual: 'train_model 的返回结构、数据划分或特征选择未满足验收条件。' },
  'evaluate-and-explain': { title: '评估指标结构不完整', expected: '四项指标齐全，混淆矩阵为 2×2。', actual: 'evaluate_model 的返回字段或矩阵形状不符合契约。' },
}

function parseCsv(source: string) {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]
    if (char === '"' && quoted && source[index + 1] === '"') { field += '"'; index += 1; continue }
    if (char === '"') { quoted = !quoted; continue }
    if (char === ',' && !quoted) { row.push(field); field = ''; continue }
    if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && source[index + 1] === '\n') index += 1
      row.push(field); field = ''
      if (row.some((item) => item.length)) rows.push(row)
      row = []
      continue
    }
    field += char
  }
  if (field.length || row.length) { row.push(field); rows.push(row) }
  return { headers: rows[0] || [], rows: rows.slice(1) }
}

function diagnosticFor(milestone: Milestone, raw: string): TestDiagnostic {
  const copy = failureCopy[milestone.key] || { title: '当前步骤尚未通过', expected: milestone.expected, actual: '公开测试检测到当前实现仍不满足任务契约。' }
  return { ...copy, raw }
}

export function GuidedWorkspace({ playerId, projectId, serverUrl, token, onClose, onNotice, onProgress, onReward }: Props) {
  const workspaceResumeKey = `wendao-workspace-resume-${playerId}-${projectId}`
  const initialResume = useRef(loadWorkspaceResume(workspaceResumeKey)).current
  const [files, setFiles] = useState<Record<string, string>>({})
  const [activeView, setActiveView] = useState<WorkspaceView>(initialResume.activeView || 'code')
  const [definitions, setDefinitions] = useState<Milestone[]>([])
  const [milestones, setMilestones] = useState<MilestoneProgress[]>([])
  const [feynman, setFeynman] = useState<FeynmanProgress[]>([])
  const [codeReviews, setCodeReviews] = useState<CodeReviewProgress[]>([])
  const [storyMilestone, setStoryMilestone] = useState('')
  const [storyChapter, setStoryChapter] = useState(1)
  const [selectedMilestoneKey, setSelectedMilestoneKey] = useState(initialResume.milestoneKey || '')
  const [environment, setEnvironment] = useState<Environment>(fallbackEnvironment)
  const [environmentReady, setEnvironmentReady] = useState(false)
  const [environmentOpen, setEnvironmentOpen] = useState(false)
  const [environmentChecking, setEnvironmentChecking] = useState(true)
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [output, setOutput] = useState('在 main.py 完成当前函数，然后运行本机公开测试。')
  const [phase, setPhase] = useState<'edit' | 'local-pass' | 'review' | 'explain'>('edit')
  const [validationStatus, setValidationStatus] = useState<ValidationStatus>('idle')
  const [lastFailure, setLastFailure] = useState<TestDiagnostic | null>(initialResume.lastFailure || null)
  const [helpLevel, setHelpLevel] = useState(initialResume.helpLevel || 0)
  const [explanation, setExplanation] = useState(initialResume.explanation || '')
  const [feynmanFeedback, setFeynmanFeedback] = useState('')
  const [codeReviewFeedback, setCodeReviewFeedback] = useState('')
  const [selectedCode, setSelectedCode] = useState<SelectedCode | null>(null)
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved')
  const [inspectorTab, setInspectorTab] = useState<'task' | 'tutor'>(initialResume.inspectorTab || 'task')
  const [tutorMessages, setTutorMessages] = useState<TutorMessage[]>([])
  const [tutorInput, setTutorInput] = useState('')
  const [tutorLoading, setTutorLoading] = useState(false)
  const [aiConsentOpen, setAiConsentOpen] = useState(false)
  const [checkpointHistory, setCheckpointHistory] = useState<{ root: string; checkpoints: Array<{ stamp: string; path: string }> } | null>(null)
  const [languageStatus, setLanguageStatus] = useState('正在连接 Pyright…')
  const editorRef = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null)
  const monacoRef = useRef<typeof Monaco | null>(null)
  const languageRef = useRef<PythonLanguageBridge | null>(null)
  const environmentMenuRef = useRef<HTMLDivElement | null>(null)
  const decorationsRef = useRef<string[]>([])
  const onProgressRef = useRef(onProgress)
  const loadedRef = useRef(false)
  const lastSavedCodeRef = useRef('')
  const tutorKeyRef = useRef('')
  const tutorThreadRef = useRef<HTMLDivElement | null>(null)
  const tutorStickToLatestRef = useRef(true)
  const pendingTutorRef = useRef<{ question: string; error: string; codeExcerpt: string } | null>(null)
  const resumeTrackedRef = useRef(false)
  const base = serverUrl.replace(/\/$/, '')
  const trackLearning = useCallback((eventName: string, nextHintLevel?: number) => {
    void fetch(`${base}/api/learning-events`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ eventName, scope: selectedMilestoneKey || storyMilestone || projectId, hintLevel: nextHintLevel }) }).catch(() => undefined)
  }, [base, projectId, selectedMilestoneKey, storyMilestone, token])

  useEffect(() => { onProgressRef.current = onProgress }, [onProgress])
  useEffect(() => { if (!resumeTrackedRef.current && initialResume.milestoneKey) { resumeTrackedRef.current = true; trackLearning('resume_opened', initialResume.helpLevel) } }, [initialResume.helpLevel, initialResume.milestoneKey, trackLearning])
  useEffect(() => { setSelectedMilestoneKey('') }, [projectId])
  useEffect(() => {
    if (!environmentOpen) return
    const close = (event: PointerEvent) => {
      if (!environmentMenuRef.current?.contains(event.target as Node)) setEnvironmentOpen(false)
    }
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [environmentOpen])

  const refresh = useCallback(async () => {
    const [progressResponse, storyResponse] = await Promise.all([
      fetch(`${base}/api/projects/${projectId}/progress`, { headers: { Authorization: `Bearer ${token}` } }),
      fetch(`${base}/api/season/progress`, { headers: { Authorization: `Bearer ${token}` } }),
    ])
    if (progressResponse.ok) {
      const data = await progressResponse.json() as { definitions: Milestone[]; milestones: MilestoneProgress[]; feynman: FeynmanProgress[]; codeReviews: CodeReviewProgress[] }
      setDefinitions(data.definitions || [])
      setMilestones(data.milestones || [])
      setFeynman(data.feynman || [])
      setCodeReviews(data.codeReviews || [])
    }
    if (storyResponse.ok) {
      const data = await storyResponse.json() as { currentChapter?: number; progress?: { current_day?: number }; objective?: { milestoneKey?: string } }
      setStoryMilestone(data.objective?.milestoneKey || '')
      setStoryChapter(Number(data.currentChapter || data.progress?.current_day || 1))
      onProgressRef.current?.(data)
    }
  }, [base, projectId, token])

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const loaded = window.wendao?.readProjectFile
          ? await Promise.all(projectFiles.map(async (fileName) => [fileName, (await window.wendao!.readProjectFile({ projectId, fileName })).content] as const))
          : projectFiles.map((fileName) => [fileName, localStorage.getItem(`wendao-workspace-${projectId}-${fileName}`) || ''] as const)
        const nextFiles = Object.fromEntries(loaded)
        if (!cancelled) {
          setFiles(nextFiles)
          lastSavedCodeRef.current = nextFiles['main.py'] || ''
          loadedRef.current = true
        }
        await refresh()
        const detected = window.wendao?.detectPython ? await window.wendao.detectPython() : { found: false, command: 'python', version: '' }
        const selectedCommand = localStorage.getItem('wendao-python-command') || detected.command
        let diagnosed = window.wendao?.diagnosePython ? await window.wendao.diagnosePython({ command: selectedCommand }) : fallbackEnvironment
        if (!diagnosed.found && selectedCommand !== detected.command && detected.command && window.wendao?.diagnosePython) {
          localStorage.removeItem('wendao-python-command')
          diagnosed = await window.wendao.diagnosePython({ command: detected.command })
        }
        if (!cancelled) {
          setEnvironment(diagnosed)
          setEnvironmentReady(Boolean(diagnosed.found && requiredPackages.every((item) => diagnosed.packages[item])))
          setEnvironmentChecking(false)
        }
      } catch (error) {
        if (!cancelled) setOutput(error instanceof Error ? error.message : '工作区读取失败。')
      } finally { if (!cancelled) { setLoading(false); setEnvironmentChecking(false) } }
    }
    void load()
    return () => { cancelled = true; void languageRef.current?.dispose() }
  }, [projectId, refresh])

  const suggestedCurrent = definitions.find((item) => item.key === storyMilestone)
    || definitions.find((item) => !milestones.some((progress) => progress.milestone_key === item.key && Boolean(progress.server_passed)))
    || definitions.at(-1)
  const current = definitions.find((item) => item.key === selectedMilestoneKey) || suggestedCurrent
  const currentProgress = milestones.find((item) => item.milestone_key === current?.key)
  const currentExplanation = feynman.find((item) => item.milestone_key === current?.key)
  const currentReview = codeReviews.find((item) => item.milestone_key === current?.key)
  const explanationSubmitted = Boolean(currentExplanation?.submitted ?? currentExplanation)
  const explanationPassed = Boolean(currentExplanation?.passed)
  const serverPassed = Boolean(currentProgress?.server_passed)
  const reviewPassed = Boolean(currentReview?.passed)
  const currentRunnable = Boolean(current && current.chapter === storyChapter)
  const waitingForStoryAdvance = Boolean(current && !serverPassed && !currentRunnable)
  const completedMilestoneKeys = useMemo(() => {
    const verified = new Set(milestones.filter((item) => Boolean(item.server_passed)).map((item) => item.milestone_key))
    return new Set(feynman.filter((item) => Boolean(item.submitted ?? item) && verified.has(item.milestone_key)).map((item) => item.milestone_key))
  }, [feynman, milestones])
  const unlockedMilestoneKeys = useMemo(() => new Set(definitions.filter((item, index) => {
    if (item.chapter <= storyChapter) return true
    return definitions.slice(0, index).every((previous) => completedMilestoneKeys.has(previous.key))
  }).map((item) => item.key)), [completedMilestoneKeys, definitions, storyChapter])
  const mainCode = files['main.py'] || ''
  const tutorHistoryKey = current?.key ? `wendao-tutor-history-${projectId}-${current.key}` : ''

  useEffect(() => {
    if (!selectedMilestoneKey && suggestedCurrent?.key) setSelectedMilestoneKey(suggestedCurrent.key)
  }, [selectedMilestoneKey, suggestedCurrent?.key])

  useEffect(() => {
    if (!loadedRef.current || mainCode === lastSavedCodeRef.current) return
    setSaveStatus('saving')
    const timer = window.setTimeout(async () => {
      try {
        if (window.wendao?.writeProjectFile) await window.wendao.writeProjectFile({ projectId, fileName: 'main.py', content: mainCode })
        else localStorage.setItem(`wendao-workspace-${projectId}-main.py`, mainCode)
        lastSavedCodeRef.current = mainCode
        setSaveStatus('saved')
      } catch { setSaveStatus('error') }
    }, 2000)
    return () => window.clearTimeout(timer)
  }, [mainCode, projectId])

  useEffect(() => {
    if (!current?.key) return
    localStorage.setItem(workspaceResumeKey, JSON.stringify({ milestoneKey: current.key, activeView, explanation, lastFailure, helpLevel, inspectorTab } satisfies WorkspaceResume))
  }, [activeView, current?.key, explanation, helpLevel, inspectorTab, lastFailure, workspaceResumeKey])

  useEffect(() => {
    if (!tutorHistoryKey) return
    tutorKeyRef.current = tutorHistoryKey
    tutorStickToLatestRef.current = true
    try {
      const parsed = JSON.parse(localStorage.getItem(tutorHistoryKey) || '[]') as TutorMessage[]
      setTutorMessages(Array.isArray(parsed) ? parsed.filter((item) => item && typeof item.content === 'string') : [])
    } catch { setTutorMessages([]) }
  }, [tutorHistoryKey])

  useEffect(() => {
    if (!tutorHistoryKey || tutorKeyRef.current !== tutorHistoryKey) return
    localStorage.setItem(tutorHistoryKey, JSON.stringify(tutorMessages))
  }, [tutorHistoryKey, tutorMessages])

  useEffect(() => {
    if (inspectorTab !== 'tutor') return
    const frame = window.requestAnimationFrame(() => {
      const thread = tutorThreadRef.current
      if (thread) thread.scrollTop = thread.scrollHeight
    })
    return () => window.cancelAnimationFrame(frame)
  }, [inspectorTab, tutorHistoryKey])

  useEffect(() => {
    if (inspectorTab !== 'tutor' || !tutorStickToLatestRef.current) return
    const frame = window.requestAnimationFrame(() => {
      const thread = tutorThreadRef.current
      if (thread) thread.scrollTop = thread.scrollHeight
    })
    return () => window.cancelAnimationFrame(frame)
  }, [inspectorTab, tutorMessages])

  useEffect(() => {
    const restoringCurrent = initialResume.milestoneKey === current?.key
    setLastFailure(restoringCurrent ? initialResume.lastFailure || null : null)
    setHelpLevel(restoringCurrent ? initialResume.helpLevel || 0 : 0)
    setSelectedCode(null)
    setExplanation(currentExplanation?.answer || (restoringCurrent ? initialResume.explanation || '' : ''))
    setFeynmanFeedback(currentExplanation?.feedback ? `${explanationPassed ? '讲解合格' : '继续推演'}：${currentExplanation.feedback}` : '')
    setCodeReviewFeedback(currentReview?.feedback ? `${reviewPassed ? '代码审查通过' : '代码需要调整'}：${currentReview.feedback}` : '')
    if (serverPassed && !explanationSubmitted) {
      setPhase('explain')
      setValidationStatus(currentReview && !reviewPassed ? 'review-failed' : 'complete')
      setOutput(currentReview?.feedback ? `服务端复验已通过\n模型审查建议：${currentReview.feedback}\n请继续提交费曼讲解；模型建议不会阻塞结案。` : '本机测试与服务端复验已通过，现在请完成费曼讲解。模型点评不会阻塞结案。')
    } else if (serverPassed) {
      setPhase('explain')
      setValidationStatus('complete')
      setOutput('本步骤已完成，可以回看代码、验收条件和模型点评。')
    } else {
      setPhase('edit')
      setValidationStatus('idle')
      setOutput(`第 ${current?.chapter || 1} 章尚未运行本机公开测试。`)
    }
  }, [current?.key, currentExplanation?.answer, currentExplanation?.feedback, currentReview?.feedback, explanationSubmitted, initialResume.explanation, initialResume.helpLevel, initialResume.lastFailure, initialResume.milestoneKey, reviewPassed, serverPassed])

  const focusCurrentFunction = useCallback(() => {
    const editor = editorRef.current
    const monaco = monacoRef.current
    const functionName = current ? milestoneFunctions[current.key] : ''
    if (!editor || !monaco || !functionName) return
    const model = editor.getModel()
    const match = model?.findMatches(`def ${functionName}`, false, false, false, null, true)[0]
    if (!match) return
    const line = match.range.startLineNumber
    decorationsRef.current = editor.deltaDecorations(decorationsRef.current, [{ range: new monaco.Range(line, 1, line, 1), options: { isWholeLine: true, className: 'current-task-code-line', glyphMarginClassName: 'current-task-code-glyph', glyphMarginHoverMessage: { value: '当前任务从这里开始' } } }])
    editor.setPosition({ lineNumber: line, column: 1 })
    editor.revealLineInCenter(line)
    editor.focus()
  }, [current])

  useEffect(() => {
    if (activeView !== 'code') return
    const timer = window.setTimeout(focusCurrentFunction, 80)
    return () => window.clearTimeout(timer)
  }, [activeView, focusCurrentFunction])

  useEffect(() => {
    if (activeView === 'code') return
    editorRef.current = null
    monacoRef.current = null
    const service = languageRef.current
    languageRef.current = null
    void service?.dispose()
  }, [activeView])

  const startLanguageService = useCallback(async (command: string) => {
    const editor = editorRef.current
    const monaco = monacoRef.current
    if (!editor || !monaco) return
    await languageRef.current?.dispose()
    setLanguageStatus('正在连接 Pyright…')
    const service = new PythonLanguageBridge(monaco, editor, projectId, command || 'python', setLanguageStatus)
    languageRef.current = service
    try {
      await service.start('main.py', mainCode)
      setLanguageStatus('Pyright 已连接 · 输入对象后键入“.”可查看方法')
      focusCurrentFunction()
    } catch (error) { setLanguageStatus(error instanceof Error ? error.message : 'Pyright 启动失败') }
  }, [focusCurrentFunction, mainCode, projectId])

  const onEditorMount = async (editor: Monaco.editor.IStandaloneCodeEditor, monaco: typeof Monaco) => {
    editorRef.current = editor
    monacoRef.current = monaco
    editor.onDidChangeCursorSelection(({ selection }) => {
      const model = editor.getModel()
      if (!model || selection.isEmpty()) {
        setSelectedCode(null)
        return
      }
      const content = model.getValueInRange(selection)
      if (!content.trim()) {
        setSelectedCode(null)
        return
      }
      setSelectedCode({ content: content.slice(0, 5000), startLine: selection.startLineNumber, endLine: selection.endLineNumber })
      setInspectorTab('tutor')
    })
    await startLanguageService(environment.command || 'python')
  }

  const updateCode = (value?: string) => {
    const next = value || ''
    setFiles((items) => ({ ...items, 'main.py': next }))
    languageRef.current?.updateDocument(next)
  }

  const checkpoint = async () => {
    if (!window.wendao?.checkpointProject) return
    await window.wendao.writeProjectFile({ projectId, fileName: 'main.py', content: mainCode })
    lastSavedCodeRef.current = mainCode
    setSaveStatus('saved')
    await window.wendao.checkpointProject({ projectId })
  }

  const reportLocalRun = async (kind: 'entry' | 'test', execution: PythonResult, startedAt: number) => {
    await fetch(`${base}/api/projects/${projectId}/runs`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ runKind: kind, passed: execution.ok, output: execution.stderr || execution.stdout, durationMs: Date.now() - startedAt, milestoneKey: current?.key }) }).catch(() => undefined)
  }

  const runEntry = async () => {
    if (!window.wendao?.runProject) return setOutput('入口运行仅在桌面端可用。')
    if (!environmentReady) { setEnvironmentOpen(true); return setOutput('当前 Python 环境或项目依赖未就绪，请先在右上角完成环境检查。') }
    setRunning(true)
    const startedAt = Date.now()
    try {
      await checkpoint()
      const execution = await window.wendao.runProject({ projectId, entry: 'main.py', command: environment.command || 'python' })
      setOutput(execution.ok ? `入口运行完成\n${execution.stdout}` : `入口运行失败\n${execution.stderr || execution.stdout}`)
      await reportLocalRun('entry', execution, startedAt)
    } finally { setRunning(false) }
  }

  const performCodeReview = async () => {
    if (!current) return false
    setPhase('review')
    setValidationStatus('review-running')
    setCodeReviewFeedback('模型正在结合任务契约审查代码逻辑…')
    setOutput('服务端边界复验通过，正在进行模型代码审查…')
    try {
      const response = await fetch(`${base}/api/projects/${projectId}/milestones/${current.key}/review`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ code: mainCode }) })
      const result = await consumeModelStream(response, (content) => {
        setCodeReviewFeedback(`模型审查中：${content}`)
        setOutput(`模型代码审查中\n${content}`)
      })
      const data = result.done
      if (typeof data?.passed !== 'boolean') throw new Error('模型没有返回有效的代码审查结论。')
      const feedback = data.feedback || result.content
      setCodeReviewFeedback(`${data.passed ? '代码审查通过' : '代码需要调整'}：${feedback}`)
      if (data.passed) {
        setPhase('explain')
        setValidationStatus('complete')
        setOutput(`模型代码审查通过\n${feedback}\n现在请完成费曼讲解。`)
      } else {
        setPhase('explain')
        setValidationStatus('review-failed')
        setOutput(`模型代码审查建议\n${feedback}\n建议不会阻塞结案，请继续提交费曼讲解。`)
      }
      if (data.state) onProgress?.(data.state)
      await refresh()
      return data.passed
    } catch (error) {
      const message = error instanceof Error ? error.message : '模型代码审查失败。'
      setCodeReviewFeedback(message)
      setValidationStatus('review-failed')
      setPhase('explain')
      setOutput(`${message}\n模型审查暂不可用，请继续提交费曼讲解。`)
      return false
    }
  }

  const reviewCurrentCode = async () => {
    if (!current || running) return
    setRunning(true)
    try {
      await checkpoint()
      await performCodeReview()
    } finally { setRunning(false) }
  }

  const runMilestone = async () => {
    if (!current || !window.wendao?.testProject) return setOutput('本机测试仅在桌面端可用。')
    if (!currentRunnable) return setOutput(`第 ${current.chapter} 章已可查看；请先返回卷宗提交上一章结案，再运行本步骤验收。`)
    if (!environmentReady) { setEnvironmentOpen(true); return setOutput('当前 Python 环境或项目依赖未就绪，请先在右上角完成环境检查。') }
    setRunning(true)
    setLastFailure(null)
    setFeynmanFeedback('')
    setValidationStatus('local-running')
    const startedAt = Date.now()
    try {
      await checkpoint()
      setOutput(`正在运行第 ${current.chapter} 章本机公开测试…`)
      const execution = await window.wendao.testProject({ projectId, command: environment.command || 'python', testName: current.testName })
      await reportLocalRun('test', execution, startedAt)
      if (!execution.ok) {
        const raw = execution.stderr || execution.stdout || '测试未提供额外输出。'
        const diagnostic = execution.timedOut
          ? {
              title: '本机测试运行超时',
              expected: '当前 Python 环境应在限时内完成依赖导入和公开测试。',
              actual: '验收进程因运行超时被终止，尚未证明业务断言失败。请检查 Python 环境的启动和依赖导入速度。',
              raw,
            }
          : diagnosticFor(current, raw)
        setLastFailure(diagnostic)
        setOutput(`本机公开测试未通过\n${diagnostic.title}\n期望：${diagnostic.expected}\n当前：${diagnostic.actual}`)
        setValidationStatus('local-failed')
        setPhase('edit')
        trackLearning('local_failed', helpLevel)
        return
      }
      setPhase('local-pass')
      setValidationStatus('server-running')
      setOutput(`本机公开测试通过\n${execution.stdout}\n正在进行服务端边界复验…`)
      const response = await fetch(`${base}/api/projects/${projectId}/milestones/${current.key}/verify`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ code: mainCode }) })
      const data = await response.json() as { passed?: boolean; error?: string; execution?: PythonResult; state?: unknown; player?: { score: number; stones: number } }
      if (!response.ok) throw new Error(data.error || '服务端复验失败')
      if (!data.passed) {
        const raw = data.execution?.stderr || data.execution?.stdout || '隐藏边界测试未通过。'
        const diagnostic = diagnosticFor(current, raw)
        setLastFailure({ ...diagnostic, title: '服务端边界复验未通过', actual: '公开样例已经通过，但实现仍未覆盖某个边界情况。可让导师结合当前代码分析。' })
        setValidationStatus('server-failed')
        setPhase('edit')
        trackLearning('local_failed', helpLevel)
        setOutput(`服务端边界复验未通过\n${raw}`)
        return
      }
      setPhase('review')
      setValidationStatus('review-running')
      setOutput(`服务端边界复验通过\n${data.execution?.stdout || 'WENDAO_MILESTONE_PASS'}\n正在进行模型代码审查…`)
      if (data.state) onProgress?.(data.state)
      if (data.player) onReward?.(data.player)
      trackLearning('server_passed', helpLevel)
      await performCodeReview()
    } catch (error) {
      setOutput(error instanceof Error ? error.message : '当前步骤执行失败。')
      setValidationStatus('server-failed')
      setPhase('edit')
    } finally { setRunning(false) }
  }

  const submitExplanation = async () => {
    if (!current) return
    setRunning(true)
    setFeynmanFeedback('正在请模型点评…')
    try {
      const response = await fetch(`${base}/api/projects/${projectId}/feynman`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ milestoneKey: current.key, answer: explanation }) })
      const result = await consumeModelStream(response, (content) => setFeynmanFeedback(`模型点评中：${content}`))
      const data = result.done
      if (!data?.submitted) throw new Error('讲解未能归档。')
      setFeynmanFeedback(`${data.passed ? '讲解反馈良好' : '讲解已归档'}：${data.feedback || result.content}`)
      if (data.state) onProgress?.(data.state)
      if (data.player) onReward?.(data.player)
      trackLearning('explanation_submitted', helpLevel)
      await refresh()
      onNotice('本章讲解已归档，可以返回卷宗提交结案。模型反馈不影响主线推进。')
    } catch (error) { setFeynmanFeedback(error instanceof Error ? error.message : '讲解未能提交') } finally { setRunning(false) }
  }

  const codeExcerpt = useCallback(() => {
    if (!current) return mainCode.slice(0, 5000)
    const functionName = milestoneFunctions[current.key] || current.testName.replace(/^test_/, '')
    const lines = mainCode.split(/\r?\n/)
    const anchor = lines.findIndex((line) => line.includes(`def ${functionName}`))
    if (anchor < 0) return mainCode.slice(0, 5000)
    const nextDefinition = lines.findIndex((line, index) => index > anchor && /^def\s+/.test(line))
    return lines.slice(Math.max(0, anchor - 4), nextDefinition > anchor ? nextDefinition : Math.min(lines.length, anchor + 90)).join('\n').slice(0, 5000)
  }, [current, mainCode])

  const sendTutor = async (question: string, error: string, codeContext: string) => {
    if (!current || tutorLoading) return
    const userMessage: TutorMessage = { id: `user-${Date.now()}`, role: 'user', content: question, createdAt: Date.now() }
    const runMessage: TutorMessage | null = error ? { id: `run-${Date.now()}`, role: 'run', content: lastFailure ? `${lastFailure.title}\n${lastFailure.actual}` : error.slice(0, 1400), createdAt: Date.now() } : null
    const assistantId = `assistant-${Date.now()}`
    const assistantMessage: TutorMessage = { id: assistantId, role: 'assistant', content: '', createdAt: Date.now() }
    const nextMessages = [...tutorMessages, ...(runMessage ? [runMessage] : []), userMessage, assistantMessage]
    tutorStickToLatestRef.current = true
    setTutorMessages(nextMessages)
    setTutorInput('')
    setTutorLoading(true)
    setInspectorTab('tutor')
    let content = ''
    let responseSource: 'llm' | 'fallback' = 'llm'
    try {
      const response = await fetch(`${base}/api/projects/${projectId}/milestones/${current.key}/hint`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ question, codeExcerpt: codeContext, error: error.slice(0, 3000), conversation: tutorMessages.filter((item) => item.role !== 'run').slice(-12).map((item) => ({ role: item.role, content: item.content })), stream: true }),
      })
      if (!response.ok || !response.body) throw new Error('导师暂时没有回应')
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      const acceptLine = (line: string) => {
        if (!line.startsWith('data:')) return
        const data = line.slice(5).trim()
        if (!data) return
        const event = JSON.parse(data) as { event?: string; content?: string; source?: 'llm' | 'fallback'; detail?: string }
        if (event.event === 'token' && event.content) {
          content += event.content
          responseSource = event.source || responseSource
          setTutorMessages((items) => items.map((item) => item.id === assistantId ? { ...item, content, source: responseSource } : item))
        }
        if (event.event === 'error') throw new Error(event.detail || '导师响应中断')
      }
      while (true) {
        const { value, done } = await reader.read()
        buffer += decoder.decode(value || new Uint8Array(), { stream: !done })
        const lines = buffer.split(/\r?\n/)
        buffer = lines.pop() || ''
        lines.forEach(acceptLine)
        if (done) break
      }
      if (buffer) acceptLine(buffer)
      if (!content) throw new Error('导师没有返回可显示的内容')
    } catch (caught) {
      const fallback = current.hints[Math.min(current.hints.length - 1, tutorMessages.filter((item) => item.role === 'assistant').length)] || '先对照验收条件检查当前函数的输入、返回值和是否修改了原始数据。'
      responseSource = 'fallback'
      content = fallback
      setTutorMessages((items) => items.map((item) => item.id === assistantId ? { ...item, content, source: 'fallback' } : item))
      onNotice(caught instanceof Error ? `${caught.message}，已显示固定引导。` : '导师暂时没有回应，已显示固定引导。')
    } finally { setTutorLoading(false) }
  }

  const requestTutor = (question: string, error = '') => {
    const context = selectedCode
      ? `main.py 第 ${selectedCode.startLine}-${selectedCode.endLine} 行（用户框选）：\n${selectedCode.content}`
      : codeExcerpt()
    if (localStorage.getItem('wendao-ai-code-consent') !== 'yes') {
      pendingTutorRef.current = { question, error, codeExcerpt: context }
      setAiConsentOpen(true)
      return
    }
    void sendTutor(question, error, context)
  }

  const submitTutorQuestion = (event: FormEvent) => {
    event.preventDefault()
    const question = tutorInput.trim()
    if (question) requestTutor(question)
  }

  const diagnoseEnvironment = async (command: string, restartLanguageService = false) => {
    if (!window.wendao?.diagnosePython) return
    setEnvironmentChecking(true)
    try {
      const diagnosed = await window.wendao.diagnosePython({ command })
      const ready = Boolean(diagnosed.found && requiredPackages.every((item) => diagnosed.packages[item]))
      setEnvironment(diagnosed)
      setEnvironmentReady(ready)
      if (restartLanguageService && diagnosed.found) await startLanguageService(diagnosed.command)
      const missing = requiredPackages.filter((item) => !diagnosed.packages[item])
      onNotice(ready ? `Python ${diagnosed.python || diagnosed.version || ''} 环境与依赖检查通过。` : diagnosed.error || `当前环境缺少依赖：${missing.join('、') || '无法读取依赖状态'}。`)
    } finally { setEnvironmentChecking(false) }
  }

  const selectInterpreter = async () => {
    const selection = await window.wendao?.selectPython()
    if (selection?.canceled) return
    if (!selection?.valid || !selection.command) return onNotice(selection?.version || '所选文件不是可用的 Python 解释器。')
    localStorage.setItem('wendao-python-command', selection.command)
    await diagnoseEnvironment(selection.command, true)
  }

  const showCheckpointHistory = async () => {
    if (!window.wendao?.listProjectCheckpoints) return setOutput('检查点历史仅在桌面端可用。')
    setCheckpointHistory(await window.wendao.listProjectCheckpoints({ projectId }))
  }

  const revealHelpLevel = (level: number) => {
    const next = Math.max(helpLevel, level)
    setHelpLevel(next)
    trackLearning('hint_level_opened', next)
  }

  const closeWorkspace = async () => {
    try {
      if (loadedRef.current && mainCode !== lastSavedCodeRef.current) {
        if (window.wendao?.writeProjectFile) await window.wendao.writeProjectFile({ projectId, fileName: 'main.py', content: mainCode })
        else localStorage.setItem(`wendao-workspace-${projectId}-main.py`, mainCode)
      }
    } catch { /* The saved context still gives the user a recovery path. */ }
    onClose()
  }

  useEffect(() => {
    const handleKeys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (aiConsentOpen) { pendingTutorRef.current = null; setAiConsentOpen(false); return }
        if (checkpointHistory) { setCheckpointHistory(null); return }
        void closeWorkspace()
      }
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault()
        if (serverPassed) void submitExplanation()
        else void runMilestone()
      }
    }
    window.addEventListener('keydown', handleKeys)
    return () => window.removeEventListener('keydown', handleKeys)
  })

  const csv = useMemo(() => parseCsv(files['data/ledger_anomalies.csv'] || ''), [files])
  const transactionIndex = csv.headers.indexOf('transaction_id')
  const transactionCounts = useMemo(() => csv.rows.reduce<Record<string, number>>((counts, row) => { const id = row[transactionIndex] || ''; counts[id] = (counts[id] || 0) + 1; return counts }, {}), [csv.rows, transactionIndex])
  const duplicateRows = csv.rows.filter((row) => transactionCounts[row[transactionIndex]] > 1).length
  const missingCells = csv.rows.reduce((total, row) => total + row.filter((value) => !value.trim()).length, 0)

  if (loading) return <section className="workspace-backdrop"><div className="workspace-loading-card"><Sparkles size={24} /><strong>洞府正在展开项目卷宗…</strong></div></section>
  const navItems: Array<{ id: WorkspaceView; label: string; file: string; icon: typeof Code2 }> = [
    { id: 'code', label: '编写代码', file: 'main.py · 在这里完成任务', icon: Code2 },
    { id: 'guide', label: '任务说明', file: 'README.md · 只读', icon: BookOpen },
    { id: 'data', label: '查看数据', file: 'ledger_anomalies.csv · 只读', icon: Database },
    { id: 'tests', label: '验收规则', file: 'test_main.py · 只读', icon: FileCheck2 },
    { id: 'more', label: '项目依赖', file: 'requirements.txt · 只读', icon: FolderCog },
  ]
  const validationSteps = [
    { label: '本机公开测试', state: validationStatus === 'local-running' ? 'running' : serverPassed || ['server-running', 'server-failed', 'review-running', 'review-failed', 'complete'].includes(validationStatus) || phase === 'local-pass' ? 'done' : validationStatus === 'local-failed' ? 'failed' : 'idle' },
    { label: '服务端边界复验', state: validationStatus === 'server-running' ? 'running' : validationStatus === 'complete' || serverPassed ? 'done' : validationStatus === 'server-failed' ? 'failed' : 'idle' },
    { label: '模型代码审查', state: validationStatus === 'review-running' ? 'running' : reviewPassed ? 'done' : validationStatus === 'review-failed' || currentReview ? 'failed' : 'idle' },
    { label: '费曼讲解', state: explanationSubmitted ? 'done' : phase === 'explain' ? 'running' : 'idle' },
  ]
  const availablePackageCount = requiredPackages.filter((item) => environment.packages[item]).length
  const pythonLabel = environment.found ? `Python ${environment.python || environment.version || '已发现'}` : '未配置 Python'

  return <section className="workspace-backdrop" role="dialog" aria-modal="true"><div className="guided-workspace">
    <header className="guided-header"><div><span>洞府工作区 · 第一卷</span><h2>灵脉账影：异常交易识别</h2><p>第 {current?.chapter || 1} 章 · {current?.title || '读取里程碑'}</p></div><div className="guided-header-tools"><span className={`save-status ${saveStatus}`}><Save size={13} />{saveStatus === 'saving' ? '保存中' : saveStatus === 'error' ? '保存失败' : '已保存'}</span><span className="language-status"><span />{languageStatus}</span><div className="guided-environment" ref={environmentMenuRef}><button className={`environment-trigger ${environmentReady ? 'ready' : 'warning'}`} title="查看或更换 Python 环境" onClick={() => setEnvironmentOpen((open) => !open)}><Terminal size={14} /><span><b>{pythonLabel}</b><small>{environmentChecking ? '检查中…' : environmentReady ? '依赖就绪' : `${availablePackageCount}/${requiredPackages.length} 依赖`}</small></span><ChevronDown size={13} /></button>{environmentOpen && <section className="environment-popover"><header><div><span>当前解释器环境</span><strong>{pythonLabel}</strong></div><button title="重新检查依赖" disabled={environmentChecking} onClick={() => void diagnoseEnvironment(environment.command || 'python')}><RefreshCw size={15} /></button></header><code title={environment.command}>{environment.command || '尚未选择解释器'}</code><div className="environment-packages">{requiredPackages.map((name) => <span className={environment.packages[name] ? 'ready' : ''} key={name}>{environment.packages[name] ? <Check size={13} /> : <X size={13} />}{name}</span>)}</div>{environment.error && <p><CircleAlert size={14} />{environment.error}</p>}<footer><button disabled={environmentChecking} onClick={() => void selectInterpreter()}><FolderCog size={14} />更换解释器</button><small>切换后会自动检查项目依赖。</small></footer></section>}</div><button title={environmentReady ? '运行入口文件' : '请先配置右侧 Python 环境'} onClick={runEntry} disabled={running || !environmentReady}><Play size={16} /></button><button title="检查点历史" onClick={showCheckpointHistory}><History size={16} /></button><button title="关闭工作区" onClick={() => void closeWorkspace()}><X size={18} /></button></div></header>
    <div className="milestone-rail">{definitions.map((item) => { const verified = milestones.some((progress) => progress.milestone_key === item.key && Boolean(progress.server_passed)); const explained = feynman.some((progress) => progress.milestone_key === item.key && Boolean(progress.submitted ?? progress)); const selectable = unlockedMilestoneKeys.has(item.key); const runnable = item.chapter === storyChapter; return <button type="button" disabled={!selectable} title={selectable ? `查看第 ${item.chapter} 步：${item.title}` : '完成并提交前一章后解锁'} onClick={() => setSelectedMilestoneKey(item.key)} key={item.key} className={`${item.key === current?.key ? 'active' : ''} ${verified && explained ? 'done' : ''}`}><i>{verified && explained ? <Check size={13} /> : item.chapter}</i><span><b>{item.title}</b><small>{verified ? explained ? '已归档 · 可回看' : '待讲解' : runnable || item.key === storyMilestone ? '当前可修炼' : selectable ? '已解锁 · 待上一章结案' : '尚未解锁'}</small></span></button> })}</div>
    <div className="guided-grid"><nav className="guided-files" aria-label="项目内容">{navItems.map((item) => { const Icon = item.icon; return <button key={item.id} className={activeView === item.id ? 'active' : ''} onClick={() => setActiveView(item.id)}><Icon size={15} /><span><b>{item.label}</b><small>{item.file}</small></span></button> })}<div className="workspace-onboarding"><FileCode2 size={16} /><strong>从这里开始</strong><span>当前只需修改 main.py，其他内容用于理解任务。</span></div></nav>
      <div className="guided-editor">
        {activeView === 'code' && <><div className="editor-context"><span><Code2 size={14} />main.py</span><strong>当前只需修改此文件</strong><button onClick={focusCurrentFunction}><Focus size={14} />定位当前函数</button></div><Editor height="calc(100% - 38px)" language="python" theme="vs-dark" value={mainCode} onMount={onEditorMount} onChange={updateCode} options={{ minimap: { enabled: false }, fontSize: 13, lineNumbers: 'on', glyphMargin: true, wordWrap: 'on', suggestOnTriggerCharacters: true, quickSuggestions: true, parameterHints: { enabled: true }, fixedOverflowWidgets: true, padding: { top: 14 } }} /></>}
        {activeView === 'guide' && <article className="workspace-document"><header><BookOpen size={20} /><div><span>任务说明 · 只读</span><h3>先理解目标，再修改代码</h3></div></header><pre>{files['README.md'] || '暂无任务说明。'}</pre><section><b>本章工作方式</b><p>回到“编写代码”，只修改当前高亮函数。完成后运行本机公开测试，再由服务端检查边界情况。</p></section></article>}
        {activeView === 'data' && <section className="data-preview"><header><div><span>原始交易数据 · 只读</span><h3>异常线索预览</h3></div><div><b>{csv.rows.length}<small>数据行</small></b><b>{duplicateRows}<small>重复行</small></b><b>{missingCells}<small>缺失值</small></b></div></header><div className="data-table-wrap"><table><thead><tr>{csv.headers.map((header) => <th key={header}>{header}</th>)}</tr></thead><tbody>{csv.rows.map((row, rowIndex) => <tr key={`${row[transactionIndex]}-${rowIndex}`}>{csv.headers.map((header, columnIndex) => { const value = row[columnIndex] || ''; const duplicate = header === 'transaction_id' && transactionCounts[value] > 1; return <td key={`${header}-${columnIndex}`} className={duplicate ? 'duplicate' : !value ? 'missing' : ''}>{value || '缺失'}</td> })}</tr>)}</tbody></table></div><footer><span><i className="duplicate" />同色编号表示重复交易</span><span><i className="missing" />缺失值需要可追溯地处理</span></footer></section>}
        {activeView === 'tests' && <section className="test-rules"><header><FileCheck2 size={20} /><div><span>公开验收规则 · 只读</span><h3>{current?.title}</h3></div></header><p>这些规则只说明代码必须满足什么，不需要修改测试文件。</p><div>{(publicChecks[current?.key || ''] || [current?.expected || '完成当前任务契约']).map((check, index) => <span key={check}><i>{index + 1}</i><strong>{check}</strong></span>)}</div><details><summary>查看公开测试源码</summary><pre>{files['tests/test_main.py'] || '暂无公开测试。'}</pre></details></section>}
        {activeView === 'more' && <article className="workspace-document"><header><FolderCog size={20} /><div><span>项目依赖 · 只读</span><h3>当前 Python 环境使用的库</h3></div></header><pre>{files['requirements.txt'] || '暂无依赖定义。'}</pre><section><b>通常不需要修改</b><p>依赖已经由环境诊断检查。只有明确要求升级或添加库时才需要调整此文件。</p></section></article>}
      </div>
      <aside className={`guided-inspector ${inspectorTab === 'tutor' ? 'tutor-active' : 'task-active'}`}><nav className="inspector-tabs"><button className={inspectorTab === 'task' ? 'active' : ''} onClick={() => setInspectorTab('task')}><ShieldCheck size={14} />当前任务</button><button className={inspectorTab === 'tutor' ? 'active' : ''} onClick={() => setInspectorTab('tutor')}><MessageSquareText size={14} />AI 导师</button></nav>
        {inspectorTab === 'task' ? <div className="task-inspector">
          <span className="contract-kicker">当前任务契约</span><h3>{current?.title}</h3><p>{current?.contract}</p>
          <div className="acceptance"><b>验收条件</b><span>{current?.expected}</span></div>
          <div className="validation-flow">{validationSteps.map((step, index) => <span className={step.state} key={step.label}><i>{step.state === 'done' ? <Check size={12} /> : step.state === 'failed' ? <X size={12} /> : index + 1}</i><b>{step.label}</b></span>)}</div>
          {serverPassed ? <div className="guided-feynman"><b>费曼讲解</b><small>讲解必须提交；模型反馈只用于复习，不会阻塞结案。</small>{codeReviewFeedback && <p className={reviewPassed ? 'pass' : ''}>代码审查建议：{codeReviewFeedback}</p>}<textarea value={explanation} onChange={(event) => setExplanation(event.target.value)} placeholder="说说你为什么这样实现，以及你是怎么理解这段代码的…" /><button className="primary-command" disabled={running || explanation.trim().length < 12} onClick={submitExplanation}>{running ? '正在归档…' : explanationSubmitted ? '更新讲解' : '提交讲解'} <ChevronRight size={16} /></button>{feynmanFeedback && <p className={explanationPassed ? 'pass' : ''}>{feynmanFeedback}</p>}</div>
            : waitingForStoryAdvance ? <div className="chapter-gate"><CircleAlert size={17} /><strong>上一章尚未结案</strong><p>第 {current?.chapter} 章已经解锁，可以先查看任务和代码；提交上一章结案后即可运行本步骤验收。</p><button className="primary-command" onClick={() => void closeWorkspace()}>返回卷宗提交结案 <ChevronRight size={16} /></button></div>
              : <button className="primary-command" disabled={running || !environmentReady} title={environmentReady ? undefined : '请先在右上角配置 Python 环境并通过依赖检查'} onClick={runMilestone}>{running ? <Sparkles size={16} /> : <ShieldCheck size={16} />}{running ? '正在验收…' : environmentReady ? '运行当前步骤测试' : 'Python 环境未就绪'}</button>}
          {lastFailure && <section className="test-diagnostic"><header><AlertTriangle size={17} /><strong>{lastFailure.title}</strong></header><p><b>期望</b>{lastFailure.expected}</p><p><b>当前</b>{lastFailure.actual}</p><div className="diagnostic-levels"><button onClick={() => { revealHelpLevel(1); setActiveView('code'); window.setTimeout(focusCurrentFunction, 80) }}><Focus size={14} />1 · 定位代码</button>{helpLevel >= 1 && <p>已定位到当前任务函数。先对照“期望”和“当前”检查输入、返回值与副作用。</p>}<button disabled={helpLevel < 1} onClick={() => revealHelpLevel(2)}>2 · 概念提示</button>{helpLevel >= 2 && <p>{current?.hints[0] || '检查当前函数的输入、返回值和是否修改了原始数据。'}</p>}<button disabled={helpLevel < 2} onClick={() => revealHelpLevel(3)}>3 · 最小检查</button>{helpLevel >= 3 && <p>{current?.hints[1] || '用一个更小的输入复现问题，再映射回当前任务。'}</p>}<button disabled={helpLevel < 1} onClick={() => requestTutor('请分析这次测试失败。先解释失败原因和相关方法的语义，再给我一个最小的下一步检查项，不要直接给完整答案。', lastFailure.raw)}><Bot size={14} />让导师分析</button></div></section>}
        </div>
          : <div className="tutor-panel"><header><div><span>本步骤导师</span><strong>{current?.title}</strong></div><button title="清空本步骤对话" disabled={!tutorMessages.length || tutorLoading} onClick={() => setTutorMessages([])}><Trash2 size={14} /></button></header><div className="tutor-quick-actions"><button disabled={tutorLoading} onClick={() => requestTutor('请说明当前步骤应该从哪里开始，为什么采用这种方法，以及关键参数分别有什么作用。请只给引导和一个可执行的下一步。')}><BookOpen size={14} />讲解当前步骤</button>{lastFailure && <button disabled={tutorLoading} onClick={() => requestTutor('请分析这次测试失败。先解释失败原因和相关方法的语义，再给我一个最小的下一步检查项，不要直接给完整答案。', lastFailure.raw)}><AlertTriangle size={14} />分析最近错误</button>}</div><div className="tutor-thread" ref={tutorThreadRef} onScroll={(event) => { const thread = event.currentTarget; tutorStickToLatestRef.current = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 24 }}>{tutorMessages.length ? tutorMessages.map((message) => <article key={message.id} className={message.role}><header>{message.role === 'user' ? '你' : message.role === 'run' ? '测试记录' : message.source === 'fallback' ? '固定引导' : 'AI 导师'}<small>{new Date(message.createdAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</small></header><p>{message.content || (tutorLoading ? '正在结合当前代码推演…' : '导师没有返回内容。')}</p></article>) : <div className="tutor-empty"><Bot size={24} /><strong>围绕当前步骤连续追问</strong><span>框选代码可直接引用，也可以围绕当前任务继续提问。</span></div>}</div>{selectedCode && <section className="tutor-selection"><header><span><Code2 size={13} />main.py · 第 {selectedCode.startLine}-{selectedCode.endLine} 行</span><button type="button" title="清除引用代码" onClick={() => { const position = editorRef.current?.getPosition(); if (position) editorRef.current?.setSelection({ startLineNumber: position.lineNumber, startColumn: position.column, endLineNumber: position.lineNumber, endColumn: position.column }); setSelectedCode(null) }}><X size={13} /></button></header><pre>{selectedCode.content}</pre></section>}<form className="tutor-compose" onSubmit={submitTutorQuestion}><textarea value={tutorInput} onChange={(event) => setTutorInput(event.target.value)} placeholder={selectedCode ? '针对框选代码输入你的疑问…' : '继续追问方法、参数或这次错误…'} /><button aria-label="发送给导师" disabled={!tutorInput.trim() || tutorLoading}><Send size={15} /></button></form></div>}
      </aside></div>
    <footer className="guided-console"><Terminal size={15} /><strong>{validationStatus === 'server-running' ? '服务端边界复验' : validationStatus === 'review-running' ? '模型代码审查' : validationStatus === 'review-failed' ? '模型审查建议' : validationStatus === 'complete' ? '验收通过' : '运行输出'}</strong><pre>{output}</pre></footer>
    {aiConsentOpen && <div className="ai-consent"><div><Bot size={24} /><h3>向 AI 导师发送当前上下文</h3><p>将发送当前步骤名称、验收条件、你框选的代码或当前函数的最小片段、主动选择分析的测试错误，以及本步骤最近若干轮对话。不会发送完整项目、CSV 数据、绝对路径、密钥或其他步骤历史。</p><footer><button onClick={() => { pendingTutorRef.current = null; setAiConsentOpen(false) }}>暂不使用</button><button onClick={() => { const pending = pendingTutorRef.current; localStorage.setItem('wendao-ai-code-consent', 'yes'); pendingTutorRef.current = null; setAiConsentOpen(false); if (pending) void sendTutor(pending.question, pending.error, pending.codeExcerpt) }}>确认并继续</button></footer></div></div>}
    {checkpointHistory && <div className="checkpoint-history"><section><header><div><span>自动存档</span><h3>检查点历史</h3></div><button title="关闭检查点历史" onClick={() => setCheckpointHistory(null)}><X size={17} /></button></header><p>测试前保存；代码未变化时复用最近存档，普通检查点最多保留 10 份。</p><div>{checkpointHistory.checkpoints.length ? checkpointHistory.checkpoints.map((item) => <article key={item.path}><History size={14} /><span><b>{item.stamp.startsWith('pre-') ? '升级备份' : item.stamp}</b><small>{item.path}</small></span></article>) : <small>尚无检查点。运行当前步骤测试后会自动创建。</small>}</div></section></div>}
  </div></section>
}
