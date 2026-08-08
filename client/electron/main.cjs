const { app, BrowserWindow, dialog, ipcMain } = require('electron')
const { execFile, spawn } = require('node:child_process')
const { createServer } = require('node:http')
const { networkInterfaces } = require('node:os')
const { basename, dirname, join, relative, resolve, sep } = require('node:path')
const { pathToFileURL } = require('node:url')
const { existsSync } = require('node:fs')
const { cp, mkdtemp, writeFile, rm, readFile, mkdir, readdir, copyFile } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { StreamMessageReader, StreamMessageWriter } = require('vscode-jsonrpc/node')

app.setName('万象问道')

const SECT_PORT = Number(process.env.WENDAO_SECT_PORT || 3217)
const LOCAL_HOST = process.env.WENDAO_LOCAL_SERVER_HOST || 'localhost'
const FALLBACK_HOST = process.env.WENDAO_FALLBACK_HOST || LOCAL_HOST
const DEFAULT_SERVER_PORT = Number(process.env.WENDAO_DEFAULT_SERVER_PORT || 3000)
const SECT_BIND_ADDRESS = process.env.WENDAO_SECT_BIND_ADDRESS || LOCAL_HOST
let mainWindow
let sectServer = null
let sectProfile = null
const languageServers = new Map()

