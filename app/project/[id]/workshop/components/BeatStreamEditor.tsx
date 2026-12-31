'use client'
import { useEffect, useRef, useState } from 'react'
import { nanoid } from 'nanoid'
import { ConfirmButton } from '@/app/components/ui/confirm'
import { pushUndo } from '@/lib/store/history'
import { useBufferedField } from '@/lib/hooks/useBufferedField'
import type {
  Project,
  StoryNode,
  StoryBeat,
  Character,
  ShotType,
  DialogueDelivery,
} from '@/lib/types/project'
import { deriveBeatsFromNode } from '@/lib/refs/beats'
import { speakerLabel, speakerBound } from '@/lib/refs/access'
import { buildIncomingMap } from '@/lib/continuity/topology'
import { resolveSceneCast } from '@/lib/continuity/assembler'
import { Section, BufferedInput, speakerColor } from './widgets'

const SHOT_OPTIONS: { value: '' | ShotType; label: string }[] = [
  { value: '', label: '景别' },
  { value: 'WS', label: 'WS 远景' },
  { value: 'MS', label: 'MS 中景' },
  { value: 'MCU', label: 'MCU 中近' },
  { value: 'CU', label: 'CU 特写' },
  { value: 'POV', label: 'POV 主观' },
  { value: 'INSERT', label: 'INS 插入' },
]

const DELIVERY_OPTIONS: { value: DialogueDelivery; label: string }[] = [
  { value: 'NORMAL', label: '同期' },
  { value: 'OS', label: 'O.S. 画外' },
  { value: 'VO', label: 'V.O. 独白' },
  { value: 'WHISPER', label: '低语' },
]

interface Props {
  project: Project
  selected: StoryNode
  onUpdateNode: (nodeId: string, patch: Partial<StoryNode>) => void
  onSetStyleAnchor: (nodeId: string | null) => void
  onForkAtBeat: (splitRawBeatIndex: number) => void
  onToastUndo: (msg: string) => void
}

function isRedundantMigratedDescBeat(beat: StoryBeat, node: StoryNode): boolean {
  return (
    beat.kind === 'action' &&
    beat.id === `${node.id}_act0` &&
    !beat.shot &&
    !beat.sfx &&
    !(beat.conditions ?? '').trim() &&
    beat.text.trim() === (node.sceneDesc ?? '').trim()
  )
}

interface BeatTextInputProps {
  beatId: string
  value: string
  placeholder: string
  className: string
  characters: Character[]
  onCommit: (v: string) => void
  onEnterNext: (currentText: string) => void
  onToggleKind: (currentText: string) => void
  onBackspaceEmpty: () => void
  onMentionPick: (char: Character, remainingText: string) => void
}

