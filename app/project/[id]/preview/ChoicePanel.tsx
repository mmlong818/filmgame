'use client'
import { useEffect, useRef, useState } from 'react'
import type { Choice, ChoiceTimer, StoryNode } from '@/lib/types/project'
import type { EvaluatedChoice } from '@/lib/refs/runtime'
import { resolveTimeoutChoice } from '@/lib/refs/runtime'
import type { PreviewMode } from './types'

const CHOICE_LABELS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

interface Props {
  nodeId: string
  mode: PreviewMode
  choiceTimer?: ChoiceTimer
  mainChoices: EvaluatedChoice[]
  exploreChoices: EvaluatedChoice[]
  history: string[]
  nodes: StoryNode[]
  onNavigate: (targetNodeId: string, choice?: Choice) => void
  onExplore: (targetNodeId: string, choice?: Choice) => void
}

function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false
  const tag = el.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable
}

/** 数字键 1-9 / 字母键 A-Z 直选对应未锁定的主线选项（已置灰锁定的选项不可通过快捷键绕过） */
function useChoiceHotkeys(choices: EvaluatedChoice[], onNavigate: Props['onNavigate']) {
  const latest = useRef({ choices, onNavigate })
  latest.current = { choices, onNavigate }

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (isTypingTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return
      const { choices: current, onNavigate: navigate } = latest.current
      let index = -1
      if (e.key >= '1' && e.key <= '9') index = Number(e.key) - 1
      else if (e.key.length === 1 && /[a-zA-Z]/.test(e.key)) index = CHOICE_LABELS.indexOf(e.key.toUpperCase())
      if (index < 0 || index >= current.length) return
      const item = current[index]
      if (item.locked) return
      e.preventDefault()
      navigate(item.choice.targetNodeId, item.choice)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])
}