const PROJECT_DEFINITIONS = {
  'python-data-insight': {
    templateVersion: 4,
    title: '灵脉账影：异常交易识别',
    realm: '数据与传统机器学习 · 第一卷',
    summary: '从异常账本到可解释的分类模型。',
    files: {
      'main.py': String.raw`from pathlib import Path

import pandas as pd


DATA_FILE = Path(__file__).parent / "data" / "ledger_anomalies.csv"


def load_ledger(path=DATA_FILE):
    return pd.read_csv(path)


def deduplicate_transactions(frame):
    # TODO 第 1 章：按 transaction_id 去重，并确保不修改原始 frame。
    clean = frame.copy()
    return clean


def prepare_features(frame):
    # TODO 第 2 章：用中位数补齐 amount，保留 missing_flag。
    clean = deduplicate_transactions(frame)
    features = clean[["amount", "quantity", "hour", "missing_flag"]]
    return clean, features, clean["label"]


def summarize_sources(frame):
    # TODO 第 3 章：按 source 返回 count、mean_amount、anomaly_rate。
    return {}


def train_model(frame):
    from sklearn.linear_model import LogisticRegression
    from sklearn.model_selection import train_test_split

    # TODO 第 4 章：固定 random_state=42，训练逻辑回归基线。
    raise NotImplementedError("完成训练与测试集预测后再返回结果")


def evaluate_model(y_true, predictions):
    from sklearn.metrics import accuracy_score, confusion_matrix, precision_score, recall_score

    # TODO 第 5 章：返回 accuracy、precision、recall、confusion_matrix。
    return {}


if __name__ == "__main__":
    ledger = load_ledger()
    clean, _, _ = prepare_features(ledger)
    print(f"rows={len(ledger)} clean_rows={len(clean)}")
`,
      'README.md': '# 灵脉账影：异常交易识别\n\n本项目使用 Pandas 与 scikit-learn 完成数据读取、清洗、特征构造、分类、评估和费曼答辩。\n\n原始数据由统一服务器发布并带有版本与 SHA-256 校验；本地副本仅用于学习和调试。\n',
      'requirements.txt': 'numpy>=1.26,<3\npandas>=2.1,<3\nscikit-learn>=1.4,<2\nmatplotlib>=3.8,<4\n',
      'data/ledger_anomalies.csv': 'transaction_id,source,category,amount,quantity,hour,missing_flag,label\nT-101,tavern,herb,128,4,19,0,0\nT-104,tavern,herb,980,18,23,0,1\nT-104,tavern,herb,980,18,23,0,1\nT-105,warehouse,herb,,6,12,1,1\nT-106,warehouse,ore,4720,3,12,0,1\n',
      'tests/test_main.py': String.raw`from main import deduplicate_transactions, evaluate_model, load_ledger, prepare_features, summarize_sources, train_model


def test_stage_1_deduplicate():
    frame = load_ledger()
    original = frame.copy(deep=True)
    clean = deduplicate_transactions(frame)
    assert clean["transaction_id"].is_unique, "transaction_id 仍有重复值；请确认已保存 drop_duplicates 的返回结果。"
    assert frame.equals(original), "原始 DataFrame 被修改；请在副本上处理。"


def test_stage_2_missing_values():
    frame = load_ledger()
    clean, features, labels = prepare_features(frame)
    assert not features["amount"].isna().any(), "amount 仍有缺失值；请检查中位数补值。"
    assert "missing_flag" in features.columns, "missing_flag 必须保留为特征。"
    assert len(features) == len(labels), "特征和标签行数不一致。"


def test_stage_3_summary():
    result = summarize_sources(load_ledger())
    assert result, "未返回任何 source 的摘要。"
    assert all({"count", "mean_amount", "anomaly_rate"}.issubset(item) for item in result.values()), "每个 source 都需要 count、mean_amount、anomaly_rate。"


def test_stage_4_train_model():
    model, y_test, predictions, clean = train_model(load_ledger())
    assert hasattr(model, "predict"), "返回的第一个值必须是已拟合模型。"
    assert len(y_test) == len(predictions) and len(clean) > 0, "测试集、预测或清洗结果为空或长度不一致。"


def test_stage_5_evaluate():
    result = evaluate_model([0, 0, 1, 1], [0, 1, 1, 1])
    assert {"accuracy", "precision", "recall", "confusion_matrix"}.issubset(result), "缺少评估指标字段。"
    assert len(result["confusion_matrix"]) == 2, "confusion_matrix 必须为 2×2。"
`,
    },
  },
  'digit-classifier': {
    title: '手写数字识别',
    realm: '深度学习 · 第二卷',
    summary: '从特征矩阵走向可解释的分类器。',
    files: {
      'main.py': "def predict(features):\n    # TODO: 根据输入特征返回一个 0-9 的数字\n    pass\n\n\nprint(predict([0, 1, 0]))\n",
      'README.md': '# 手写数字识别\n\n先完成一个不依赖第三方库的分类器骨架，再接入 NumPy、MLP 或 CNN。\n',
      'tests/test_main.py': 'from main import predict\n\ndef test_predict_returns_digit():\n    assert isinstance(predict([0, 1, 0]), int)\n    assert 0 <= predict([0, 1, 0]) <= 9\n',
    },
  },
  'rag-assistant': {
    title: '知识库问答助手',
    realm: '大模型应用 · 第三卷',
    summary: '从文档切分、召回到可验证回答。',
    files: {
      'main.py': "def retrieve(query, documents):\n    # TODO: 返回与 query 最相关的文档\n    pass\n\n\nprint(retrieve('python', ['python basics', 'cooking']))\n",
      'README.md': '# 知识库问答助手\n\n先用规则完成可解释的检索，再接入 Embedding、RAG 和大模型服务。\n',
      'tests/test_main.py': "from main import retrieve\n\ndef test_retrieve():\n    assert retrieve('python', ['python basics', 'cooking']) == 'python basics'\n",
    },
  },
}

function projectsRoot() {
  const configuredRoot = String(process.env.WENDAO_PROJECTS_DIR || '').trim()
  if (configuredRoot) return resolve(configuredRoot)
  if (app.isPackaged) return join(dirname(process.execPath), 'projects')
  return join(__dirname, '..', '..', 'local-data', 'projects')
}

function legacyProjectsRoot() {
  return join(app.getPath('documents'), '万象问道', 'projects')
}

