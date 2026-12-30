'use client'
import type { StoryNode, DialogueLine, Variable, StoryBeat } from '@/lib/types/project'
import type { VarRef } from '@/lib/refs/types'
import { beatCond } from '@/lib/refs/access'
import { evalCondOrTrue } from '@/lib/refs/eval'
import type { PreviewMode } from './types'

interface Props {
  node: StoryNode
  mode: PreviewMode
  isDeadEnd: boolean
  canGoBack: boolean
  onGoBack: () => void
  speakerName: (line: DialogueLine) => string
  variables: Variable[]
  varState: Record<string, string | number>
  keyOf: (ref: VarRef) => string
}

function isRedundantDescBeat(beat: StoryBeat, index: number, node: StoryNode): boolean {
  return (
    index === 0 &&
    beat.kind === 'action' &&
    !beat.shot &&
    !beat.sfx &&
    !(beat.conditions ?? '').trim() &&
    beat.text.trim() === (node.sceneDesc ?? '').trim()
  )
}

export function NarrativeBody({
  node,
  mode,
  isDeadEnd,
  canGoBack,
  onGoBack,
  speakerName,
  variables,
  varState,
  keyOf,
}: Props) {
  const hasBeats = Array.isArray(node.beats) && node.beats.length > 0
  const activeBeats = hasBeats
    ? node.beats!
        .filter((b, idx) => !isRedundantDescBeat(b, idx, node))
        .filter(b => evalCondOrTrue(beatCond(b, variables), varState, keyOf))
    : []

  const hasVisibleContent = Boolean(node.sceneDesc) || (hasBeats ? activeBeats.length > 0 : node.dialogue.length > 0)

  return (
    <div className="flex-1 flex flex-col items-center justify-center px-6 py-12 relative">
      <div className="max-w-2xl w-full">
        {node.sceneDesc && (
          <p className="italic text-sm text-center mb-10 leading-relaxed text-[var(--pv-dim)]">{node.sceneDesc}</p>
        )}

        {hasBeats ? (
          activeBeats.length > 0 && (
            <div className="space-y-6 mb-12">
              {activeBeats.map(beat => {
                if (beat.kind === 'action') {
                  return (
                    <div key={beat.id} className="text-center italic text-xs leading-relaxed text-[var(--pv-dim)] px-4">
                      {beat.shot && (
                        <span className="not-italic uppercase tracking-wider text-[10px] mr-1.5 px-1.5 py-0.5 border border-[var(--pv-line)] text-[var(--pv-text-soft)]">
                          {beat.shot}
                        </span>
                      )}
                      <span>{beat.text}</span>
                      {beat.sfx && <span className="ml-1.5 opacity-80">［音效：{beat.sfx}］</span>}
                    </div>
                  )
                }
                const who = speakerName({
                  id: beat.id,
                  speaker: beat.speaker,
                  speakerId: beat.speakerId,
                  text: beat.text,
                  emotion: beat.emotion,
                })
                const deliverySuffix =
                  beat.delivery === 'OS'
                    ? ' (O.S.)'
                    : beat.delivery === 'VO'
                    ? ' (V.O.)'
                    : beat.delivery === 'WHISPER'
                    ? ' (低语)'
                    : ''
                return (
                  <div key={beat.id} className="text-center">
                    <div className="text-xs font-medium uppercase tracking-wider mb-1 text-[var(--pv-accent)]">
                      {who}
                      {deliverySuffix}
                      {beat.emotion && (
                        <span className="normal-case font-normal text-[11px] ml-1.5 text-[var(--pv-dim)]">
                          （{beat.emotion}）
                        </span>
                      )}
                    </div>
                    <div className="text-sm leading-relaxed text-[var(--pv-text)]">{beat.text}</div>
                  </div>
                )
              })}
            </div>
          )
        ) : (
          node.dialogue.length > 0 && (
            <div className="space-y-6 mb-12">
              {node.dialogue.map(line => (
                <div key={line.id} className="text-center">
                  <div className="text-xs font-medium uppercase tracking-wider mb-1 text-[var(--pv-accent)]">{speakerName(line)}</div>
                  <div className="text-sm leading-relaxed text-[var(--pv-text)]">{line.text}</div>
                </div>
              ))}
            </div>
          )
        )}

        {!hasVisibleContent && !isDeadEnd && (
          <div className="text-center mb-8">
            <div className="text-lg tracking-wide mb-2 text-[var(--pv-text-soft)]">{node.title}</div>
            <div className="text-xs text-[var(--pv-dim)]">
              {mode === 'player' ? '· · ·' : '该节点尚未填充内容——回到场景工坊补写场景描述与对白'}
            </div>
          </div>
        )}

        {isDeadEnd && (
          <div className="text-center mb-8">
            <div className="text-sm mb-4 leading-relaxed text-[var(--pv-dim)]">
              {mode === 'player' ? '…故事在此戛然而止。' : '此路不通 — 该节点没有可用的选择分支'}
            </div>
          </div>
        )}

        {canGoBack && (
          <div className="text-center">
            <button
              onClick={onGoBack}
              className="px-4 py-1.5 text-xs text-[var(--pv-dim)] hover:text-[var(--pv-text-soft)] border border-[var(--pv-line-soft)] hover:border-[var(--pv-line)] transition-colors cursor-pointer"
            >
              ← 返回上一步
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