export function ChoicePanel({
  nodeId,
  mode,
  choiceTimer,
  mainChoices,
  exploreChoices,
  history,
  nodes,
  onNavigate,
  onExplore,
}: Props) {
  useChoiceHotkeys(mainChoices, onNavigate)

  const timeoutChoice = choiceTimer && choiceTimer.seconds > 0
    ? resolveTimeoutChoice(mainChoices, choiceTimer)
    : null
  const totalMs = timeoutChoice && choiceTimer ? Math.max(1000, Math.round(choiceTimer.seconds * 1000)) : 0

  const [remainingMs, setRemainingMs] = useState(totalMs)
  const [paused, setPaused] = useState(false)
  const firedForNodeRef = useRef<string | null>(null)
  const latestNavRef = useRef({ onNavigate, timeoutChoice })
  latestNavRef.current = { onNavigate, timeoutChoice }

  useEffect(() => {
    firedForNodeRef.current = null
    setPaused(false)
    setRemainingMs(totalMs)
  }, [nodeId, totalMs])

  useEffect(() => {
    if (totalMs <= 0 || !timeoutChoice || paused) return
    const timer = window.setInterval(() => {
      setRemainingMs(prev => {
        const next = Math.max(0, prev - 100)
        if (next === 0 && firedForNodeRef.current !== nodeId) {
          firedForNodeRef.current = nodeId
          const target = latestNavRef.current.timeoutChoice
          if (target) {
            window.setTimeout(() => {
              latestNavRef.current.onNavigate(target.targetNodeId, target)
            }, 0)
          }
        }
        return next
      })
    }, 100)
    return () => window.clearInterval(timer)
  }, [nodeId, totalMs, timeoutChoice, paused])

  const remainingSec = remainingMs / 1000
  const urgent = remainingSec <= 3
  const pct = totalMs > 0 ? Math.max(0, Math.min(100, (remainingMs / totalMs) * 100)) : 0

  return (
    <div className="border-t border-[var(--pv-line)] bg-[var(--pv-panel)]/80 backdrop-blur-sm px-6 py-6">
      <div className="max-w-2xl mx-auto space-y-4">
        {timeoutChoice && totalMs > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className={`font-medium tracking-wide ${urgent ? 'text-[var(--pv-danger)] animate-pulse' : 'text-[var(--pv-highlight)]'}`}>
                ⏱ 限时抉择 · {remainingSec.toFixed(1)}s
              </span>
              <div className="flex items-center gap-3">
                <span className="text-[11px] text-[var(--pv-dim)] truncate max-w-xs">
                  {choiceTimer?.timeoutLabel
                    ? choiceTimer.timeoutLabel
                    : `超时默认：「${timeoutChoice.text}」`}
                </span>
                {mode === 'author' && (
                  <button
                    type="button"
                    onClick={() => setPaused(p => !p)}
                    className="cursor-pointer text-[11px] px-2 py-0.5 border border-[var(--pv-line)] text-[var(--pv-text-soft)] hover:text-[var(--pv-text)] rounded"
                  >
                    {paused ? '▶ 继续计时' : '⏸ 暂停'}
                  </button>
                )}
              </div>
            </div>
            <div className="w-full h-1.5 bg-[var(--pv-line-soft)] rounded-full overflow-hidden">
              <div
                className="h-full transition-all duration-100"
                style={{
                  width: `${pct}%`,
                  backgroundColor: urgent ? 'var(--pv-danger)' : 'var(--pv-highlight)',
                }}
              />
            </div>
          </div>
        )}

        {mainChoices.length > 0 && (
          <div>
            <p className="text-xs uppercase tracking-widest mb-3 text-center text-[var(--pv-dim)]">你的选择</p>
            <div className="space-y-2">
              {mainChoices.map((item, i) => (
                <ChoiceButton
                  key={item.choice.id}
                  item={item}
                  index={i}
                  mode={mode}
                  history={history}
                  nodes={nodes}
                  onClick={() => {
                    if (!item.locked) onNavigate(item.choice.targetNodeId, item.choice)
                  }}
                />
              ))}
            </div>
          </div>
        )}

        {exploreChoices.length > 0 && (
          <div className="border-t border-[var(--pv-line)] pt-3">
            <p className="text-[10px] uppercase tracking-widest mb-2 text-center text-[var(--pv-dim)]">探索（可选）</p>
            <div className="flex flex-wrap gap-2 justify-center">
              {exploreChoices.map(item =>
                item.locked ? (
                  <span
                    key={item.choice.id}
                    title={item.lockedReason}
                    className="px-3 py-1.5 bg-[var(--pv-panel)] border border-[var(--pv-line)] text-[var(--pv-dim)] text-xs rounded-lg opacity-65 cursor-not-allowed"
                  >
                    🔒 {item.choice.text}（{item.lockedReason}）
                  </span>
                ) : (
                  <button
                    key={item.choice.id}
                    onClick={() => onExplore(item.choice.targetNodeId, item.choice)}
                    className="px-3 py-1.5 bg-[var(--pv-success-soft)] border border-[var(--pv-success)]/30 text-[var(--pv-success)] text-xs rounded-lg hover:bg-[var(--pv-success)]/20 transition-colors cursor-pointer"
                  >
                    ◎ {item.choice.text}
                    {mode === 'author' && item.choice.once && (
                      <span className="ml-1.5 text-[10px] opacity-75">· 单次</span>
                    )}
                  </button>
                ),
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

interface ChoiceButtonProps {
  item: EvaluatedChoice
  index: number
  mode: PreviewMode
  history: string[]
  nodes: StoryNode[]
  onClick: () => void
}

function ChoiceButton({ item, index, mode, history, nodes, onClick }: ChoiceButtonProps) {
  const { choice, locked, lockedReason } = item
  const isLoop = history.includes(choice.targetNodeId)
  const visitCount = history.filter(id => id === choice.targetNodeId).length
  const targetNode = nodes.find(n => n.id === choice.targetNodeId)
  const leadsToEnding = targetNode?.type === 'ending'
  const isCritical = choice.choiceWeight === 'critical'
  const isHeavy = choice.choiceWeight === 'heavy'

  if (locked) {
    return (
      <button
        type="button"
        disabled
        aria-disabled="true"
        className="w-full flex items-start gap-4 px-5 py-4 border border-[var(--pv-line)] bg-[var(--pv-panel)]/50 rounded-xl text-left opacity-60 cursor-not-allowed"
      >
        <span className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-xs bg-[var(--pv-line-soft)] text-[var(--pv-dim)] mt-0.5">
          🔒
        </span>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium leading-relaxed text-[var(--pv-dim)] line-through decoration-[var(--pv-line)]">
            {choice.text}
          </div>
          <div className="text-xs mt-1 text-[var(--pv-highlight)]">
            解锁提示：{lockedReason}
          </div>
          {mode === 'author' && choice.conditions && (
            <div className="text-[11px] font-mono mt-0.5 text-[var(--pv-dim)]">
              [条件未满足: {choice.conditions}]
            </div>
          )}
        </div>
      </button>
    )
  }

  const tone = leadsToEnding ? 'highlight' : isCritical ? 'danger' : 'neutral'
  const wrapClass = {
    highlight: 'bg-[var(--pv-highlight-soft)] border-[var(--pv-highlight)]/35 hover:border-[var(--pv-highlight)]',
    danger: 'bg-[var(--pv-danger-soft)] border-[var(--pv-danger)]/35 hover:border-[var(--pv-danger)]',
    neutral: 'bg-[var(--pv-panel)] border-[var(--pv-line)] hover:bg-[var(--pv-choice-hover)] hover:border-[var(--pv-accent)]/50',
  }[tone]
  const badgeClass = {
    highlight: 'bg-[var(--pv-highlight)]/15 text-[var(--pv-highlight)] group-hover:bg-[var(--pv-highlight)] group-hover:text-[var(--pv-panel)]',
    danger: 'bg-[var(--pv-danger)]/15 text-[var(--pv-danger)] group-hover:bg-[var(--pv-danger)] group-hover:text-[var(--pv-panel)]',
    neutral: 'bg-[var(--pv-line-soft)] text-[var(--pv-dim)] group-hover:bg-[var(--pv-accent)] group-hover:text-[var(--pv-panel)]',
  }[tone]
  const textClass = {
    highlight: 'text-[var(--pv-highlight)]',
    danger: 'text-[var(--pv-danger)]',
    neutral: 'text-[var(--pv-text-soft)] group-hover:text-[var(--pv-text)]',
  }[tone]

  return (
    <button
      onClick={onClick}
      className={`w-full flex items-start gap-4 px-5 py-4 border rounded-xl transition-all duration-200 group text-left relative overflow-hidden cursor-pointer ${wrapClass}`}
    >
      <span className={`shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold transition-colors mt-0.5 ${badgeClass}`}>
        {CHOICE_LABELS[index] ?? index + 1}
      </span>
      <div className="flex-1 min-w-0">
        <div className={`text-sm font-medium transition-colors leading-relaxed ${textClass}`}>{choice.text}</div>
        {leadsToEnding && <div className="text-xs mt-0.5 text-[var(--pv-highlight)]">→ 故事终局</div>}
        {isCritical && <div className="text-xs mt-0.5 text-[var(--pv-danger)]">⚡ 关键抉择 · 不可撤回</div>}
        {isHeavy && !isCritical && <div className="text-xs mt-0.5 text-[var(--pv-highlight)]">此选择将影响后续剧情</div>}
        {mode === 'author' && choice.once && <div className="text-xs mt-0.5 text-[var(--pv-dim)]">◎ 单次选项（选后不再重复出现）</div>}
        {isLoop && <div className="text-xs italic mt-0.5 text-[var(--pv-dim)]">↩ 回到之前的节点</div>}
        {visitCount >= 3 && <div className="text-xs mt-0.5 text-[var(--pv-highlight)]">已探索 {visitCount} 次</div>}
      </div>
      {choice.variableEffects && mode === 'author' && (
        <div className="shrink-0 text-xs font-mono mt-0.5 text-[var(--pv-success)]">{choice.variableEffects}</div>
      )}
    </button>
  )
}