async function migrateLegacyProject(projectId, targetRoot) {
  const legacyRoot = join(legacyProjectsRoot(), projectId)
  if (resolve(legacyRoot) === resolve(targetRoot) || existsSync(targetRoot) || !existsSync(legacyRoot)) return
  await mkdir(targetRoot, { recursive: true })
  await cp(legacyRoot, targetRoot, { recursive: true, force: false, errorOnExist: false })
}

function safeProjectId(value) {
  const id = String(value || '')
  return Object.prototype.hasOwnProperty.call(PROJECT_DEFINITIONS, id) ? id : null
}

function safeProjectFile(projectId, fileName) {
  const root = join(projectsRoot(), projectId)
  const target = join(root, String(fileName || ''))
  const rel = relative(root, target)
  if (!rel || rel.startsWith('..' + sep) || rel === '..' || rel.includes(`..${sep}`)) return null
  return target
}

async function ensureProject(projectId) {
  const definition = PROJECT_DEFINITIONS[projectId]
  const root = join(projectsRoot(), projectId)
  await migrateLegacyProject(projectId, root)
  await mkdir(root, { recursive: true })
  const versionFile = join(root, '.wendao-template-version')
  let version = 0
  try { version = Number(await readFile(versionFile, 'utf8')) || 0 } catch {}
  if (projectId === 'python-data-insight' && version < (definition.templateVersion || 1)) {
    const existingMain = safeProjectFile(projectId, 'main.py')
    if (existingMain && existsSync(existingMain)) {
      const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)
      const backupRoot = join(root, '.checkpoints', `pre-template-${definition.templateVersion || 1}-${stamp}`)
      await mkdir(backupRoot, { recursive: true })
      for (const fileName of Object.keys(definition.files)) {
        const source = safeProjectFile(projectId, fileName)
        if (source && existsSync(source)) {
          const destination = join(backupRoot, fileName)
          await mkdir(join(destination, '..'), { recursive: true })
          await copyFile(source, destination)
        }
      }
      for (const [fileName, content] of Object.entries(definition.files)) {
        const target = safeProjectFile(projectId, fileName)
        await mkdir(join(target, '..'), { recursive: true })
        await writeFile(target, content, 'utf8')
      }
    }
    await writeFile(versionFile, String(definition.templateVersion || 1), 'utf8')
  }
  for (const [fileName, content] of Object.entries(definition.files)) {
    const target = safeProjectFile(projectId, fileName)
    await mkdir(join(target, '..'), { recursive: true })
    if (!existsSync(target)) await writeFile(target, content, 'utf8')
  }
  return root
}

function createWindow() {
  const icon = app.isPackaged ? join(process.resourcesPath, 'icon.png') : join(__dirname, '..', 'assets', 'app-icon.png')
  mainWindow = new BrowserWindow({
    width: 1480,
    height: 940,
    minWidth: 1080,
    minHeight: 700,
    backgroundColor: '#070b14',
    icon,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  const devUrl = process.env.VITE_DEV_SERVER_URL
  if (devUrl) {
    mainWindow.loadURL(devUrl)
  } else {
    mainWindow.loadFile(join(__dirname, '..', 'dist', 'index.html'))
  }
}

function firstLanAddress() {
  const adapters = Object.entries(networkInterfaces())
  const virtualAdapter = /vethernet|vmware|virtualbox|docker|wsl|loopback|hyper-v/i
  const ordered = [...adapters.filter(([name]) => !virtualAdapter.test(name)), ...adapters.filter(([name]) => virtualAdapter.test(name))]
  for (const [, addresses] of ordered) for (const address of addresses || []) {
    if (address.family === 'IPv4' && !address.internal && !address.address.startsWith('169.254.')) return address.address
  }
  return FALLBACK_HOST
}

function leaderboardPath() {
  return join(app.getPath('userData'), 'sect-leaderboard.json')
}

async function readLeaderboard() {
  try {
    return JSON.parse(await readFile(leaderboardPath(), 'utf8'))
  } catch {
    return [
      { id: 'npc-1', name: '林见微', realm: '炼气七层', score: 1260, streak: 18, npc: true },
      { id: 'npc-2', name: '沈括', realm: '炼气五层', score: 980, streak: 12, npc: true },
      { id: 'npc-3', name: '顾青禾', realm: '炼气三层', score: 760, streak: 7, npc: true },
    ]
  }
}

async function saveLeaderboard(records) {
  const { writeFile: save } = require('node:fs/promises')
  await save(leaderboardPath(), JSON.stringify(records, null, 2), 'utf8')
}

function sendJson(response, status, value) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
  })
  response.end(JSON.stringify(value))
}

