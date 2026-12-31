import { NextRequest } from 'next/server'
import { RunCollectorCallbackHandler } from '@langchain/core/tracers/run_collector'
import { withAuth } from '@/lib/server/auth'
import { guardContext } from '@/lib/server/request-guard'
import { getRunId } from '@/lib/ai/lc-chains'
import {
  writersRoomGraph,
  prepareWritersRoomState,
  normalizeSynthesizedPatch,
  type WritersRoomStateType,
} from '@/lib/ai/lg-writers-room'
import type { WritersRoomTier } from '@/lib/continuity/assembler'
import type { Project, AiMode } from '@/lib/types/project'

type GraphUpdate = Partial<Record<
  'showrunnerBreak' | 'staffCharacter' | 'staffEvent' | 'staffDialogue' | 'staffContinuity' | 'showrunnerSynthesize' | 'fastTrackSynthesize',
  Partial<WritersRoomStateType>
>>

function classifyError(msg: string): { error: string; errorType: string } {
  if (msg.startsWith('no_cli:')) return { error: msg, errorType: 'no_cli' }
  if (msg.startsWith('timeout:')) return { error: msg, errorType: 'timeout' }
  if (msg.startsWith('parse_failed:')) return { error: msg, errorType: 'parse_failed' }
  if (msg.startsWith('truncated:')) return { error: msg, errorType: 'truncated' }
  return { error: msg, errorType: 'unknown' }
}

export const POST = withAuth(async (req: NextRequest) => {
  const body = await req.json()
  const guarded = guardContext(body.context)
  if (!guarded.ok) {
    return Response.json({ ok: false, error: guarded.error, errorType: 'bad_request' }, { status: 400 })
  }

  const ctx = guarded.context
  const project = ctx.project as Project | undefined
  const nodeId = ctx.nodeId as string | undefined
  const forceTier = ctx.forceTier as WritersRoomTier | undefined
  const instruction = typeof ctx.instruction === 'string' ? ctx.instruction.trim() || undefined : undefined
  const mode = (body.mode as AiMode | undefined) ?? project?.aiMode

  if (!project || !Array.isArray(project.nodes) || !nodeId) {
    return Response.json({ ok: false, error: '缺少有效的 project 或 nodeId', errorType: 'bad_request' }, { status: 400 })
  }

  let prepared: ReturnType<typeof prepareWritersRoomState>
  try {
    prepared = prepareWritersRoomState(project, nodeId, { forceTier, instruction, mode })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    return Response.json({ ok: false, error: msg, errorType: 'bad_request' }, { status: 400 })
  }

  const encoder = new TextEncoder()
  const collector = new RunCollectorCallbackHandler()
  const abort = new AbortController()
  const onReqAbort = () => abort.abort()
  req.signal.addEventListener('abort', onReqAbort, { once: true })

  const stream = new ReadableStream({
    async start(controller) {
      const send = (evt: Record<string, unknown>) => {
        if (abort.signal.aborted) return
        try {
          controller.enqueue(encoder.encode(JSON.stringify(evt) + '\n'))
        } catch {
          abort.abort()
        }
      }

      let rootRunId: string | null = null
      let runIdSent = false
      const sendRunId = () => {
        if (runIdSent) return
        const runId = getRunId(collector) ?? rootRunId
        if (!runId) return
        send({ type: 'run', runId, tier: prepared.initialState.tier })
        runIdSent = true
      }

      // 立即发首帧告知本场调度档位，前端即刻展示静默编剧室工序状态
      send({
        type: 'stage',
        tier: prepared.initialState.tier,
        stage: prepared.initialState.tier === 'full_room' ? 'break' : 'fast_track',
        staffDone: 0,
        staffTotal: prepared.initialState.tier === 'full_room' ? 4 : 1,
        label: prepared.initialState.tier === 'full_room'
          ? '① 主编剧正在核对前后戏账本并破题…'
          : '编剧室正在对照连续性账本快速统稿…',
      })

      let staffDone = 0
      let synthesized = prepared.initialState.synthesized
      const warnings: string[] = []

      try {
        const iterator = await writersRoomGraph.stream(prepared.initialState, {
          streamMode: 'updates',
          signal: abort.signal,
          callbacks: [collector, {
            handleChainStart: (_chain: unknown, _inputs: unknown, runId: string, parentRunId?: string) => {
              if (!parentRunId && !rootRunId) rootRunId = runId
            },
          }],
        })

        for await (const update of iterator as AsyncIterable<GraphUpdate>) {
          sendRunId()

          if (update.showrunnerBreak) {
            send({
              type: 'stage',
              tier: 'full_room',
              stage: 'staff',
              staffDone: 0,
              staffTotal: 4,
              label: '② 四岗副编剧并行编写中（角色 / 事件 / 对白 / 衔接 0/4）…',
            })
          }

          const staffKeys = ['staffCharacter', 'staffEvent', 'staffDialogue', 'staffContinuity'] as const
          for (const key of staffKeys) {
            const part = update[key]
            if (!part) continue
            staffDone += 1
            if (part.warnings) warnings.push(...part.warnings)
            send({
              type: 'stage',
              tier: 'full_room',
              stage: staffDone >= 4 ? 'synthesize' : 'staff',
              staffDone,
              staffTotal: 4,
              label: staffDone >= 4
                ? '③ 四岗交稿完毕，主编剧正在统稿合成与校准文风…'
                : `② 四岗副编剧并行编写中（已完成 ${staffDone}/4）…`,
            })
          }

          if (update.showrunnerSynthesize?.synthesized) {
            synthesized = update.showrunnerSynthesize.synthesized
          }
          if (update.fastTrackSynthesize?.synthesized) {
            synthesized = update.fastTrackSynthesize.synthesized
          }
        }

        sendRunId()
        if (!synthesized) {
          throw new Error('parse_failed: 编剧室未能生成有效的统稿结果')
        }

        const patch = normalizeSynthesizedPatch(project, prepared.targetNode, synthesized, prepared.castIds)
        send({ type: 'done', tier: prepared.initialState.tier, patch, warnings })
      } catch (err) {
        sendRunId()
        const msg = err instanceof Error ? err.message : String(err)
        if (!abort.signal.aborted) {
          send({ type: 'error', ...classifyError(msg) })
        }
      } finally {
        req.signal.removeEventListener('abort', onReqAbort)
        try { controller.close() } catch {}
      }
    },
    cancel() {
      abort.abort()
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache',
      'X-Accel-Buffering': 'no',
    },
  })
})
