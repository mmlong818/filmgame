// 视听节拍流（StoryBeat[]）与传统扁平字段（sceneDesc + dialogue[]）的双向无损桥接：
// - 编剧室与新版编辑器产出混合动作/镜头/条件回响台词的 beats；
// - 既有校验（THIN_DIALOGUE）、流程图行数统计、Ink 导出与旧控件读 dialogue[] 仍完全一致。
import type { StoryNode, StoryBeat, DialogueLine, ActionBeat, DialogueBeat } from '../types/project.ts'

/** 从现有节点提取节拍流：已有 beats 则直接返回；否则由 sceneDesc + dialogue 派生 */
export function deriveBeatsFromNode(node: Pick<StoryNode, 'id' | 'sceneDesc' | 'dialogue' | 'beats'>): StoryBeat[] {
  if (Array.isArray(node.beats) && node.beats.length > 0) return node.beats
  const out: StoryBeat[] = []
  const desc = (node.sceneDesc ?? '').trim()
  if (desc) {
    out.push({ id: `${node.id}_act0`, kind: 'action', text: desc })
  }
  for (const line of node.dialogue ?? []) {
    const beat: DialogueBeat = {
      id: line.id,
      kind: 'dialogue',
      speaker: line.speaker,
      emotion: line.emotion ?? '',
      text: line.text,
      ...(line.speakerId ? { speakerId: line.speakerId } : {}),
    }
    out.push(beat)
  }
  return out
}

/** 将节拍流中的对白拍投影回 DialogueLine[]，供既有统计、校验与向下兼容消费 */
export function projectDialogueFromBeats(beats: StoryBeat[]): DialogueLine[] {
  return beats
    .filter((b): b is DialogueBeat => b.kind === 'dialogue')
    .map(b => ({
      id: b.id,
      speaker: b.speaker,
      emotion: b.emotion ?? '',
      text: b.text,
      ...(b.speakerId ? { speakerId: b.speakerId } : {}),
    }))
}

/** 从节拍流提取汇总场景描述（当调用方只更新了 beats 且原 sceneDesc 为空时补齐） */
export function summarizeActionDescFromBeats(beats: StoryBeat[]): string {
  return beats
    .filter((b): b is ActionBeat => b.kind === 'action' && !(b.conditions ?? '').trim())
    .slice(0, 2)
    .map(b => b.text.trim())
    .filter(Boolean)
    .join(' ')
}

/**
 * 节点局部更新时的 beats ↔ dialogue 同步：
 * 1. 若 patch 显式写入了 beats（如编剧室统稿或节拍编辑器），自动同步 dialogue（及空 sceneDesc 兜底）；
 * 2. 若 patch 只改了 dialogue（旧对白行编辑），保留既有的 action 节拍并同步替换对白节拍。
 */
export function reconcileBeatsAndDialogue(prev: StoryNode, patch: Partial<StoryNode>): Partial<StoryNode> {
  if ('beats' in patch && Array.isArray(patch.beats)) {
    const nextPatch: Partial<StoryNode> = { ...patch }
    if (!('dialogue' in patch)) {
      nextPatch.dialogue = projectDialogueFromBeats(patch.beats)
    }
    if (!('sceneDesc' in patch) && !(prev.sceneDesc ?? '').trim()) {
      const actionDesc = summarizeActionDescFromBeats(patch.beats)
      if (actionDesc) nextPatch.sceneDesc = actionDesc
    }
    return nextPatch
  }

  if ('dialogue' in patch && Array.isArray(patch.dialogue) && Array.isArray(prev.beats) && prev.beats.length > 0) {
    // 保留开头的无条件动作节拍，紧接更新后的对白节拍，避免旧表单改一句台词后 beats 与 dialogue 分叉
    const leadingActions = prev.beats.filter(b => b.kind === 'action')
    const dialogueBeats: DialogueBeat[] = patch.dialogue.map(l => {
      const existing = prev.beats?.find((b): b is DialogueBeat => b.kind === 'dialogue' && b.id === l.id)
      return {
        ...(existing ?? {}),
        id: l.id,
        kind: 'dialogue',
        speaker: l.speaker,
        emotion: l.emotion ?? '',
        text: l.text,
        ...(l.speakerId ? { speakerId: l.speakerId } : {}),
      }
    })
    return { ...patch, beats: [...leadingActions, ...dialogueBeats] }
  }

  return patch
}