async function parseBody(request) {
  let raw = ''
  for await (const chunk of request) raw += chunk
  return raw ? JSON.parse(raw) : {}
}

ipcMain.handle('python:detect', async () => {
  const candidates = process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python']
  for (const command of candidates) {
    const result = await new Promise((resolve) => {
      const args = command === 'py' ? ['-3', '--version'] : ['--version']
      execFile(command, args, { timeout: 3000 }, (error, stdout, stderr) => {
        if (error) return resolve(null)
        resolve({ command, version: (stdout || stderr).trim() })
      })
    })
    if (result) return { found: true, ...result }
  }
  return { found: false, command: '', version: '未检测到 Python' }
})

ipcMain.handle('python:diagnose', async (_event, payload) => {
  const requested = String(payload?.command || 'python')
  const command = requested === 'py' || requested === 'python3' || requested === 'python' || existsSync(requested) ? requested : 'python'
  const args = command === 'py' ? ['-3', '-I', '-B', '-c'] : ['-I', '-B', '-c']
  const script = 'import importlib.util, json, sys\nmods = ["numpy", "pandas", "sklearn", "matplotlib"]\nprint(json.dumps({"python": sys.version.split()[0], "packages": {m: bool(importlib.util.find_spec(m)) for m in mods}}, ensure_ascii=False))'
  return new Promise((resolve) => {
    execFile(command, [...args, script], { timeout: 7000, windowsHide: true }, (error, stdout, stderr) => {
      if (error) return resolve({ found: false, command, version: '', packages: {}, error: (stderr || error.message).trim() })
      try { return resolve({ found: true, command, ...JSON.parse(stdout.trim()) }) } catch { return resolve({ found: true, command, version: stdout.trim(), packages: {}, error: '环境诊断结果无法解析' }) }
    })
  })
})

ipcMain.handle('python:select', async () => {
  const selection = await dialog.showOpenDialog(mainWindow, {
    title: '选择 Python 解释器',
    properties: ['openFile'],
    filters: process.platform === 'win32'
      ? [{ name: 'Python executable', extensions: ['exe'] }]
      : [{ name: 'Python executable', extensions: ['*'] }],
  })
  if (selection.canceled || !selection.filePaths[0]) return { canceled: true }
  const command = selection.filePaths[0]
  const version = await new Promise((resolve) => {
    execFile(command, ['--version'], { timeout: 3000 }, (error, stdout, stderr) => {
      if (error) return resolve('')
      resolve((stdout || stderr).trim())
    })
  })
  if (!version.startsWith('Python ')) return { canceled: false, valid: false, command, version: '所选文件不是可用的 Python 解释器' }
  return { canceled: false, valid: true, found: true, command, version }
})

function stopLanguageServer(webContentsId) {
  const service = languageServers.get(webContentsId)
  if (!service) return
  languageServers.delete(webContentsId)
  try { service.writer.end() } catch {}
  try { service.child.kill() } catch {}
}