/** 支持剧本心流快捷键的节拍正文输入框（Enter 连续落拍、空行 Tab 或 Ctrl+/ 切动作/对白、@ 快捷指派说话人） */
function FlowBeatTextInput({
  beatId,
  value,
  placeholder,
  className,
  characters,
  onCommit,
  onEnterNext,
  onToggleKind,
  onBackspaceEmpty,
  onMentionPick,
}: BeatTextInputProps) {
  const { value: local, onChange, onBlur } = useBufferedField(value, onCommit)
  const [focused, setFocused] = useState(false)

  // 检测行首 @角色筛选
  const mentionMatch = focused && local.startsWith('@') ? local.slice(1).split(/\s/)[0] : null
  const mentionCandidates =
    mentionMatch !== null
      ? characters.filter(c => !mentionMatch || c.name.toLowerCase().includes(mentionMatch.toLowerCase()))
      : []

  function tryAutoResolveLeadingMention(text: string): boolean {
    if (!text.startsWith('@')) return false
    const spaceIdx = text.search(/\s/)
    if (spaceIdx <= 1) return false
    const token = text.slice(1, spaceIdx).trim()
    const exact = characters.find(c => c.name === token)
    if (!exact) return false
    const rest = text.slice(spaceIdx + 1)
    onChange(rest)
    onMentionPick(exact, rest)
    return true
  }

  return (
    <div className="relative">
      {mentionCandidates.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 mb-1.5 px-2 py-1 bg-paper border border-inkblue/40 font-sans">
          <span className="text-[10px] text-pencil mr-1">@指派说话人：</span>
          {mentionCandidates.map(c => (
            <button
              key={c.id}
              type="button"
              onMouseDown={e => {
                e.preventDefault()
                const rest = local.slice(1 + (mentionMatch?.length ?? 0)).replace(/^\s+/, '')
                onChange(rest)
                onMentionPick(c, rest)
              }}
              className="cursor-pointer text-[11px] px-2 py-0.5 bg-inkblue/10 text-inkblue hover:bg-inkblue hover:text-paper transition-colors"
            >
              @{c.name}
            </button>
          ))}
        </div>
      )}
      <input
        data-beat-input={beatId}
        value={local}
        placeholder={placeholder}
        className={className}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false)
          onBlur()
        }}
        onChange={e => {
          const next = e.target.value
          if (!tryAutoResolveLeadingMention(next)) {
            onChange(next)
          }
        }}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Enter' && !e.shiftKey) {
            if (mentionCandidates.length === 1 && local.startsWith('@')) {
              e.preventDefault()
              const target = mentionCandidates[0]
              const rest = local.slice(1 + (mentionMatch?.length ?? 0)).replace(/^\s+/, '')
              onChange(rest)
              onMentionPick(target, rest)
              return
            }
            e.preventDefault()
            onEnterNext(local)
            return
          }
          if ((e.key === 'Tab' && !e.shiftKey && local.trim() === '') || ((e.metaKey || e.ctrlKey) && e.key === '/')) {
            e.preventDefault()
            onToggleKind(local)
            return
          }
          if (e.key === 'Backspace' && local === '') {
            e.preventDefault()
            onBackspaceEmpty()
          }
        }}
      />
    </div>
  )
}

