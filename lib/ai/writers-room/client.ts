// 客户端消费后台静默编剧室 NDJSON 流：提供细粒度静默工序文案（不展示中间聊天讨论），支持 AbortSignal 随时中止。
import { AiActionError, type AiErrorType } from '../errors'
import type { Project } from '@/lib/types/project'
import type { WritersRoomTier } from '@/lib/continuity/assembler'
import type { WritersRoomScenePatch } from '../lg-writers-room'

export interface WritersRoomProgress {
  tier: WritersRoomTier
  stage: 'break' | 'staff' | 'synthesize' | 'fast_track'
  staffDone: number
  staffTotal: number
  label: string
}

type StreamFrame =
  | { type: 'run'; runId: string; tier: WritersRoomTier }
  | ({ type: 'stage' } & WritersRoomProgress)
  | { type: 'done'; tier: WritersRoomTier; patch: WritersRoomScenePatch; warnings: string[] }
  | { type: 'error'; error: string; errorType?: string }

function toAiErrorType(raw?: string): AiErrorType {
  if (raw === 'no_cli' || raw === 'timeout' || raw === 'parse_failed' || raw === 'truncated') {
    return raw
  }
  return 'unknown'
}

export async function streamWritersRoomScene(opts: {
  project: Project
  nodeId: string
  forceTier?: WritersRoomTier
  instruction?: string
  signal?: AbortSignal
  onProgress?: (progress: WritersRoomProgress) => void
}): Promise<{ tier: WritersRoomTier; patch: WritersRoomScenePatch; warnings: string[]; runId?: string }> {
  const { project, nodeId, forceTier, instruction, signal, onProgress } = opts
  const res = await fetch('/api/ai/writers-room/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: project.aiMode,
      context: { project, nodeId, forceTier, instruction },
    }),
    signal,
  })

  if (res.status === 401 && typeof window !== 'undefined') {
    window.location.href = '/login'
    throw new AiActionError('会话已过期，请重新登录')
  }
  if (!res.ok || !res.body) {
    const errData = await res.json().catch(() => ({}))
    throw new AiActionError(errData.error || `编剧室请求失败 (HTTP ${res.status})`, toAiErrorType(errData.errorType))
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  let runId: string | undefined
  let finalResult: { tier: WritersRoomTier; patch: WritersRoomScenePatch; warnings: string[]; runId?: string } | null = null

  const onAbort = () => { reader.cancel().catch(() => {}) }
  if (signal?.aborted) onAbort()
  else signal?.addEventListener('abort', onAbort, { once: true })

  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      buf += decoder.decode(value, { stream: true })
      const lines = buf.split('\n')
      buf = lines.pop() ?? ''
      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed) continue
        const evt = JSON.parse(trimmed) as StreamFrame
        if (evt.type === 'run') {
          runId = evt.runId
        } else if (evt.type === 'stage') {
          onProgress?.({
            tier: evt.tier,
            stage: evt.stage,
            staffDone: evt.staffDone,
            staffTotal: evt.staffTotal,
            label: evt.label,
          })
        } else if (evt.type === 'done') {
          finalResult = { tier: evt.tier, patch: evt.patch, warnings: evt.warnings ?? [], runId }
        } else if (evt.type === 'error') {
          throw new AiActionError(evt.error, toAiErrorType(evt.errorType), runId)
        }
      }
    }
  } finally {
    signal?.removeEventListener('abort', onAbort)
    reader.releaseLock()
  }

  if (signal?.aborted) throw new DOMException('已取消编剧室生成', 'AbortError')
  if (!finalResult) {
    throw new AiActionError('编剧室连接意外中断，请重试', 'unknown', runId)
  }
  return finalResult
}