ipcMain.handle('python-lsp:start', async (event, payload) => {
  const projectId = safeProjectId(payload?.projectId)
  if (!projectId) throw new Error('未知项目')
  stopLanguageServer(event.sender.id)
  const root = await ensureProject(projectId)
  const serverScript = app.isPackaged
    ? join(process.resourcesPath, 'app.asar.unpacked', 'node_modules', 'pyright', 'langserver.index.js')
    : require.resolve('pyright/langserver.index.js')
  const child = spawn(process.execPath, [serverScript, '--stdio'], {
    cwd: root,
    windowsHide: true,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', PYTHONIOENCODING: 'utf-8' },
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  const reader = new StreamMessageReader(child.stdout)
  const writer = new StreamMessageWriter(child.stdin)
  languageServers.set(event.sender.id, { child, reader, writer })
  reader.listen((message) => {
    if (!event.sender.isDestroyed()) event.sender.send('python-lsp:message', message)
  })
  child.stderr.on('data', (chunk) => {
    const message = chunk.toString().trim()
    if (message && !event.sender.isDestroyed()) event.sender.send('python-lsp:status', { level: 'error', message: message.slice(0, 2000) })
  })
  child.on('close', () => {
    languageServers.delete(event.sender.id)
    if (!event.sender.isDestroyed()) event.sender.send('python-lsp:status', { level: 'closed', message: 'Python 智能提示服务已停止。' })
  })
  event.sender.once('destroyed', () => stopLanguageServer(event.sender.id))
  return { rootUri: pathToFileURL(root).toString(), projectRoot: root, pythonPath: String(payload?.pythonPath || 'python') }
})

ipcMain.handle('python-lsp:send', async (event, payload) => {
  const service = languageServers.get(event.sender.id)
  if (!service) throw new Error('Python 智能提示服务尚未启动')
  await service.writer.write(payload?.message)
  return { ok: true }
})

ipcMain.handle('python-lsp:stop', async (event) => {
  stopLanguageServer(event.sender.id)
  return { ok: true }
})

ipcMain.handle('python:run', async (_event, payload) => {
  const code = String(payload?.code || '').slice(0, 20000)
  const requestedCommand = String(payload?.command || 'python')
  const isKnownCommand = ['python', 'python3', 'py'].includes(requestedCommand)
  const isSelectedPython = existsSync(requestedCommand) && /^python(?:w)?(?:\d+(?:\.\d+)*)?\.exe$/i.test(basename(requestedCommand))
  const command = isKnownCommand || isSelectedPython ? requestedCommand : 'python'
  const workdir = await mkdtemp(join(tmpdir(), 'wendao-'))
  const script = join(workdir, 'main.py')
  await writeFile(script, code, 'utf8')

  return new Promise((resolve) => {
    const args = command === 'py' ? ['-3', '-I', '-B', script] : ['-I', '-B', script]
    const child = spawn(command, args, {
      cwd: workdir,
      windowsHide: true,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONDONTWRITEBYTECODE: '1' },
    })
    let stdout = ''
    let stderr = ''
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      child.kill()
    }, 8000)

    child.stdout.on('data', (data) => { stdout += data.toString().slice(0, 12000) })
    child.stderr.on('data', (data) => { stderr += data.toString().slice(0, 12000) })
    child.on('error', async (error) => {
      clearTimeout(timer)
      await rm(workdir, { recursive: true, force: true })
      resolve({ ok: false, stdout, stderr: error.message, timedOut: false })
    })
    child.on('close', async (exitCode) => {
      clearTimeout(timer)
      await rm(workdir, { recursive: true, force: true })
      resolve({ ok: exitCode === 0 && !timedOut, stdout, stderr, timedOut, exitCode })
    })
  })
})

ipcMain.handle('projects:list', async () => {
  const projects = []
  for (const [id, definition] of Object.entries(PROJECT_DEFINITIONS)) {
    const root = await ensureProject(id)
    const entries = await readdir(root, { recursive: true, withFileTypes: true })
    projects.push({ id, title: definition.title, realm: definition.realm, summary: definition.summary, files: entries.filter((entry) => entry.isFile()).map((entry) => entry.name).sort() })
  }
  return { root: projectsRoot(), projects }
})

