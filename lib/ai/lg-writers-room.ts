// 美剧编剧室（Writers' Room）后台静默分层状态图（LangGraph StateGraph）：
// - Tier-1（关键场次 full_room）：showrunnerBreak → 四岗并行拆写（staffCharacter / staffEvent / staffDialogue / staffContinuity）→ showrunnerSynthesize
// - Tier-2（普通推进场 fast_track）：消费同一份连续性账本与角色知识库，单跳快速统稿 fastTrackSynthesize
// UI 仅消费节点级工序进度帧，不展示中间讨论过程，直接输出统稿后的 StoryBeat[] 视听剧本与动态场记。
import { StateGraph, Annotation, START, END } from '@langchain/langgraph'
import type { BaseCallbackHandler } from '@langchain/core/callbacks/base'
import type { z } from 'zod'
import { nanoid } from 'nanoid'
import { invokePromptWithSchema } from './lc-chains.ts'
import {
  RoomBeatSheetSchema,
  StaffCharacterDraftSchema,
  StaffEventDraftSchema,
  StaffDialogueDraftSchema,
  StaffContinuityDraftSchema,
  SynthesizedSceneSchema,
  type RoomBeatSheet,
  type StaffCharacterDraft,
  type StaffEventDraft,
  type StaffDialogueDraft,
  type StaffContinuityDraft,
  type SynthesizedScene,
} from './writers-room/schemas.ts'
import {
  buildShowrunnerBreakPrompt,
  buildStaffCharacterPrompt,
  buildStaffEventPrompt,
  buildStaffDialoguePrompt,
  buildStaffContinuityPrompt,
  buildShowrunnerSynthesizePrompt,
  buildFastTrackScenePrompt,
  type WritersRoomPromptParams,
} from './writers-room/prompts.ts'
import { assembleNodeContext, formatContinuityBriefing, type WritersRoomTier } from '../continuity/assembler.ts'
import { deriveBeatsFromNode, projectDialogueFromBeats } from '../refs/beats.ts'
import { bindNodeRefs, newBindReport } from '../refs/bind.ts'
import type { Project, StoryNode, StoryBeat, AiMode } from '../types/project.ts'

const ROOM_STEP_TIMEOUT_MS = 360000

export type WritersRoomModelRunner = <T>(opts: {
  actionKey: string
  prompt: string
  schema: z.ZodType<T>
  timeoutMs?: number
  mode?: AiMode
  signal?: AbortSignal
}) => Promise<T>

const defaultRunner: WritersRoomModelRunner = (opts) => invokePromptWithSchema(opts)

function isAbortMessage(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err)
  return msg.startsWith('aborted:') || (err instanceof Error && err.name === 'AbortError')
}

// ─── LangGraph State ──────────────────────────────────────────────

const WritersRoomState = Annotation.Root({
  tier: Annotation<WritersRoomTier>(),
  promptParams: Annotation<WritersRoomPromptParams>(),
  mode: Annotation<AiMode | undefined>({ reducer: (_l, r) => r, default: () => undefined }),
  beatSheet: Annotation<RoomBeatSheet | null>({ reducer: (_l, r) => r, default: () => null }),
  characterDraft: Annotation<StaffCharacterDraft | null>({ reducer: (_l, r) => r, default: () => null }),
  eventDraft: Annotation<StaffEventDraft | null>({ reducer: (_l, r) => r, default: () => null }),
  dialogueDraft: Annotation<StaffDialogueDraft | null>({ reducer: (_l, r) => r, default: () => null }),
  continuityDraft: Annotation<StaffContinuityDraft | null>({ reducer: (_l, r) => r, default: () => null }),
  synthesized: Annotation<SynthesizedScene | null>({ reducer: (_l, r) => r, default: () => null }),
  warnings: Annotation<string[]>({
    reducer: (left, right) => [...left, ...right],
    default: () => [],
  }),
})

export type WritersRoomStateType = typeof WritersRoomState.State

