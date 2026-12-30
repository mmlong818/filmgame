import type { StoryNode, StoryBeat, NodeContinuity, EmotionFunction, DialogueLine } from '@/lib/types/project'
import type { WritersRoomTier } from '@/lib/continuity/assembler'

/** 单节点 AI 草稿：编剧室或专项动作的暂存区，需用户确认后才写入 store。 */
export type NodeDraft = {
  tier?: WritersRoomTier
  sceneHeader?: StoryNode['sceneHeader']
  emotionFunction?: EmotionFunction
  sceneDesc?: string
  beats?: StoryBeat[]
  dialogue?: DialogueLine[]
  continuity?: NodeContinuity
  castIds?: string[]
}

export type SceneAnalysisResult = { working: string; issues: Array<{ line: string; problem: string; fix: string }>; killer_line: string }
export type SceneTensionResult = { tension_diagnosis: string; missing_element: string; rewrite_suggestion: string; upgraded_line: string; mcguffin: string; dramatic_irony: string }
export type ChoiceSuggestion = { text: string; consequence: string; longterm: string; dramatic_cost?: string; thematic_resonance?: string }
export type ChoiceConsequenceResult = { immediate: string; chapter_impact: string; regret_factor: string; [key: string]: string }