ipcMain.handle('projects:read', async (_event, payload) => {
  const projectId = safeProjectId(payload?.projectId)
  const fileName = String(payload?.fileName || '')
  if (!projectId) throw new Error('未知项目')
  await ensureProject(projectId)
  const target = safeProjectFile(projectId, fileName)
  if (!target) throw new Error('非法项目文件路径')
  return { projectId, fileName, content: await readFile(target, 'utf8') }
})

ipcMain.handle('projects:write', async (_event, payload) => {
  const projectId = safeProjectId(payload?.projectId)
  const fileName = String(payload?.fileName || '')
  const content = String(payload?.content || '').slice(0, 100000)
  if (!projectId) throw new Error('未知项目')
  await ensureProject(projectId)
  const target = safeProjectFile(projectId, fileName)
  if (!target) throw new Error('非法项目文件路径')
  await mkdir(join(target, '..'), { recursive: true })
  await writeFile(target, content, 'utf8')
  return { ok: true, fileName, bytes: Buffer.byteLength(content, 'utf8') }
})

ipcMain.handle('projects:checkpoint', async (_event, payload) => {
  const projectId = safeProjectId(payload?.projectId)
  if (!projectId) throw new Error('未知项目')
  const root = await ensureProject(projectId)
  const checkpointRoot = join(root, '.checkpoints')
  const existing = existsSync(checkpointRoot)
    ? (await readdir(checkpointRoot, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith('pre-'))
      .sort((a, b) => b.name.localeCompare(a.name))
    : []
  const latest = existing[0]
  const currentMain = safeProjectFile(projectId, 'main.py')
  const latestMain = latest ? join(checkpointRoot, latest.name, 'main.py') : null
  if (currentMain && latestMain && existsSync(currentMain) && existsSync(latestMain) && await readFile(currentMain, 'utf8') === await readFile(latestMain, 'utf8')) {
    return { ok: true, path: join(checkpointRoot, latest.name), stamp: latest.name, reused: true }
  }
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14)
  const target = join(checkpointRoot, stamp)
  await mkdir(target, { recursive: true })
  for (const fileName of Object.keys(PROJECT_DEFINITIONS[projectId].files)) {
    const source = safeProjectFile(projectId, fileName)
    const destination = join(target, fileName)
    await mkdir(join(destination, '..'), { recursive: true })
    await writeFile(destination, await readFile(source, 'utf8'), 'utf8')
  }
  const checkpointEntries = (await readdir(join(root, '.checkpoints'), { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('pre-'))
    .sort((a, b) => b.name.localeCompare(a.name))
  for (const stale of checkpointEntries.slice(10)) {
    await rm(join(root, '.checkpoints', stale.name), { recursive: true, force: true })
  }
  return { ok: true, path: target, stamp }
})

ipcMain.handle('projects:checkpoints', async (_event, payload) => {
  const projectId = safeProjectId(payload?.projectId)
  if (!projectId) throw new Error('未知项目')
  const root = await ensureProject(projectId)
  const checkpointRoot = join(root, '.checkpoints')
  if (!existsSync(checkpointRoot)) return { root: checkpointRoot, checkpoints: [] }
  const entries = await readdir(checkpointRoot, { withFileTypes: true })
  return {
    root: checkpointRoot,
    checkpoints: entries.filter((entry) => entry.isDirectory()).map((entry) => ({ stamp: entry.name, path: join(checkpointRoot, entry.name) })).sort((a, b) => b.stamp.localeCompare(a.stamp)).slice(0, 12),
  }
})

ipcMain.handle('projects:run', async (_event, payload) => {
  const projectId = safeProjectId(payload?.projectId)
  const entry = String(payload?.entry || 'main.py')
  const requestedCommand = String(payload?.command || 'python')
  const isKnownCommand = ['python', 'python3', 'py'].includes(requestedCommand)
  const isSelectedPython = existsSync(requestedCommand) && /^python(?:w)?(?:\d+(?:\.\d+)*)?\.exe$/i.test(basename(requestedCommand))
  const command = isKnownCommand || isSelectedPython ? requestedCommand : 'python'
  if (!projectId) throw new Error('未知项目')
  const root = await ensureProject(projectId)
  const script = safeProjectFile(projectId, entry)
  if (!script || !existsSync(script)) throw new Error('项目入口文件不存在')
  return new Promise((resolve) => {
    const args = command === 'py' ? ['-3', '-I', '-B', script] : ['-I', '-B', script]
    const child = spawn(command, args, {
      cwd: root,
      windowsHide: true,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONDONTWRITEBYTECODE: '1' },
    })
    let stdout = ''
    let stderr = ''
    let timedOut = false
    const timer = setTimeout(() => { timedOut = true; child.kill() }, 10000)
    child.stdout.on('data', (data) => { stdout += data.toString().slice(0, 16000) })
    child.stderr.on('data', (data) => { stderr += data.toString().slice(0, 16000) })
    child.on('error', (error) => { clearTimeout(timer); resolve({ ok: false, stdout, stderr: error.message, timedOut: false }) })
    child.on('close', (exitCode) => { clearTimeout(timer); resolve({ ok: exitCode === 0 && !timedOut, stdout, stderr, timedOut, exitCode }) })
  })
})

ipcMain.handle('projects:test', async (_event, payload) => {
  const projectId = safeProjectId(payload?.projectId)
  const requestedCommand = String(payload?.command || 'python')
  const isKnownCommand = ['python', 'python3', 'py'].includes(requestedCommand)
  const isSelectedPython = existsSync(requestedCommand) && /^python(?:w)?(?:\d+(?:\.\d+)*)?\.exe$/i.test(basename(requestedCommand))
  const command = isKnownCommand || isSelectedPython ? requestedCommand : 'python'
  if (!projectId) throw new Error('未知项目')
  const root = await ensureProject(projectId)
  const testFile = safeProjectFile(projectId, 'tests/test_main.py')
  const requestedTest = String(payload?.testName || '')
  const safeTestName = /^test_[a-zA-Z0-9_]+$/.test(requestedTest) ? requestedTest : ''
  const configuredTimeoutMs = Number(process.env.PROJECT_TEST_TIMEOUT_MS || 180000)
  const testTimeoutMs = Number.isFinite(configuredTimeoutMs)
    ? Math.min(600000, Math.max(30000, configuredTimeoutMs))
    : 180000
  if (!testFile || !existsSync(testFile)) throw new Error('测试文件不存在')
  const runner = [
    'import importlib.util, inspect, sys',
    `sys.path.insert(0, ${JSON.stringify(root)})`,
    `spec = importlib.util.spec_from_file_location('wendao_tests', ${JSON.stringify(testFile)})`,
    'module = importlib.util.module_from_spec(spec)',
    'spec.loader.exec_module(module)',
    `requested = ${JSON.stringify(safeTestName)}`,
    'tests = [(name, value) for name, value in vars(module).items() if name.startswith("test_") and callable(value) and (not requested or name == requested)]',
    'assert tests, "未找到当前里程碑测试"',
    'for name, test in tests:\n    try:\n        test()\n        print("PASS " + name)\n    except AssertionError as error:\n        print("WENDAO_TEST_FAIL " + name + ": " + (str(error) or "断言条件未满足"), file=sys.stderr)\n        raise',
    'print("TESTS_PASS " + str(len(tests)))',
  ].join('\n')
  return new Promise((resolve) => {
    const args = command === 'py' ? ['-3', '-I', '-B', '-c', runner] : ['-I', '-B', '-c', runner]
    const child = spawn(command, args, {
      cwd: root,
      windowsHide: true,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONDONTWRITEBYTECODE: '1' },
    })
    let stdout = ''
    let stderr = ''
    let timedOut = false
    const timer = setTimeout(() => { timedOut = true; child.kill() }, testTimeoutMs)
    child.stdout.on('data', (data) => { stdout += data.toString().slice(0, 16000) })
    child.stderr.on('data', (data) => { stderr += data.toString().slice(0, 16000) })
    child.on('error', (error) => { clearTimeout(timer); resolve({ ok: false, stdout, stderr: error.message, timedOut: false }) })
    child.on('close', (exitCode) => { clearTimeout(timer); resolve({ ok: exitCode === 0 && !timedOut, stdout, stderr, timedOut, exitCode }) })
  })
})