/** 创建编剧室状态图；支持注入自定义 runner 以便在离线单测中验证四岗并行扇出与汇合拓扑 */
export function createWritersRoomGraph(runner: WritersRoomModelRunner = defaultRunner) {
  function routeByTier(state: WritersRoomStateType): 'showrunnerBreak' | 'fastTrackSynthesize' {
    return state.tier === 'full_room' ? 'showrunnerBreak' : 'fastTrackSynthesize'
  }

  async function showrunnerBreak(
    state: WritersRoomStateType,
    cfg?: { signal?: AbortSignal },
  ): Promise<Partial<WritersRoomStateType>> {
    const prompt = buildShowrunnerBreakPrompt(state.promptParams)
    const beatSheet = await runner({
      actionKey: 'writers_room:break',
      prompt,
      schema: RoomBeatSheetSchema,
      timeoutMs: ROOM_STEP_TIMEOUT_MS,
      mode: state.mode,
      signal: cfg?.signal,
    })
    return { beatSheet }
  }

  async function staffCharacter(
    state: WritersRoomStateType,
    cfg?: { signal?: AbortSignal },
  ): Promise<Partial<WritersRoomStateType>> {
    if (!state.beatSheet) return {}
    try {
      const characterDraft = await runner({
        actionKey: 'writers_room:staff',
        prompt: buildStaffCharacterPrompt(state.promptParams, state.beatSheet),
        schema: StaffCharacterDraftSchema,
        timeoutMs: ROOM_STEP_TIMEOUT_MS,
        mode: state.mode,
        signal: cfg?.signal,
      })
      return { characterDraft }
    } catch (err) {
      if (isAbortMessage(err) || cfg?.signal?.aborted) throw err
      return { characterDraft: null, warnings: ['角色副编剧草案降级，由主编剧统稿补齐'] }
    }
  }

  async function staffEvent(
    state: WritersRoomStateType,
    cfg?: { signal?: AbortSignal },
  ): Promise<Partial<WritersRoomStateType>> {
    if (!state.beatSheet) return {}
    try {
      const eventDraft = await runner({
        actionKey: 'writers_room:staff',
        prompt: buildStaffEventPrompt(state.promptParams, state.beatSheet),
        schema: StaffEventDraftSchema,
        timeoutMs: ROOM_STEP_TIMEOUT_MS,
        mode: state.mode,
        signal: cfg?.signal,
      })
      return { eventDraft }
    } catch (err) {
      if (isAbortMessage(err) || cfg?.signal?.aborted) throw err
      return { eventDraft: null, warnings: ['场面副编剧草案降级，由主编剧统稿补齐'] }
    }
  }

  async function staffDialogue(
    state: WritersRoomStateType,
    cfg?: { signal?: AbortSignal },
  ): Promise<Partial<WritersRoomStateType>> {
    if (!state.beatSheet) return {}
    try {
      const dialogueDraft = await runner({
        actionKey: 'writers_room:staff',
        prompt: buildStaffDialoguePrompt(state.promptParams, state.beatSheet),
        schema: StaffDialogueDraftSchema,
        timeoutMs: ROOM_STEP_TIMEOUT_MS,
        mode: state.mode,
        signal: cfg?.signal,
      })
      return { dialogueDraft }
    } catch (err) {
      if (isAbortMessage(err) || cfg?.signal?.aborted) throw err
      return { dialogueDraft: null, warnings: ['对白副编剧草案降级，由主编剧统稿补齐'] }
    }
  }

  async function staffContinuity(
    state: WritersRoomStateType,
    cfg?: { signal?: AbortSignal },
  ): Promise<Partial<WritersRoomStateType>> {
    if (!state.beatSheet) return {}
    try {
      const continuityDraft = await runner({
        actionKey: 'writers_room:staff',
        prompt: buildStaffContinuityPrompt(state.promptParams, state.beatSheet),
        schema: StaffContinuityDraftSchema,
        timeoutMs: ROOM_STEP_TIMEOUT_MS,
        mode: state.mode,
        signal: cfg?.signal,
      })
      return { continuityDraft }
    } catch (err) {
      if (isAbortMessage(err) || cfg?.signal?.aborted) throw err
      return { continuityDraft: null, warnings: ['衔接副编剧草案降级，由主编剧统稿补齐'] }
    }
  }

  async function showrunnerSynthesize(
    state: WritersRoomStateType,
    cfg?: { signal?: AbortSignal },
  ): Promise<Partial<WritersRoomStateType>> {
    const sheet = state.beatSheet ?? {
      centralConflict: '场内核心冲突升级',
      powerShiftMoment: '中段反客为主',
      characterDirective: '坚守潜台词与心理防线',
      eventDirective: '强化镜头空间感',
      dialogueDirective: '长短句交锋',
      continuityDirective: '咬合前后场',
    }
    const synthesized = await runner({
      actionKey: 'writers_room:synthesize',
      prompt: buildShowrunnerSynthesizePrompt(state.promptParams, sheet, {
        character: state.characterDraft,
        event: state.eventDraft,
        dialogue: state.dialogueDraft,
        continuity: state.continuityDraft,
      }),
      schema: SynthesizedSceneSchema,
      timeoutMs: ROOM_STEP_TIMEOUT_MS,
      mode: state.mode,
      signal: cfg?.signal,
    })
    return { synthesized }
  }

  async function fastTrackSynthesize(
    state: WritersRoomStateType,
    cfg?: { signal?: AbortSignal },
  ): Promise<Partial<WritersRoomStateType>> {
    const synthesized = await runner({
      actionKey: 'writers_room:fast_track',
      prompt: buildFastTrackScenePrompt(state.promptParams),
      schema: SynthesizedSceneSchema,
      timeoutMs: ROOM_STEP_TIMEOUT_MS,
      mode: state.mode,
      signal: cfg?.signal,
    })
    return { synthesized }
  }

  return new StateGraph(WritersRoomState)
    .addNode('showrunnerBreak', showrunnerBreak)
    .addNode('staffCharacter', staffCharacter)
    .addNode('staffEvent', staffEvent)
    .addNode('staffDialogue', staffDialogue)
    .addNode('staffContinuity', staffContinuity)
    .addNode('showrunnerSynthesize', showrunnerSynthesize)
    .addNode('fastTrackSynthesize', fastTrackSynthesize)
    .addConditionalEdges(START, routeByTier, ['showrunnerBreak', 'fastTrackSynthesize'])
    .addEdge('showrunnerBreak', 'staffCharacter')
    .addEdge('showrunnerBreak', 'staffEvent')
    .addEdge('showrunnerBreak', 'staffDialogue')
    .addEdge('showrunnerBreak', 'staffContinuity')
    .addEdge(['staffCharacter', 'staffEvent', 'staffDialogue', 'staffContinuity'], 'showrunnerSynthesize')
    .addEdge('showrunnerSynthesize', END)
    .addEdge('fastTrackSynthesize', END)
    .compile()
}

