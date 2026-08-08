import type * as Monaco from 'monaco-editor'

type JsonRpcMessage = {
  jsonrpc?: '2.0'
  id?: number | string
  method?: string
  params?: unknown
  result?: unknown
  error?: { code: number; message: string }
}

type LspPosition = { line: number; character: number }
type LspRange = { start: LspPosition; end: LspPosition }
type LspLocation = { uri: string; range: LspRange }
type LspDiagnostic = { range: LspRange; severity?: number; message: string; source?: string; code?: string | number }
type LspCompletion = {
  label: string
  kind?: number
  detail?: string
  documentation?: string | { value?: string }
  insertText?: string
  insertTextFormat?: number
  sortText?: string
  filterText?: string
  textEdit?: { range?: LspRange; newText?: string }
}

function toMonacoRange(monaco: typeof Monaco, range: LspRange) {
  return new monaco.Range(range.start.line + 1, range.start.character + 1, range.end.line + 1, range.end.character + 1)
}

function completionKind(monaco: typeof Monaco, kind?: number) {
  const kinds = monaco.languages.CompletionItemKind
  const mapping: Record<number, Monaco.languages.CompletionItemKind> = {
    1: kinds.Text, 2: kinds.Method, 3: kinds.Function, 4: kinds.Constructor, 5: kinds.Field,
    6: kinds.Variable, 7: kinds.Class, 8: kinds.Interface, 9: kinds.Module, 10: kinds.Property,
    11: kinds.Unit, 12: kinds.Value, 13: kinds.Enum, 14: kinds.Keyword, 15: kinds.Snippet,
    17: kinds.File, 18: kinds.Reference, 20: kinds.Folder, 21: kinds.EnumMember, 22: kinds.Constant,
    23: kinds.Struct, 24: kinds.Event, 25: kinds.Operator, 26: kinds.TypeParameter,
  }
  return mapping[kind || 0] ?? kinds.Property
}

export class PythonLanguageBridge {
  private requestId = 1
  private version = 1
  private rootUri = ''
  private fileName = ''
  private fileUri = ''
  private disposed = false
  private pending = new Map<number | string, { resolve: (value: unknown) => void; reject: (error: Error) => void }>()
  private disposables: Monaco.IDisposable[] = []
  private removeMessage?: () => void
  private removeStatus?: () => void

  constructor(
    private monaco: typeof Monaco,
    private editor: Monaco.editor.IStandaloneCodeEditor,
    private projectId: string,
    private pythonPath: string,
    private onStatus: (status: string) => void,
  ) {}

  async start(fileName: string, content: string) {
    if (!window.wendao?.startPythonLanguageServer || !window.wendao.onPythonLanguageMessage) {
      this.onStatus('当前浏览器模式不支持 Pyright；桌面端将自动启用。')
      return
    }
    this.removeMessage = window.wendao.onPythonLanguageMessage((message) => this.receive(message as JsonRpcMessage))
    this.removeStatus = window.wendao.onPythonLanguageStatus?.((status) => this.onStatus(status.message))
    const started = await window.wendao.startPythonLanguageServer({ projectId: this.projectId, pythonPath: this.pythonPath })
    this.rootUri = started.rootUri.endsWith('/') ? started.rootUri : `${started.rootUri}/`
    await this.request('initialize', {
      processId: null,
      rootUri: this.rootUri.slice(0, -1),
      capabilities: {
        workspace: { configuration: true },
        textDocument: {
          synchronization: { dynamicRegistration: false, didSave: true },
          completion: { completionItem: { snippetSupport: true, documentationFormat: ['markdown', 'plaintext'] } },
          hover: { contentFormat: ['markdown', 'plaintext'] },
          signatureHelp: { signatureInformation: { documentationFormat: ['markdown', 'plaintext'], parameterInformation: { labelOffsetSupport: true } } },
          definition: { linkSupport: false },
          publishDiagnostics: { relatedInformation: true },
        },
      },
      initializationOptions: { pythonPath: this.pythonPath },
      clientInfo: { name: '万象问道', version: '1.0.0' },
    })
    await this.notify('initialized', {})
    await this.notify('workspace/didChangeConfiguration', { settings: this.configuration() })
    this.registerProviders()
    await this.openDocument(fileName, content)
    this.onStatus('Pyright 已连接 · 输入“对象.”查看方法提示')
  }

  private configuration() {
    return { python: { pythonPath: this.pythonPath, analysis: { typeCheckingMode: 'basic', diagnosticMode: 'openFilesOnly', autoImportCompletions: true, useLibraryCodeForTypes: true } } }
  }

  private async send(message: JsonRpcMessage) {
    if (this.disposed || !window.wendao?.sendPythonLanguageMessage) return
    await window.wendao.sendPythonLanguageMessage({ jsonrpc: '2.0', ...message })
  }

  private request(method: string, params: unknown) {
    const id = this.requestId++
    return new Promise<unknown>((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.send({ id, method, params }).catch((error) => { this.pending.delete(id); reject(error) })
    })
  }

  private notify(method: string, params: unknown) {
    return this.send({ method, params })
  }