ipcMain.handle('sect:start', async (_event, profile) => {
  if (sectServer) return { running: true, url: `http://${firstLanAddress()}:${SECT_PORT}` }
  sectProfile = profile
  sectServer = createServer(async (request, response) => {
    if (request.method === 'OPTIONS') return sendJson(response, 204, {})
    if (request.method === 'GET' && request.url === '/api/leaderboard') {
      const records = await readLeaderboard()
      return sendJson(response, 200, { sect: sectProfile?.sectName || '万象宗', records })
    }
    if (request.method === 'POST' && request.url === '/api/score') {
      try {
        const record = await parseBody(request)
        const records = await readLeaderboard()
        const clean = {
          id: String(record.id || '').slice(0, 80),
          name: String(record.name || '无名修士').slice(0, 20),
          realm: String(record.realm || '炼气一层').slice(0, 20),
          score: Math.max(0, Number(record.score) || 0),
          streak: Math.max(0, Number(record.streak) || 0),
        }
        const next = [...records.filter((item) => item.id !== clean.id), clean]
          .sort((a, b) => b.score - a.score)
          .slice(0, 100)
        await saveLeaderboard(next)
        return sendJson(response, 200, { records: next })
      } catch (error) {
        return sendJson(response, 400, { error: error.message })
      }
    }
    return sendJson(response, 404, { error: 'not_found' })
  })
  await new Promise((resolve, reject) => {
    sectServer.once('error', reject)
    sectServer.listen(SECT_PORT, SECT_BIND_ADDRESS, resolve)
  })
  return { running: true, url: `http://${firstLanAddress()}:${SECT_PORT}` }
})

