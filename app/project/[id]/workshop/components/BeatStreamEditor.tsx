'use client'
import { nanoid } from 'nanoid'
import { ConfirmButton } from '@/app/components/ui/confirm'
import { pushUndo, undo } from '@/lib/store/history'
import type {
  Project,
  StoryNode,
  StoryBeat,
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

export function BeatStreamEditor({
  project,
  selected,
  onUpdateNode,
  onSetStyleAnchor,
  onToastUndo,
}: Props) {
  const incomingMap = buildIncomingMap(project)
  const resolvedCast = resolveSceneCast(project, selected, incomingMap.get(selected.id) ?? [])
  const activeCastIds = new Set(
    selected.castIds && selected.castIds.length > 0
      ? selected.castIds
      : resolvedCast.map(c => c.id),
  )
  const isStyleAnchor = project.worldAnchor?.styleAnchorNodeId === selected.id

  const allBeats = deriveBeatsFromNode(selected)
  const visibleEntries = allBeats
    .map((beat, rawIndex) => ({ beat, rawIndex }))
    .filter(({ beat }) => !isRedundantMigratedDescBeat(beat, selected))

  function commitBeats(nextBeats: StoryBeat[]) {
    onUpdateNode(selected.id, { beats: nextBeats })
  }

  function updateBeatAt(rawIndex: number, patch: Partial<StoryBeat>) {
    const next = allBeats.map((b, idx) => (idx === rawIndex ? ({ ...b, ...patch } as StoryBeat) : b))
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
          {visibleEntries.map(({ beat, rawIndex }) => {
            if (beat.kind === 'action') {
              return (
                <div
                  key={beat.id}
                  className="group relative bg-paper-dim/70 border-l-2 border-inkblue/40 px-3 py-2.5 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center gap-2 font-sans">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-inkblue bg-inkblue/10 px-1.5 py-0.5">
                      镜头动作
                    </span>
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
                      placeholder="触发条件，如 clue == 1（可选）"
                      className="text-[11px] bg-paper border border-line-soft px-2 py-0.5 text-amberink flex-1 min-w-[130px] focus:border-amberink focus:outline-none"
                    />
                  </div>
                  <BufferedInput
                    value={beat.text}
                    onCommit={v => updateBeatAt(rawIndex, { text: v })}
                    placeholder="可见动作或画面细节，例：林警官把染血的证物袋推到光圈中央…"
                    className="text-[12.5px] text-ink-soft w-full bg-transparent border-none outline-none leading-relaxed"
                  />
                  <ConfirmButton
                    size="sm"
                    variant="ghost"
                    confirmLabel="确认删除此动作拍"
                    className="absolute right-1 top-1.5 text-xs opacity-0 group-hover:opacity-100 transition-opacity px-1.5 py-0.5"
                    onConfirm={() => {
                      pushUndo('删除动作拍', project)
                      commitBeats(allBeats.filter((_, idx) => idx !== rawIndex))
                      onToastUndo('已删除动作拍')
                    }}
                  >
                    ✕
                  </ConfirmButton>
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
                  <BufferedInput
                    value={beat.text}
                    onCommit={v => updateBeatAt(rawIndex, { text: v })}
                    className="text-[13px] text-ink w-full bg-transparent border-none outline-none text-center leading-relaxed"
                    placeholder="台词..."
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

                <ConfirmButton
                  size="sm"
                  variant="ghost"
                  confirmLabel="确认删除这句台词"
                  className="absolute right-0 top-2 text-xs opacity-0 group-hover:opacity-100 transition-opacity px-1.5 py-0.5"
                  onConfirm={() => {
                    pushUndo('删除台词', project)
                    commitBeats(allBeats.filter((_, idx) => idx !== rawIndex))
                    onToastUndo('已删除台词')
                  }}
                >
                  ✕
                </ConfirmButton>
              </div>
            )
          })}

          <div className="grid grid-cols-2 gap-2 pt-2 font-sans">
            <button
              type="button"
              onClick={() =>
                commitBeats([
                  ...allBeats,
                  { id: nanoid(6), kind: 'dialogue', speaker: '', emotion: '', text: '' },
                ])
              }
              className="cursor-pointer text-xs text-pencil hover:text-vermilion py-2 border border-dashed border-line hover:border-vermilion/40 transition-colors"
            >
              + 添加对白拍
            </button>
            <button
              type="button"
              onClick={() =>
                commitBeats([
                  ...allBeats,
                  { id: nanoid(6), kind: 'action', shot: 'MS', text: '' },
                ])
              }
              className="cursor-pointer text-xs text-pencil hover:text-inkblue py-2 border border-dashed border-line hover:border-inkblue/40 transition-colors"
            >
              + 添加镜头动作拍
            </button>
          </div>
        </div>
      </Section>
    </div>
  )
}
