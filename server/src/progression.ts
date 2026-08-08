import type { StoryChapter } from './content.js'

export type SceneTarget = 'plaza' | 'tavern' | 'warehouse' | 'workshop' | 'library' | 'council' | 'duel' | 'weekly'

export type ProjectMilestone = {
  key: string
  chapter: number
  title: string
  contract: string
  testName: string
  expected: string
  hints: string[]
  harness: string
}

export const PROJECT_MILESTONES: ProjectMilestone[] = [
  {
    key: 'load-and-deduplicate',
    chapter: 1,
    title: '识别并隔离重复交易',
    contract: '按 transaction_id 去重，保留一份可继续审计的数据副本。',
    testName: 'test_stage_1_deduplicate',
    expected: '交易编号唯一，原始 DataFrame 不被原地修改。',
    hints: ['先复制输入数据，避免修改原始账本。', 'Pandas 的 duplicated 或 drop_duplicates 可以指定 subset。', '参考：frame.drop_duplicates(subset=["transaction_id"]).copy()'],
    harness: [
      "import pandas as pd",
      "frame = pd.DataFrame({'transaction_id':['T-1','T-1','T-2'], 'amount':[10,10,20], 'quantity':[1,1,2], 'hour':[9,9,10], 'missing_flag':[0,0,0], 'label':[0,0,1]})",
      "original = frame.copy(deep=True)",
      "clean = deduplicate_transactions(frame)",
      "assert clean['transaction_id'].is_unique",
      "assert len(clean) == 2",
      "assert frame.equals(original)",
      "print('WENDAO_MILESTONE_PASS')",
    ].join('\n'),
  },
  {
    key: 'clean-missing-outliers',
    chapter: 2,
    title: '处理缺失金额并保留标记',
    contract: '使用中位数补齐 amount，同时保留 missing_flag 作为审计特征。',
    testName: 'test_stage_2_missing_values',
    expected: '特征中无缺失金额，missing_flag 仍存在。',
    hints: ['先在去重后的副本上处理 amount。', '可使用 Series.median() 作为稳健填充值。', '参考：clean["amount"] = clean["amount"].fillna(clean["amount"].median())'],
    harness: [
      "import pandas as pd",
      "frame = pd.DataFrame({'transaction_id':['T-1','T-2','T-3'], 'amount':[10,None,30], 'quantity':[1,2,3], 'hour':[9,10,11], 'missing_flag':[0,1,0], 'label':[0,1,0]})",
      "clean, features, labels = prepare_features(frame)",
      "assert not features['amount'].isna().any()",
      "assert 'missing_flag' in features.columns",
      "assert float(clean.loc[clean['transaction_id']=='T-2','amount'].iloc[0]) == 20.0",
      "print('WENDAO_MILESTONE_PASS')",
    ].join('\n'),
  },
  {
    key: 'visualize-and-compare',
    chapter: 3,
    title: '生成可复核的分组摘要',
    contract: '实现 summarize_sources，按来源返回交易数量、平均金额和异常率。',
    testName: 'test_stage_3_summary',
    expected: '每个 source 都有 count、mean_amount、anomaly_rate。',
    hints: ['先按 source 分组，再聚合 amount 与 label。', 'label 的平均值可解释为异常率。', '返回普通字典，便于测试与讲解。'],
    harness: [
      "import pandas as pd",
      "frame = pd.DataFrame({'source':['a','a','b'], 'amount':[10,30,20], 'label':[0,1,1]})",
      "result = summarize_sources(frame)",
      "assert result['a']['count'] == 2",
      "assert result['a']['mean_amount'] == 20.0",
      "assert result['a']['anomaly_rate'] == 0.5",
      "assert result['b']['anomaly_rate'] == 1.0",
      "print('WENDAO_MILESTONE_PASS')",
    ].join('\n'),
  },
  {
    key: 'train-classifier',
    chapter: 4,
    title: '训练无泄漏的基线模型',
    contract: '固定随机种子划分数据，训练逻辑回归并返回测试集结果。',
    testName: 'test_stage_4_train_model',
    expected: '模型已拟合，测试集与预测长度一致。',
    hints: ['prepare_features 的 label 只能作为目标，不能进入特征。', 'train_test_split 使用 random_state=42 并保持 stratify。', '返回 model、y_test、predictions 和 clean，供下一章评估。'],
    harness: [
      "import pandas as pd",
      "rows=[]",
      "for i in range(30): rows.append({'transaction_id':f'T-{i}', 'amount':float(i*13+10), 'quantity':i%5+1, 'hour':i%24, 'missing_flag':0, 'label':i%2})",
      "frame = pd.DataFrame(rows)",
      "model, y_test, predictions, clean = train_model(frame)",
      "assert hasattr(model, 'predict')",
      "assert len(y_test) == len(predictions) and len(y_test) > 0",
      "assert 'label' not in list(getattr(model, 'feature_names_in_', []))",
      "print('WENDAO_MILESTONE_PASS')",
    ].join('\n'),
  },
  {
    key: 'evaluate-and-explain',
    chapter: 5,
    title: '评估误判与漏判风险',
    contract: '实现 evaluate_model，返回 accuracy、precision、recall 与 confusion_matrix。',
    testName: 'test_stage_5_evaluate',
    expected: '评估结果包含四项指标，混淆矩阵为 2×2。',
    hints: ['从 sklearn.metrics 导入所需指标。', 'precision 和 recall 需要处理 zero_division。', '混淆矩阵转成列表，便于序列化和展示。'],
    harness: [
      "result = evaluate_model([0,0,1,1], [0,1,1,1])",
      "assert set(['accuracy','precision','recall','confusion_matrix']).issubset(result)",
      "assert result['accuracy'] == 0.75",
      "assert result['recall'] == 1.0",
      "assert len(result['confusion_matrix']) == 2 and len(result['confusion_matrix'][0]) == 2",
      "print('WENDAO_MILESTONE_PASS')",
    ].join('\n'),
  },
]

