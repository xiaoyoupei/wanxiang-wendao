import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { executorConfig } from './config.js'

export type ExecutionResult = { ok: boolean; stdout: string; stderr: string; timedOut: boolean; exitCode: number | null; verificationToken?: string }

const dockerImage = executorConfig.image
const projectDockerImage = executorConfig.projectImage
const timeoutMs = executorConfig.timeoutMs

function limitedAppend(value: string, chunk: Buffer) {
  return (value + chunk.toString('utf8')).slice(0, 12_000)
}

/** Runs server-graded code in a throwaway, networkless Docker container. */
async function runDockerPython(source: string, harness: string, image: string, prefix: string, asModule = false): Promise<ExecutionResult> {
  const containerName = `wendao-${prefix}-${randomUUID()}`
  const script = asModule
    ? [
        'import base64',
        `_source = base64.b64decode('${Buffer.from(source, 'utf8').toString('base64')}').decode('utf-8')`,
        `_harness = base64.b64decode('${Buffer.from(harness, 'utf8').toString('base64')}').decode('utf-8')`,
        `_scope = {'__name__': 'wendao_submission', '__file__': '/tmp/wendao-submission/main.py'}`,
        `exec(compile(_source, _scope['__file__'], 'exec'), _scope, _scope)`,
        `exec(compile(_harness, '<wendao-harness>', 'exec'), _scope, _scope)`,
      ].join('\n')
    : `${source}\n\n${harness}`
  return new Promise((resolve) => {
    const args = [
      'run', '--rm', '-i', '--name', containerName, '--network', 'none', '--read-only', '--cap-drop', 'ALL',
      '--pids-limit', '64', '--memory', '192m', '--cpus', '0.5',
      '--tmpfs', '/tmp:rw,noexec,nosuid,size=16m',
      image, 'python', '-I', '-B', '-',
    ]
    const process = spawn('docker', args, { windowsHide: true })
    let stdout = ''
    let stderr = ''
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      spawn('docker', ['kill', containerName], { windowsHide: true, stdio: 'ignore' })
      process.kill()
    }, timeoutMs)
    process.stdout.on('data', (chunk: Buffer) => { stdout = limitedAppend(stdout, chunk) })
    process.stderr.on('data', (chunk: Buffer) => { stderr = limitedAppend(stderr, chunk) })
    process.stdin.on('error', () => undefined)
    process.stdin.end(script)
    process.on('error', (error) => {
      clearTimeout(timer)
      resolve({ ok: false, stdout, stderr: error.message, timedOut: false, exitCode: null })
    })
    process.on('close', (exitCode) => {
      clearTimeout(timer)
      resolve({ ok: exitCode === 0 && !timedOut, stdout, stderr, timedOut, exitCode })
    })
  })
}

/** Runs ranked code against a small standard-library-only harness. */
export async function runRankedPython(source: string, harness: string): Promise<ExecutionResult> {
  return runDockerPython(source, harness, dockerImage, 'ranked')
}

/** Runs project milestones in the prebuilt data-science executor image. */
export async function runProjectPython(source: string, harness: string): Promise<ExecutionResult> {
  const verificationToken = randomUUID()
  const securedHarness = harness.split('WENDAO_MILESTONE_PASS').join(`WENDAO_MILESTONE_PASS:${verificationToken}`)
  return { ...await runDockerPython(source, securedHarness, projectDockerImage, 'project', true), verificationToken }
}

export const rankedChallenges = {
  'mean-basics': {
    title: '凝气成形：平均值',
    harness: [
      "assert mean([2, 4, 6]) == 4.0, 'mean([2, 4, 6]) must return 4.0'",
      "assert mean([1, 3]) == 2.0, 'mean([1, 3]) must return 2.0'",
      "print('WENDAO_PASS')",
    ].join('\n'),
  },
  'ledger-weekly-001': {
    title: '周赛 · 灵脉真假账',
    harness: [
      "rows = [",
      " {'transaction_id':'T-101','amount':128,'quantity':4,'hour':19},",
      " {'transaction_id':'T-102','amount':460,'quantity':2,'hour':10},",
      " {'transaction_id':'T-103','amount':215,'quantity':5,'hour':20},",
      " {'transaction_id':'T-104','amount':980,'quantity':18,'hour':23},",
      " {'transaction_id':'T-105','amount':None,'quantity':6,'hour':12},",
      " {'transaction_id':'T-106','amount':4720,'quantity':3,'hour':12},",
      " {'transaction_id':'T-107','amount':340,'quantity':4,'hour':15},",
      " {'transaction_id':'T-109','amount':1280,'quantity':12,'hour':22},",
      " {'transaction_id':'T-113','amount':None,'quantity':9,'hour':13},",
      " {'transaction_id':'T-115','amount':4980,'quantity':1,'hour':23},",
      " {'transaction_id':'T-118','amount':2400,'quantity':16,'hour':22},",
      "]",
      "result = audit_transactions(rows)",
      "assert sorted(result) == ['T-104', 'T-105', 'T-106', 'T-109', 'T-113', 'T-115', 'T-118']",
      "print('WENDAO_PASS')",
    ].join('\n'),
  },
} as const
