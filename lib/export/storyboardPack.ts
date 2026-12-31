// AI 漫剧分镜与 TTS 配音工程包导出器（Phase 4 纯函数模块）：
// 逐场逐节拍输出：角色视觉与声纹母版（voiceProfiles）、镜头景别（shotScale）、画面生成提示词（visualPrompt）、
// 音效标注（sfx）、TTS 配音情绪与台词（tts）、路线条件回响标记（routeCondition）以及场尾互动抉择悬停点（interactiveHold）。
// 支持导出结构化 JSON 工程包（供漫剧/动态漫自动化流水线消费）与 UTF-8 BOM 配音台词表 CSV（供配音演员或批量 TTS 合成）。
import type { Character, Project, StoryBeat, StoryNode } from '../types/project.ts'
import { orderedProjectNodes } from '../continuity/topology.ts'
import { resolveCharacter } from '../refs/resolve.ts'
import { speakerLabel } from '../refs/access.ts'

export interface VoiceVisualProfile {
  characterId: string
  name: string
  role: Character['role']
  visualPromptSeed: string
  voiceStyle: string
  catchphrases: string[]
  forbiddenWords: string[]
}

export interface TtsCue {
  lineId: string
  characterId: string | null
  speaker: string
  emotion: string
  voiceStyle: string
  text: string
  estimatedSeconds: number
}

export interface StoryboardShot {
  shotId: string
  sceneNo: string
  nodeId: string
  kind: 'action' | 'dialogue'
  shotScale: string
  visualPrompt: string
  sfx: string
  routeCondition: string
  tts: TtsCue | null
}

export interface InteractiveHoldSpec {
  choiceTimerSeconds: number | null
  timeoutLabel: string
  options: Array<{
    choiceId: string
    text: string
    targetNodeId: string
    condition: string
    lockedHint: string
    once: boolean
  }>
}

export interface StoryboardScenePack {
  sceneNo: string
  nodeId: string
  title: string
  nodeType: StoryNode['type']
  interior: string
  location: string
  timeOfDay: string
  shots: StoryboardShot[]
  interactiveHold: InteractiveHoldSpec | null
}

export interface StoryboardTtsPack {
  schema: 'filmgame.storyboard-tts-pack.v1'
  projectId: string
  projectTitle: string
  exportedAt: string
  genre: string
  totalScenes: number
  totalShots: number
  totalTtsLines: number
  voiceProfiles: VoiceVisualProfile[]
  scenes: StoryboardScenePack[]
}