ipcMain.handle('sect:stop', async () => {
  if (!sectServer) return { running: false }
  await new Promise((resolve) => sectServer.close(resolve))
  sectServer = null
  return { running: false }
})

ipcMain.handle('sect:status', () => ({
  running: Boolean(sectServer),
  url: sectServer ? `http://${firstLanAddress()}:${SECT_PORT}` : '',
}))

ipcMain.handle('sect:leaderboard', async (_event, baseUrl) => {
  if (!baseUrl && sectServer) return { ok: true, data: { sect: sectProfile?.sectName || '万象宗', records: await readLeaderboard() } }
  const response = await fetch(`${String(baseUrl).replace(/\/$/, '')}/api/leaderboard`)
  return { ok: response.ok, data: await response.json() }
})

ipcMain.handle('sect:submit', async (_event, baseUrl, record) => {
  const target = baseUrl || (sectServer ? `http://${LOCAL_HOST}:${SECT_PORT}` : '')
  if (!target) return { ok: false, error: '尚未连接宗门主机' }
  const response = await fetch(`${String(target).replace(/\/$/, '')}/api/score`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(record),
  })
  return { ok: response.ok, data: await response.json() }
})

ipcMain.handle('server:default-url', () => `http://${firstLanAddress()}:${DEFAULT_SERVER_PORT}`)

app.whenReady().then(() => {
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  for (const id of languageServers.keys()) stopLanguageServer(id)
  if (process.platform !== 'darwin') app.quit()
})