export const writersRoomGraph = createWritersRoomGraph()

// ─── 输入装配与统稿结果归一化 ──────────────────────────────────────

export interface WritersRoomScenePatch {
  sceneHeader?: StoryNode['sceneHeader']
  sceneDesc: string
  emotionFunction: StoryNode['emotionFunction']
  beats: StoryBeat[]
  dialogue: StoryNode['dialogue']
  continuity: NonNullable<StoryNode['continuity']>
  castIds: string[]
}

export function prepareWritersRoomState(
  project: Project,
  nodeId: string,
  opts?: { forceTier?: WritersRoomTier; instruction?: string; mode?: AiMode },
): { initialState: WritersRoomStateType; castIds: string[]; targetNode: StoryNode } {
  const ctx = assembleNodeContext(project, nodeId, { forceTier: opts?.forceTier })
  const briefing = formatContinuityBriefing(ctx)
  const existingBeats = deriveBeatsFromNode(ctx.node)
  const existingBeatsText = opts?.instruction && existingBeats.length > 0
    ? existingBeats.map((b, i) =>
        b.kind === 'action'
          ? `${i + 1}. [动作${b.shot ? `/${b.shot}` : ''}] ${b.text}`
          : `${i + 1}. ${b.speaker}（${b.emotion}）：「${b.text}」`,
      ).join('\n')
    : undefined

  const promptParams: WritersRoomPromptParams = {
    worldAnchor: project.worldAnchor,
    variables: project.variables ?? [],
    briefing,
    isEndingNode: ctx.node.type === 'ending',
    isMergePoint: ctx.isMergePoint,
    instruction: opts?.instruction,
    existingBeatsText,
  }

  return {
    targetNode: ctx.node,
    castIds: ctx.cast.map(c => c.id),
    initialState: {
      tier: ctx.tier,
      promptParams,
      mode: opts?.mode ?? project.aiMode,
      beatSheet: null,
      characterDraft: null,
      eventDraft: null,
      dialogueDraft: null,
      continuityDraft: null,
      synthesized: null,
      warnings: [],
    },
  }
}