function csvCell(val: string | number): string {
  const s = String(val ?? '')
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

function estimateSpeechSeconds(text: string): number {
  const len = (text ?? '').replace(/\s+/g, '').length
  // 中文影视台词平均约 4.2 字/秒，保底 1.5 秒
  return Math.max(1.5, Math.round((len / 4.2) * 10) / 10)
}

function resolveBeatCharacter(
  speakerId: string | undefined,
  rawSpeaker: string | undefined,
  characters: Character[],
): Character | null {
  if (speakerId) {
    const byId = characters.find(c => c.id === speakerId)
    if (byId) return byId
  }
  if (rawSpeaker) {
    const res = resolveCharacter(characters, rawSpeaker)
    if (res.kind === 'bound') return res.item
  }
  return null
}

function formatVoiceStyle(c: Character | null | undefined): string {
  if (!c?.voiceProfile) return ''
  return [c.voiceProfile.speaking_rhythm, c.voiceProfile.vocabulary]
    .map(s => (s ?? '').trim())
    .filter(Boolean)
    .join('；')
}

function buildVisualPrompt(opts: {
  interior: string
  location: string
  timeOfDay: string
  genre: string
  shotScale: string
  beatText: string
  character: Character | null
  emotion?: string
}): string {
  const env = [
    opts.genre || '电影感叙事',
    `${opts.interior} ${opts.location}`.trim(),
    opts.timeOfDay,
    opts.shotScale,
  ]
    .filter(Boolean)
    .join('，')

  if (opts.character) {
    const charDesc = opts.character.bio ? `（人物特征：${opts.character.bio}）` : ''
    const emoDesc = opts.emotion ? `神态情绪：${opts.emotion}，` : ''
    return `${env}；人物主体：${opts.character.name}${charDesc}，${emoDesc}正在开口表达：「${opts.beatText.slice(0, 36)}」`
  }
  return `${env}；画面动作：${opts.beatText}`
}

function normalizeNodeBeats(node: StoryNode): StoryBeat[] {
  if (Array.isArray(node.beats) && node.beats.length > 0) return node.beats
  const fallback: StoryBeat[] = []
  if ((node.sceneDesc ?? '').trim()) {
    fallback.push({
      id: `${node.id}_act0`,
      kind: 'action',
      text: node.sceneDesc.trim(),
    })
  }
  for (const d of node.dialogue ?? []) {
    fallback.push({
      id: d.id,
      kind: 'dialogue',
      speaker: d.speaker,
      speakerId: d.speakerId,
      emotion: d.emotion,
      text: d.text,
    })
  }
  return fallback
}

export function buildStoryboardTtsPack(project: Project): StoryboardTtsPack {
  const ordered = orderedProjectNodes(project)
  const characters = project.characters ?? []
  const genre = project.worldAnchor?.genre ?? ''

  const voiceProfiles: VoiceVisualProfile[] = characters.map(c => ({
    characterId: c.id,
    name: c.name,
    role: c.role,
    visualPromptSeed: c.bio || c.motivation || `${c.name}（${c.role}）`,
    voiceStyle: formatVoiceStyle(c),
    catchphrases: c.voiceProfile?.sample_lines ?? [],
    forbiddenWords: c.voiceProfile?.forbidden_words ?? [],
  }))

  let totalShots = 0
  let totalTtsLines = 0

  const scenes: StoryboardScenePack[] = ordered.map((node, sIdx) => {
    const sceneNo = `S${String(sIdx + 1).padStart(2, '0')}`
    const interior = node.sceneHeader?.interior ?? 'INT'
    const location = (node.sceneHeader?.location ?? '').trim() || node.title || '主场景'
    const timeOfDay = node.sceneHeader?.timeOfDay ?? 'DAY'
    const beats = normalizeNodeBeats(node)

    let sceneTtsSeq = 0
    const shots: StoryboardShot[] = beats.map((beat, bIdx) => {
      totalShots++
      const shotId = `${sceneNo}_B${String(bIdx + 1).padStart(2, '0')}`
      const routeCondition = (beat.conditions ?? '').trim()

      if (beat.kind === 'action') {
        const shotScale = (beat.shot ?? '').trim() || (bIdx === 0 ? '全景建立镜头' : '中景动作')
        return {
          shotId,
          sceneNo,
          nodeId: node.id,
          kind: 'action',
          shotScale,
          visualPrompt: buildVisualPrompt({
            interior,
            location,
            timeOfDay,
            genre,
            shotScale,
            beatText: beat.text,
            character: null,
          }),
          sfx: (beat.sfx ?? '').trim(),
          routeCondition,
          tts: null,
        }
      }

      totalTtsLines++
      sceneTtsSeq++
      const char = resolveBeatCharacter(beat.speakerId, beat.speaker, characters)
      const speaker =
        speakerLabel(
          { id: beat.id, speaker: beat.speaker, speakerId: beat.speakerId, text: beat.text, emotion: beat.emotion ?? '' },
          characters,
        ) || '旁白'
      const emotion = (beat.emotion ?? '').trim() || '自然'
      const shotScale = beat.delivery === 'VO' || beat.delivery === 'OS' ? `画外音 (${beat.delivery})` : '近景对白'

      return {
        shotId,
        sceneNo,
        nodeId: node.id,
        kind: 'dialogue',
        shotScale,
        visualPrompt: buildVisualPrompt({
          interior,
          location,
          timeOfDay,
          genre,
          shotScale,
          beatText: beat.text,
          character: char,
          emotion,
        }),
        sfx: '',
        routeCondition,
        tts: {
          lineId: `TTS_${sceneNo}_${String(sceneTtsSeq).padStart(2, '0')}`,
          characterId: char?.id ?? null,
          speaker,
          emotion,
          voiceStyle: formatVoiceStyle(char),
          text: beat.text,
          estimatedSeconds: estimateSpeechSeconds(beat.text),
        },
      }
    })

    const hasInteractiveHold = node.type !== 'ending' && (node.choices?.length ?? 0) > 0
    const interactiveHold: InteractiveHoldSpec | null = hasInteractiveHold
      ? {
          choiceTimerSeconds: node.choiceTimer?.seconds ?? null,
          timeoutLabel: node.choiceTimer?.timeoutLabel ?? '',
          options: (node.choices ?? []).map(c => ({
            choiceId: c.id,
            text: c.text,
            targetNodeId: c.targetNodeId,
            condition: c.conditions ?? '',
            lockedHint: c.lockedHint ?? '',
            once: !!c.once,
          })),
        }
      : null

    return {
      sceneNo,
      nodeId: node.id,
      title: node.title,
      nodeType: node.type,
      interior,
      location,
      timeOfDay,
      shots,
      interactiveHold,
    }
  })

  return {
    schema: 'filmgame.storyboard-tts-pack.v1',
    projectId: project.id,
    projectTitle: project.title,
    exportedAt: new Date().toISOString(),
    genre,
    totalScenes: scenes.length,
    totalShots,
    totalTtsLines,
    voiceProfiles,
    scenes,
  }
}

export function buildStoryboardJson(project: Project): string {
  return JSON.stringify(buildStoryboardTtsPack(project), null, 2)
}

export function buildTtsLinesCsv(project: Project): string {
  const pack = buildStoryboardTtsPack(project)
  const header = [
    '配音行号',
    '场号',
    '场名',
    '镜头号',
    '景别',
    '角色名',
    '角色ID',
    'TTS情绪标签',
    '声纹与语气特征',
    '台词正文',
    '路线触发条件',
    '预估时长(秒)',
  ]
  const rows = [header.map(csvCell).join(',')]

  for (const scene of pack.scenes) {
    for (const shot of scene.shots) {
      if (!shot.tts) continue
      rows.push(
        [
          shot.tts.lineId,
          scene.sceneNo,
          scene.title,
          shot.shotId,
          shot.shotScale,
          shot.tts.speaker,
          shot.tts.characterId ?? '',
          shot.tts.emotion,
          shot.tts.voiceStyle,
          shot.tts.text,
          shot.routeCondition,
          shot.tts.estimatedSeconds,
        ]
          .map(csvCell)
          .join(','),
      )
    }
  }

  return '\uFEFF' + rows.join('\r\n')
}