  private receive(message: JsonRpcMessage) {
    if (message.id !== undefined && !message.method) {
      const pending = this.pending.get(message.id)
      if (!pending) return
      this.pending.delete(message.id)
      if (message.error) pending.reject(new Error(message.error.message))
      else pending.resolve(message.result)
      return
    }
    if (message.id !== undefined && message.method) {
      const result = message.method === 'workspace/configuration'
        ? ((message.params as { items?: unknown[] })?.items || []).map(() => this.configuration())
        : null
      void this.send({ id: message.id, result })
      return
    }
    if (message.method === 'textDocument/publishDiagnostics') {
      const params = message.params as { uri: string; diagnostics: LspDiagnostic[] }
      const diagnosticUri = this.monaco.Uri.parse(params.uri).toString()
      const model = this.monaco.editor.getModels().find((item) => item.uri.toString() === diagnosticUri)
      if (!model) return
      this.monaco.editor.setModelMarkers(model, 'pyright', params.diagnostics.map((item) => ({
        ...toMonacoRange(this.monaco, item.range),
        severity: item.severity === 1 ? this.monaco.MarkerSeverity.Error : item.severity === 2 ? this.monaco.MarkerSeverity.Warning : this.monaco.MarkerSeverity.Info,
        message: item.message,
        source: item.source || 'Pyright',
        code: item.code === undefined ? undefined : String(item.code),
      })))
    }
  }

  private registerProviders() {
    this.disposables.push(this.monaco.languages.registerCompletionItemProvider('python', {
      triggerCharacters: ['.'],
      provideCompletionItems: async (model, position, _context, token) => {
        if (token.isCancellationRequested || model !== this.editor.getModel()) return { suggestions: [] }
        const result = await this.request('textDocument/completion', { textDocument: { uri: this.fileUri }, position: { line: position.lineNumber - 1, character: position.column - 1 }, context: { triggerKind: 1 } }) as LspCompletion[] | { items?: LspCompletion[] } | null
        const items = Array.isArray(result) ? result : result?.items || []
        const word = model.getWordUntilPosition(position)
        const fallbackRange = new this.monaco.Range(position.lineNumber, word.startColumn, position.lineNumber, word.endColumn)
        return { suggestions: items.map((item) => ({
          label: item.label,
          kind: completionKind(this.monaco, item.kind),
          detail: item.detail,
          documentation: typeof item.documentation === 'string' ? item.documentation : item.documentation?.value,
          insertText: item.textEdit?.newText || item.insertText || item.label,
          insertTextRules: item.insertTextFormat === 2 ? this.monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet : undefined,
          sortText: item.sortText,
          filterText: item.filterText,
          range: item.textEdit?.range ? toMonacoRange(this.monaco, item.textEdit.range) : fallbackRange,
        })) }
      },
    }))
    this.disposables.push(this.monaco.languages.registerHoverProvider('python', {
      provideHover: async (model, position) => {
        if (model !== this.editor.getModel()) return null
        const result = await this.request('textDocument/hover', { textDocument: { uri: this.fileUri }, position: { line: position.lineNumber - 1, character: position.column - 1 } }) as { contents?: string | { value?: string } | Array<string | { value?: string }>; range?: LspRange } | null
        if (!result?.contents) return null
        const values = Array.isArray(result.contents) ? result.contents : [result.contents]
        return { range: result.range ? toMonacoRange(this.monaco, result.range) : undefined, contents: values.map((item) => ({ value: typeof item === 'string' ? item : item.value || '' })) }
      },
    }))
    this.disposables.push(this.monaco.languages.registerSignatureHelpProvider('python', {
      signatureHelpTriggerCharacters: ['(', ','],
      provideSignatureHelp: async (model, position) => {
        if (model !== this.editor.getModel()) return null
        const value = await this.request('textDocument/signatureHelp', { textDocument: { uri: this.fileUri }, position: { line: position.lineNumber - 1, character: position.column - 1 } }) as Monaco.languages.SignatureHelp | null
        return value ? { value, dispose: () => undefined } : null
      },
    }))
    this.disposables.push(this.monaco.languages.registerDefinitionProvider('python', {
      provideDefinition: async (model, position) => {
        if (model !== this.editor.getModel()) return null
        const result = await this.request('textDocument/definition', { textDocument: { uri: this.fileUri }, position: { line: position.lineNumber - 1, character: position.column - 1 } }) as LspLocation | LspLocation[] | null
        if (!result) return null
        return (Array.isArray(result) ? result : [result]).map((item) => ({ uri: this.monaco.Uri.parse(item.uri), range: toMonacoRange(this.monaco, item.range) }))
      },
    }))
  }

  async openDocument(fileName: string, content: string) {
    if (!this.rootUri || !fileName.endsWith('.py')) return
    if (this.fileUri) await this.notify('textDocument/didClose', { textDocument: { uri: this.fileUri } })
    this.fileName = fileName
    this.fileUri = new URL(fileName.split('\\').join('/'), this.rootUri).toString()
    this.version = 1
    const current = this.editor.getModel()
    if (current && current.uri.toString() !== this.fileUri) {
      const model = this.monaco.editor.getModel(this.monaco.Uri.parse(this.fileUri)) || this.monaco.editor.createModel(content, 'python', this.monaco.Uri.parse(this.fileUri))
      this.editor.setModel(model)
    }
    await this.notify('textDocument/didOpen', { textDocument: { uri: this.fileUri, languageId: 'python', version: this.version, text: content } })
  }

  updateDocument(content: string) {
    if (!this.fileUri) return
    this.version += 1
    void this.notify('textDocument/didChange', { textDocument: { uri: this.fileUri, version: this.version }, contentChanges: [{ text: content }] })
  }

  async dispose() {
    this.disposed = true
    this.disposables.forEach((item) => item.dispose())
    this.removeMessage?.()
    this.removeStatus?.()
    this.pending.forEach((item) => item.reject(new Error('Python language service disposed')))
    this.pending.clear()
    await window.wendao?.stopPythonLanguageServer?.().catch(() => undefined)
  }
}