export const DAILY_TASKS = [
  { id: 'daily-investigate', title: '灵识巡查', detail: '调查任意一处场景线索。', rewardStones: 4 },
  { id: 'daily-dialogue', title: '问道于人', detail: '与任意剧情人物完成一次有效对话。', rewardStones: 3 },
  { id: 'daily-verify', title: '沙箱复验', detail: '通过一次服务端里程碑复验。', rewardStones: 6 },
  { id: 'daily-explain', title: '费曼温故', detail: '完成一次合格的费曼讲解。', rewardStones: 5 },
] as const

export function publicMilestones() {
  return PROJECT_MILESTONES.map(({ harness: _harness, ...milestone }) => milestone)
}

export function milestoneByKey(key: string) {
  return PROJECT_MILESTONES.find((item) => item.key === key)
}

export function sceneForChapter(chapter: StoryChapter): SceneTarget {
  if (chapter.scene === 'workshop' && chapter.day === 2) return 'warehouse'
  return chapter.scene
}

export type ProgressSnapshot = {
  events: Array<{ event_key?: unknown }>
  milestones: Array<{ milestone_key?: unknown; server_passed?: unknown }>
  feynman: Array<{ milestone_key?: unknown; submitted?: unknown; passed?: unknown }>
  codeReviews?: Array<{ milestone_key?: unknown; passed?: unknown }>
}

export function chapterChecklist(chapter: StoryChapter, state: ProgressSnapshot) {
  const prefix = `hotspot:${chapter.id}:`
  const evidenceHotspots = new Set(chapter.hotspots.filter((item) => item.kind !== 'npc').map((item) => item.id))
  const evidenceCount = new Set(state.events.map((item) => String(item.event_key || '')).filter((key) => key.startsWith(prefix) && evidenceHotspots.has(key.slice(prefix.length)))).size
  const choiceDone = state.events.some((item) => String(item.event_key || '').startsWith(`choice:${chapter.id}:`))
  const milestone = state.milestones.find((item) => String(item.milestone_key || '') === chapter.codeMilestone)
  const reflection = state.feynman.find((item) => String(item.milestone_key || '') === chapter.codeMilestone)
  const feynmanSubmitted = Boolean(reflection?.submitted ?? reflection)
  const feynmanPassed = Boolean(reflection?.passed)
  const serverPassed = Boolean(milestone?.server_passed)
  const codeReviewPassed = Boolean(state.codeReviews?.some((item) => String(item.milestone_key || '') === chapter.codeMilestone && Boolean(item.passed)))
  const codePassed = serverPassed
  return { evidenceCount, evidenceReady: evidenceCount >= 2, choiceDone, serverPassed, codeReviewPassed, codePassed, feynmanSubmitted, feynmanPassed, ready: evidenceCount >= 2 && choiceDone && codePassed && feynmanSubmitted }
}

export function objectiveFor(chapter: StoryChapter, state: ProgressSnapshot) {
  const checklist = chapterChecklist(chapter, state)
  const milestone = milestoneByKey(chapter.codeMilestone)
  if (!checklist.evidenceReady) return {
    kind: 'investigate', title: `调查：${chapter.title}`, detail: `在${sceneForChapter(chapter) === 'tavern' ? '归鹤酒馆' : sceneForChapter(chapter) === 'warehouse' ? '外门仓库' : '宗门议事厅'}收集 ${2 - checklist.evidenceCount} 条可核验证据。`, sceneId: sceneForChapter(chapter), action: '前往调查', progress: checklist.evidenceCount, total: 2,
  }
  if (!checklist.choiceDone) return { kind: 'decide', title: chapter.decision.prompt, detail: '查看证据后作出本章选择；选择会影响人物关系。', sceneId: sceneForChapter(chapter), action: '作出选择', progress: 0, total: 1 }
  if (!checklist.serverPassed) return { kind: 'code', title: milestone?.title || '完成代码里程碑', detail: milestone?.contract || chapter.objective, sceneId: 'workshop' as const, action: '前往洞府', progress: 0, total: 1, milestoneKey: chapter.codeMilestone }
  if (!checklist.feynmanSubmitted) return { kind: 'explain', title: '完成费曼讲解', detail: '用自己的话讲清你对当前实现的理解和判断依据；模型点评不会阻塞结案。', sceneId: 'workshop' as const, action: '提交讲解', progress: 0, total: 1, milestoneKey: chapter.codeMilestone }
  return { kind: 'complete', title: `提交第${chapter.day}章结案`, detail: '证据、选择、代码与讲解均已归档。', sceneId: sceneForChapter(chapter), action: '提交结案', progress: 1, total: 1 }
}