export function BeatStreamEditor({
  project,
  selected,
  onUpdateNode,
  onSetStyleAnchor,
  onForkAtBeat,
  onToastUndo,
}: Props) {
  const incomingMap = buildIncomingMap(project)
  const resolvedCast = resolveSceneCast(project, selected, incomingMap.get(selected.id) ?? [])
  const activeCastIds = new Set(
    selected.castIds && selected.castIds.length > 0
      ? selected.castIds
      : resolvedCast.map(c => c.id),
  )
  const onStageCharacters = project.characters.filter(c => activeCastIds.has(c.id))
  const mentionPool = [
    ...onStageCharacters,
    ...project.characters.filter(c => !activeCastIds.has(c.id)),
  ]
  const isStyleAnchor = project.worldAnchor?.styleAnchorNodeId === selected.id
  const canFork = selected.type !== 'ending' && selected.type !== 'explore'

  const allBeats = deriveBeatsFromNode(selected)
  const visibleEntries = allBeats
    .map((beat, rawIndex) => ({ beat, rawIndex }))
    .filter(({ beat }) => !isRedundantMigratedDescBeat(beat, selected))

  const pendingFocusIdRef = useRef<string | null>(null)
  useEffect(() => {
    const targetId = pendingFocusIdRef.current
    if (!targetId) return
    pendingFocusIdRef.current = null
    const el = document.querySelector<HTMLInputElement>(`[data-beat-input="${targetId}"]`)
    if (el) {
      el.focus()
      const len = el.value.length
      el.setSelectionRange(len, len)
    }
  }, [allBeats])

  function commitBeats(nextBeats: StoryBeat[]) {
    onUpdateNode(selected.id, { beats: nextBeats })
  }

  function updateBeatAt(rawIndex: number, patch: Partial<StoryBeat>) {
    const next = allBeats.map((b, idx) => (idx === rawIndex ? ({ ...b, ...patch } as StoryBeat) : b))
    commitBeats(next)
  }

  function inferNextSpeaker(rawIndex: number, currentBeat: StoryBeat): string {
    const castList = onStageCharacters.length > 0 ? onStageCharacters : project.characters
    if (currentBeat.kind === 'dialogue' && currentBeat.speaker.trim()) {
      const curName = currentBeat.speaker.trim()
      for (let i = rawIndex - 1; i >= 0; i--) {
        const prev = allBeats[i]
        if (prev.kind === 'dialogue' && prev.speaker.trim() && prev.speaker.trim() !== curName) {
          return prev.speaker.trim()
        }
      }
      const partner = castList.find(c => c.name !== curName)
      if (partner) return partner.name
    }
    return castList[0]?.name ?? ''
  }

  function handleEnterNext(rawIndex: number, currentText: string) {
    const current = allBeats[rawIndex]
    const updatedCurrent = { ...current, text: currentText } as StoryBeat
    const newId = nanoid(6)
    const newBeat: StoryBeat = {
      id: newId,
      kind: 'dialogue',
      speaker: inferNextSpeaker(rawIndex, updatedCurrent),
      emotion: '',
      text: '',
    }
    const next = [...allBeats]
    next[rawIndex] = updatedCurrent
    next.splice(rawIndex + 1, 0, newBeat)
    pendingFocusIdRef.current = newId
    commitBeats(next)
  }

  function handleToggleKind(rawIndex: number, currentText: string) {
    const current = allBeats[rawIndex]
    const switched: StoryBeat =
      current.kind === 'dialogue'
        ? {
            id: current.id,
            kind: 'action',
            shot: 'MS',
            text: currentText,
            ...(current.conditions ? { conditions: current.conditions } : {}),
          }
        : {
            id: current.id,
            kind: 'dialogue',
            speaker: inferNextSpeaker(rawIndex, current),
            emotion: '',
            text: currentText,
            ...(current.conditions ? { conditions: current.conditions } : {}),
          }
    pendingFocusIdRef.current = current.id
    const next = allBeats.map((b, idx) => (idx === rawIndex ? switched : b))
    commitBeats(next)
  }

  function handleBackspaceEmpty(visibleIndex: number, rawIndex: number) {
    if (visibleEntries.length <= 1) return
    const prevBeat = visibleEntries[Math.max(0, visibleIndex - 1)]?.beat
    if (prevBeat) pendingFocusIdRef.current = prevBeat.id
    commitBeats(allBeats.filter((_, idx) => idx !== rawIndex))
  }

  function handleMentionPick(rawIndex: number, char: Character, remainingText: string) {
    const current = allBeats[rawIndex]
    const switched: StoryBeat = {
      id: current.id,
      kind: 'dialogue',
      speaker: char.name,
      speakerId: char.id,
      emotion: current.kind === 'dialogue' ? current.emotion : '',
      ...(current.kind === 'dialogue' && current.delivery ? { delivery: current.delivery } : {}),
      text: remainingText,
      ...(current.conditions ? { conditions: current.conditions } : {}),
    }
    pendingFocusIdRef.current = current.id
    const next = allBeats.map((b, idx) => (idx === rawIndex ? switched : b))
    if (!activeCastIds.has(char.id)) {
      onUpdateNode(selected.id, { beats: next, castIds: [...activeCastIds, char.id] })
    } else {
      commitBeats(next)
    }
  }

  function moveBeat(rawIndex: number, dir: -1 | 1) {
    const targetIdx = rawIndex + dir
    if (targetIdx < 0 || targetIdx >= allBeats.length) return
    const next = [...allBeats]
    ;[next[rawIndex], next[targetIdx]] = [next[targetIdx], next[rawIndex]]
    commitBeats(next)
  }

  function toggleCastMember(charId: string) {
    const next = new Set(activeCastIds)
    if (next.has(charId)) next.delete(charId)
    else next.add(charId)
    onUpdateNode(selected.id, { castIds: [...next] })
  }

  return (
    <div className="space-y-4">
      {/* 在场角色锁定 + 文风标尺 */}
      <div className="flex flex-wrap items-center justify-between gap-2 py-2 border-y border-line-soft font-sans">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-pencil mr-1">本场在场：</span>
          {project.characters.length === 0 ? (
            <span className="text-[11px] text-pencil italic">（未建角色）</span>
          ) : (
            project.characters.map(c => {
              const onStage = activeCastIds.has(c.id)
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => toggleCastMember(c.id)}
                  title={onStage ? '点击移出本场' : '点击加入本场出场阵容'}
                  className={`cursor-pointer text-[11px] px-2 py-0.5 border transition-colors ${
                    onStage
                      ? 'bg-inkblue/10 border-inkblue/40 text-inkblue font-medium'
                      : 'border-line-soft text-pencil hover:border-line'
                  }`}
                >
                  {onStage ? '● ' : '+ '}
                  {c.name}
                </button>
              )
            })
          )}
        </div>

        <button
          type="button"
          onClick={() => onSetStyleAnchor(isStyleAnchor ? null : selected.id)}
          title="将本场的对白冷暖与镜头颗粒度设为全剧编剧室统稿的文风标尺"
          className={`cursor-pointer text-[11px] px-2.5 py-0.5 border transition-colors shrink-0 ${
            isStyleAnchor
              ? 'bg-vermilion/10 border-vermilion/50 text-vermilion font-medium'
              : 'border-line text-pencil hover:text-vermilion hover:border-vermilion/40'
          }`}
        >
          {isStyleAnchor ? '★ 当前文风标尺' : '☆ 设为文风标尺'}
        </button>
      </div>

      <Section title="视听节拍流（镜头动作 · 对白 · 条件回响）">
        <datalist id="workshop-speaker-names">
          {project.characters.map(c => (
            <option key={c.id} value={c.name} />
          ))}
        </datalist>

        <div className="space-y-1.5">
          {visibleEntries.map(({ beat, rawIndex }, vIdx) => {
            const actionToolbar = (
              <div className="absolute right-1 top-1.5 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity font-sans bg-paper/90 px-1">
                <button
                  type="button"
                  title="上移一拍"
                  disabled={vIdx === 0}
                  onClick={() => moveBeat(rawIndex, -1)}
                  className="cursor-pointer text-[10px] text-pencil hover:text-ink disabled:opacity-30 px-1"
                >
                  ↑
                </button>
                <button
                  type="button"
                  title="下移一拍"
                  disabled={vIdx === visibleEntries.length - 1}
                  onClick={() => moveBeat(rawIndex, 1)}
                  className="cursor-pointer text-[10px] text-pencil hover:text-ink disabled:opacity-30 px-1"
                >
                  ↓
                </button>
                {canFork && (
                  <button
                    type="button"
                    title="在此拍之后截断并拆分为两条新分支节点"
                    onClick={() => onForkAtBeat(rawIndex)}
                    className="cursor-pointer text-[10px] text-inkblue hover:text-vermilion border border-inkblue/30 hover:border-vermilion/40 px-1.5 py-0.5"
                  >
                    ⑂ 从此拍分叉
                  </button>
                )}
                <ConfirmButton
                  size="sm"
                  variant="ghost"
                  confirmLabel="确认删除这一拍"
                  className="text-xs px-1.5 py-0.5"
                  onConfirm={() => {
                    pushUndo('删除节拍', project)
                    commitBeats(allBeats.filter((_, idx) => idx !== rawIndex))
                    onToastUndo('已删除节拍')
                  }}
                >
                  ✕
                </ConfirmButton>
              </div>
            )

            if (beat.kind === 'action') {
              return (
                <div
                  key={beat.id}
                  className="group relative bg-paper-dim/70 border-l-2 border-inkblue/40 px-3 py-2.5 space-y-1.5"
                >
                  {actionToolbar}
                  <div className="flex flex-wrap items-center gap-2 font-sans pr-28">
                    <button
                      type="button"
                      onClick={() => handleToggleKind(rawIndex, beat.text)}
                      title="点击（或 Ctrl+/）切换为对白拍"
                      className="cursor-pointer text-[10px] font-semibold uppercase tracking-wider text-inkblue bg-inkblue/10 hover:bg-inkblue/20 px-1.5 py-0.5"
                    >
                      镜头动作 ⇄
                    </button>
                    <select
                      value={beat.shot ?? ''}
                      onChange={e =>
                        updateBeatAt(rawIndex, {
                          shot: (e.target.value || undefined) as ShotType | undefined,
                        })
                      }
                      className="text-[11px] border border-line bg-paper text-ink px-1.5 py-0.5 focus:border-inkblue focus:outline-none"
                    >
                      {SHOT_OPTIONS.map(o => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                    <BufferedInput
                      value={beat.sfx ?? ''}
                      onCommit={v => updateBeatAt(rawIndex, { sfx: v.trim() || undefined })}
                      placeholder="音效/环境声（可选）"
                      className="text-[11px] bg-paper border border-line-soft px-2 py-0.5 text-ink-soft w-36 focus:border-inkblue focus:outline-none"
                    />
                    <BufferedInput
                      value={beat.conditions ?? ''}
                      onCommit={v => updateBeatAt(rawIndex, { conditions: v.trim() || undefined })}
                      placeholder="触发条件，如 clue >= 1"
                      className="text-[11px] bg-paper border border-line-soft px-2 py-0.5 text-amberink flex-1 min-w-[120px] focus:border-amberink focus:outline-none"
                    />
                  </div>
                  <FlowBeatTextInput
                    beatId={beat.id}
                    value={beat.text}
                    characters={mentionPool}
                    onCommit={v => updateBeatAt(rawIndex, { text: v })}
                    onEnterNext={txt => handleEnterNext(rawIndex, txt)}
                    onToggleKind={txt => handleToggleKind(rawIndex, txt)}
                    onBackspaceEmpty={() => handleBackspaceEmpty(vIdx, rawIndex)}
                    onMentionPick={(ch, rest) => handleMentionPick(rawIndex, ch, rest)}
                    placeholder="可见动作或画面细节（空行按 Tab 切为对白，输入 @角色名 直接转对白）…"
                    className="text-[12.5px] text-ink-soft w-full bg-transparent border-none outline-none leading-relaxed"
                  />
                </div>
              )
            }

            const lineProxy = {
              id: beat.id,
              speaker: beat.speaker,
              speakerId: beat.speakerId,
              text: beat.text,
              emotion: beat.emotion,
            }
            const displaySpeaker = speakerLabel(lineProxy, project.characters)

            return (
              <div key={beat.id} className="group relative py-3 border-b border-line-soft/50 last:border-b-0">
                {actionToolbar}

                {(beat.conditions || selected.type === 'merge') && (
                  <div className="flex items-center justify-center gap-1.5 mb-1.5 font-sans">
                    <span className="text-[10px] text-amberink bg-amberink/10 px-1.5 py-0.5">
                      来路回响条件
                    </span>
                    <BufferedInput
                      value={beat.conditions ?? ''}
                      onCommit={v => updateBeatAt(rawIndex, { conditions: v.trim() || undefined })}
                      placeholder="无条件（填如 trust >= 2 仅特定来路显示）"
                      className="text-[11px] bg-paper-dim border border-line-soft px-2 py-0.5 text-amberink w-56 text-center focus:border-amberink focus:outline-none"
                    />
                  </div>
                )}

                <div className="flex items-center justify-center gap-2">
                  <BufferedInput
                    value={displaySpeaker}
                    list="workshop-speaker-names"
                    onCommit={v => updateBeatAt(rawIndex, { speaker: v, speakerId: undefined })}
                    className={`text-[13px] font-bold tracking-[0.2em] uppercase bg-transparent border-none outline-none text-center w-32 ${
                      beat.speaker ? speakerColor(displaySpeaker) : 'text-pencil'
                    }`}
                    placeholder="角色名"
                  />
                  {beat.speaker && project.characters.length > 0 && !speakerBound(lineProxy, project.characters) && (
                    <span
                      title="未绑定到角色表：角色改名时这行不会跟随。从下拉里选一个现有角色即可绑定"
                      className="text-[10px] text-amberink cursor-help font-sans"
                    >
                      未绑定
                    </span>
                  )}
                  <select
                    value={beat.delivery ?? 'NORMAL'}
                    onChange={e =>
                      updateBeatAt(rawIndex, {
                        delivery: e.target.value as DialogueDelivery,
                      })
                    }
                    className="font-sans text-[10px] text-pencil bg-transparent border border-line-soft px-1 py-0.5 focus:border-inkblue focus:outline-none"
                  >
                    {DELIVERY_OPTIONS.map(o => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center justify-center gap-0.5 text-[11px] text-pencil italic mt-0.5">
                  <span>（</span>
                  <BufferedInput
                    value={beat.emotion}
                    onCommit={v => updateBeatAt(rawIndex, { emotion: v })}
                    className="bg-transparent border-none outline-none text-center w-24"
                    placeholder="情绪/潜台词"
                  />
                  <span>）</span>
                </div>

                <div className="px-6 mt-1">
                  <FlowBeatTextInput
                    beatId={beat.id}
                    value={beat.text}
                    characters={mentionPool}
                    onCommit={v => updateBeatAt(rawIndex, { text: v })}
                    onEnterNext={txt => handleEnterNext(rawIndex, txt)}
                    onToggleKind={txt => handleToggleKind(rawIndex, txt)}
                    onBackspaceEmpty={() => handleBackspaceEmpty(vIdx, rawIndex)}
                    onMentionPick={(ch, rest) => handleMentionPick(rawIndex, ch, rest)}
                    placeholder="台词（Enter 下一拍 · 空行 Tab 切镜头动作 · @角色名 换人）..."
                    className="text-[13px] text-ink w-full bg-transparent border-none outline-none text-center leading-relaxed"
                  />
                </div>

                {!beat.conditions && selected.type !== 'merge' && project.variables.length > 0 && (
                  <div className="flex justify-center mt-1 opacity-0 group-hover:opacity-100 transition-opacity font-sans">
                    <button
                      type="button"
                      onClick={() => updateBeatAt(rawIndex, { conditions: `${project.variables[0].name} >= 1` })}
                      className="cursor-pointer text-[10px] text-pencil hover:text-amberink"
                    >
                      + 设为条件回响台词
                    </button>
                  </div>
                )}
              </div>
            )
          })}

          <div className="grid grid-cols-2 gap-2 pt-2 font-sans">
            <button
              type="button"
              onClick={() => {
                const newId = nanoid(6)
                pendingFocusIdRef.current = newId
                commitBeats([
                  ...allBeats,
                  {
                    id: newId,
                    kind: 'dialogue',
                    speaker: onStageCharacters[0]?.name ?? '',
                    emotion: '',
                    text: '',
                  },
                ])
              }}
              className="cursor-pointer text-xs text-pencil hover:text-vermilion py-2 border border-dashed border-line hover:border-vermilion/40 transition-colors"
            >
              + 添加对白拍
            </button>
            <button
              type="button"
              onClick={() => {
                const newId = nanoid(6)
                pendingFocusIdRef.current = newId
                commitBeats([
                  ...allBeats,
                  { id: newId, kind: 'action', shot: 'MS', text: '' },
                ])
              }}
              className="cursor-pointer text-xs text-pencil hover:text-inkblue py-2 border border-dashed border-line hover:border-inkblue/40 transition-colors"
            >
              + 添加镜头动作拍
            </button>
          </div>

          <p className="text-[11px] text-pencil pt-1 font-sans">
            心流快捷键：<span className="text-ink-soft">Enter</span> 连续新建下一拍（自动轮换对手戏角色） · 空行 <span className="text-ink-soft">Tab</span> 或 <span className="text-ink-soft">Ctrl+/</span> 切换「对白 ↔ 镜头动作」 · 行首 <span className="text-ink-soft">@角色名</span> 快速指派说话人
          </p>
        </div>
      </Section>
    </div>
  )
}
