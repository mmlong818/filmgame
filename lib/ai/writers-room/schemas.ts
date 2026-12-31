// 美剧编剧室（Writers' Room）后台静默多智能体流水线的各岗位结构化输出契约：
// 主编剧破题（RoomBeatSheet）→ 四岗副编剧拆写（角色/事件/对白/衔接）→ 主编剧统稿合成（SynthesizedScene）。
import { z } from 'zod'

const ShotEnum = z.enum(['CU', 'MCU', 'MS', 'WS', 'POV', 'INSERT'])
const DeliveryEnum = z.enum(['NORMAL', 'VO', 'OS', 'WHISPER'])
const InteriorEnum = z.enum(['INT', 'EXT', 'INT/EXT'])
const TimeOfDayEnum = z.enum(['DAY', 'NIGHT', 'DAWN', 'DUSK', 'CONTINUOUS'])

/** Step 1 · 主编剧破题单（敲定核心冲突、权力逆转时刻与四岗指令） */
export const RoomBeatSheetSchema = z.object({
  centralConflict: z.string(),
  powerShiftMoment: z.string(),
  macguffinOrProp: z.string().optional(),
  characterDirective: z.string(),
  eventDirective: z.string(),
  dialogueDirective: z.string(),
  continuityDirective: z.string(),
})
export type RoomBeatSheet = z.infer<typeof RoomBeatSheetSchema>

/** Step 2a · 角色心理副编剧产出 */
export const StaffCharacterDraftSchema = z.object({
  emotionIn: z.string(),
  emotionOut: z.string(),
  playerEmotion: z.string(),
  tension: z.number().min(0).max(10),
  internal_lie: z.string(),
  fear: z.string(),
  characterTactics: z.array(z.object({
    name: z.string(),
    subtextGoal: z.string(),
    defensePosture: z.string(),
  })),
  epistemicGuardCheck: z.array(z.string()).default([]),
})
export type StaffCharacterDraft = z.infer<typeof StaffCharacterDraftSchema>

/** Step 2b · 事件与视听调度副编剧产出 */
export const StaffEventDraftSchema = z.object({
  sceneHeader: z.object({
    interior: InteriorEnum.catch('INT'),
    location: z.string(),
    timeOfDay: TimeOfDayEnum.catch('NIGHT'),
  }),
  sceneDesc: z.string(),
  actionBeats: z.array(z.object({
    timing: z.enum(['opening', 'midpoint', 'climax', 'closing']).catch('midpoint'),
    shot: ShotEnum.optional(),
    sfx: z.string().optional(),
    text: z.string(),
  })),
})
export type StaffEventDraft = z.infer<typeof StaffEventDraftSchema>

/** Step 2c · 对白主笔副编剧产出 */
export const StaffDialogueDraftSchema = z.object({
  lines: z.array(z.object({
    speaker: z.string(),
    emotion: z.string(),
    delivery: DeliveryEnum.optional(),
    text: z.string(),
  })),
  killerLine: z.string().optional(),
})
export type StaffDialogueDraft = z.infer<typeof StaffDialogueDraftSchema>

/** Step 2d · 衔接与场记副编剧产出（专攻前后场咬合 + merge 多路线条件变体回响） */
export const StaffContinuityDraftSchema = z.object({
  openingBridgeBeat: z.object({
    kind: z.enum(['action', 'dialogue']),
    text: z.string(),
    speaker: z.string().optional(),
    emotion: z.string().optional(),
    shot: ShotEnum.optional(),
  }),
  conditionalEchoBeats: z.array(z.object({
    conditions: z.string(),
    kind: z.enum(['action', 'dialogue']),
    text: z.string(),
    speaker: z.string().optional(),
    emotion: z.string().optional(),
    shot: ShotEnum.optional(),
  })).default([]),
  closingCliffhangerBeat: z.object({
    kind: z.enum(['action', 'dialogue']),
    text: z.string(),
    speaker: z.string().optional(),
    emotion: z.string().optional(),
  }),
  continuity: z.object({
    entrySituation: z.string(),
    exitHook: z.string(),
    revealedFacts: z.array(z.string()).default([]),
    characterShifts: z.record(z.string(), z.string()).optional(),
  }),
})
export type StaffContinuityDraft = z.infer<typeof StaffContinuityDraftSchema>

/** Step 3 · 主编剧统稿合成（也是 Tier-2 快速通道的统一最终产出格式） */
export const RawBeatItemSchema = z.object({
  kind: z.enum(['action', 'dialogue']),
  text: z.string(),
  speaker: z.string().optional(),
  emotion: z.string().optional(),
  delivery: DeliveryEnum.optional(),
  shot: ShotEnum.optional(),
  sfx: z.string().optional(),
  conditions: z.string().optional(),
})

export const SynthesizedSceneSchema = z.object({
  sceneHeader: z.object({
    interior: InteriorEnum.catch('INT'),
    location: z.string(),
    timeOfDay: TimeOfDayEnum.catch('NIGHT'),
  }).optional(),
  sceneDesc: z.string(),
  emotionFunction: z.object({
    emotionIn: z.string(),
    emotionOut: z.string(),
    playerEmotion: z.string(),
    tension: z.number().min(0).max(10),
    internal_lie: z.string().optional(),
    fear: z.string().optional(),
  }),
  beats: z.array(RawBeatItemSchema).min(3),
  continuity: z.object({
    entrySituation: z.string(),
    exitHook: z.string(),
    revealedFacts: z.array(z.string()).default([]),
    characterShifts: z.record(z.string(), z.string()).optional(),
  }),
})
export type SynthesizedScene = z.infer<typeof SynthesizedSceneSchema>