/** 把主编剧统稿的原始 JSON 归一化为已完成变量/角色 ID 引用绑定的节点补丁 */
export function normalizeSynthesizedPatch(
  project: Project,
  targetNode: StoryNode,
  synthesized: SynthesizedScene,
  castIds: string[],
): WritersRoomScenePatch {
  const rawBeats: StoryBeat[] = synthesized.beats
    .filter(b => (b.text ?? '').trim().length > 0)
    .map(b => {
      const id = nanoid(6)
      const condStr = (b.conditions ?? '').trim()
      if (b.kind === 'action') {
        return {
          id,
          kind: 'action' as const,
          text: b.text.trim(),
          ...(b.shot ? { shot: b.shot } : {}),
          ...(b.sfx ? { sfx: b.sfx.trim() } : {}),
          ...(condStr ? { conditions: condStr } : {}),
        }
      }
      return {
        id,
        kind: 'dialogue' as const,
        speaker: (b.speaker ?? '').trim() || '旁白',
        emotion: (b.emotion ?? '').trim() || '克制',
        ...(b.delivery && b.delivery !== 'NORMAL' ? { delivery: b.delivery } : {}),
        text: b.text.trim(),
        ...(condStr ? { conditions: condStr } : {}),
      }
    })

  const dialogue = projectDialogueFromBeats(rawBeats)
  const tempNode: StoryNode = {
    ...targetNode,
    ...(synthesized.sceneHeader ? { sceneHeader: synthesized.sceneHeader } : {}),
    sceneDesc: synthesized.sceneDesc.trim(),
    emotionFunction: synthesized.emotionFunction,
    beats: rawBeats,
    dialogue,
    continuity: synthesized.continuity,
    castIds,
  }
  const bound = bindNodeRefs(tempNode, project.variables ?? [], project.characters ?? [], newBindReport())

  return {
    ...(bound.sceneHeader ? { sceneHeader: bound.sceneHeader } : {}),
    sceneDesc: bound.sceneDesc,
    emotionFunction: bound.emotionFunction,
    beats: bound.beats ?? rawBeats,
    dialogue: bound.dialogue,
    continuity: synthesized.continuity,
    castIds,
  }
}

export async function runWritersRoom(
  project: Project,
  nodeId: string,
  opts?: {
    forceTier?: WritersRoomTier
    instruction?: string
    mode?: AiMode
    signal?: AbortSignal
    callbacks?: BaseCallbackHandler[]
    runner?: WritersRoomModelRunner
  },
): Promise<{ tier: WritersRoomTier; patch: WritersRoomScenePatch; warnings: string[] }> {
  const { initialState, castIds, targetNode } = prepareWritersRoomState(project, nodeId, opts)
  const graph = opts?.runner ? createWritersRoomGraph(opts.runner) : writersRoomGraph
  const finalState = await graph.invoke(initialState, {
    ...(opts?.signal ? { signal: opts.signal } : {}),
    ...(opts?.callbacks ? { callbacks: opts.callbacks } : {}),
  })
  if (!finalState.synthesized) {
    throw new Error('parse_failed: 编剧室未能产出有效的统稿剧本')
  }
  return {
    tier: initialState.tier,
    patch: normalizeSynthesizedPatch(project, targetNode, finalState.synthesized, castIds),
    warnings: finalState.warnings ?? [],
  }
}
