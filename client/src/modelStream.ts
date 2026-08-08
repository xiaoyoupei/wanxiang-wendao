export type ModelStreamSource = 'llm' | 'fallback'

type ModelStreamEvent = {
  event?: 'token' | 'done' | 'error'
  content?: string
  source?: ModelStreamSource
  detail?: string
  passed?: boolean
  score?: number
  feedback?: string
  submitted?: boolean
  state?: unknown
  player?: { score: number; stones: number }
  progress?: { stage: number; tests_passed: number; last_passed: boolean }
}

async function responseError(response: Response) {
  const body = await response.text()
  try {
    return (JSON.parse(body) as { error?: string }).error || body
  } catch {
    return body
  }
}

export async function consumeModelStream(
  response: Response,
  onToken: (content: string, source: ModelStreamSource) => void,
) {
  if (!response.ok) throw new Error((await responseError(response)) || '模型暂时没有回应')
  if (!response.body) throw new Error('模型响应不支持流式读取')

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let content = ''
  let source: ModelStreamSource = 'llm'
  let doneEvent: ModelStreamEvent | undefined

  const acceptLine = (line: string) => {
    if (!line.startsWith('data:')) return
    const data = line.slice(5).trim()
    if (!data) return
    const event = JSON.parse(data) as ModelStreamEvent
    if (event.event === 'token' && event.content) {
      content += event.content
      source = event.source || source
      onToken(content, source)
    }
    if (event.event === 'error') throw new Error(event.detail || '模型响应中断')
    if (event.event === 'done') doneEvent = event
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
  if (!content && doneEvent?.feedback) content = doneEvent.feedback
  if (!content) throw new Error('模型没有返回可显示的内容')
  return { content, source, done: doneEvent }
}
