/// <reference types="vite/client" />

type PythonResult = {
  ok: boolean
  stdout: string
  stderr: string
  timedOut?: boolean
  exitCode?: number
}

type LeaderboardRecord = {
  id: string
  name: string
  realm: string
  score: number
  streak: number
  npc?: boolean
}

type ProjectSummary = {
  id: string
  title: string
  realm: string
  summary: string
  files: string[]
}

interface Window {
  wendao?: {
    platform: string
    detectPython: () => Promise<{ found: boolean; command: string; version: string }>
    diagnosePython: (payload: { command?: string }) => Promise<{ found: boolean; command: string; python?: string; version?: string; packages: Record<string, boolean>; error?: string }>
    selectPython: () => Promise<{ canceled: boolean; valid?: boolean; found?: boolean; command?: string; version?: string }>
    startPythonLanguageServer: (payload: { projectId: string; pythonPath: string }) => Promise<{ rootUri: string; projectRoot: string; pythonPath: string }>
    sendPythonLanguageMessage: (message: unknown) => Promise<{ ok: boolean }>
    stopPythonLanguageServer: () => Promise<{ ok: boolean }>
    onPythonLanguageMessage: (callback: (message: unknown) => void) => () => void
    onPythonLanguageStatus: (callback: (status: { level: string; message: string }) => void) => () => void
    runPython: (payload: { code: string; command: string }) => Promise<PythonResult>
    listProjects: () => Promise<{ root: string; projects: ProjectSummary[] }>
    readProjectFile: (payload: { projectId: string; fileName: string }) => Promise<{ projectId: string; fileName: string; content: string }>
    writeProjectFile: (payload: { projectId: string; fileName: string; content: string }) => Promise<{ ok: boolean; fileName: string; bytes: number }>
    checkpointProject: (payload: { projectId: string }) => Promise<{ ok: boolean; path: string; stamp: string }>
    listProjectCheckpoints: (payload: { projectId: string }) => Promise<{ root: string; checkpoints: Array<{ stamp: string; path: string }> }>
    runProject: (payload: { projectId: string; entry: string; command: string }) => Promise<PythonResult>
    testProject: (payload: { projectId: string; command: string; testName?: string }) => Promise<PythonResult>
    getDefaultServerUrl: () => Promise<string>
    startSect: (profile: { sectName: string }) => Promise<{ running: boolean; url: string }>
    stopSect: () => Promise<{ running: boolean }>
    getSectStatus: () => Promise<{ running: boolean; url: string }>
    getLeaderboard: (baseUrl: string) => Promise<{ ok: boolean; data: { sect: string; records: LeaderboardRecord[] } }>
    submitScore: (baseUrl: string, record: LeaderboardRecord) => Promise<{ ok: boolean; data?: unknown; error?: string }>
  }
}
