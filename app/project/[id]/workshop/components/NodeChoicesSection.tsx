'use client'
import { useState } from 'react'
import type { Project, StoryNode, Choice } from '@/lib/types/project'
import { ConfirmButton } from '@/app/components/ui/confirm'
import { choiceEffects, refKey, refLabel } from '@/lib/refs/access'
import { printEffects } from '@/lib/refs/print'
import { ConditionEditor } from './ConditionEditor'
import { BufferedInput, inputClass } from './widgets'

interface Props {
  project: Project
  selected: StoryNode
  onUpdateNode: (nodeId: string, patch: Partial<StoryNode>) => void
  onAddChoice: (nodeId: string) => void
  onUpdateChoice: (choiceId: string, patch: Partial<Choice>) => void
  onDeleteChoice: (choiceId: string) => void
  onLinkExploreNode: (fromNodeId: string, exploreNodeId: string) => void
  onToastUndo: (msg: string) => void
}

export function NodeChoicesSection({
  project,
  selected,
  onUpdateNode,
  onAddChoice,
  onUpdateChoice,
  onDeleteChoice,
  onLinkExploreNode,
  onToastUndo,
}: Props) {
  const [expandedHintIds, setExpandedHintIds] = useState<Set<string>>(new Set())

  if (selected.type === 'ending' || selected.type === 'explore') return null

  const timer = selected.choiceTimer
  const hasChoices = selected.choices.length > 0

  function toggleTimer() {
    if (timer) {
      onUpdateNode(selected.id, { choiceTimer: undefined })
    } else {
      onUpdateNode(selected.id, {
        choiceTimer: {
          seconds: 10,
          defaultChoiceId: selected.choices[0]?.id,
          timeoutLabel: '',
        },
      })
    }
  }

  return (
    <div className="space-y-3 pt-2 border-t border-line-soft font-sans">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink">节点选择与影游交互</h3>
        <div className="flex items-center gap-2">
          {hasChoices && (
            <button
              type="button"
              onClick={toggleTimer}
              className={`cursor-pointer text-xs px-2.5 py-1 border transition-colors ${
                timer
                  ? 'bg-vermilion/10 border-vermilion/50 text-vermilion font-medium'
                  : 'border-line text-pencil hover:text-ink hover:border-ink-soft'
              }`}
            >
              {timer ? `⏱ 限时 ${timer.seconds}s` : '+ ⏱ 限时抉择'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onAddChoice(selected.id)}
            className="cursor-pointer text-xs px-2.5 py-1 border border-line text-inkblue hover:border-inkblue/50 hover:bg-inkblue/5 transition-colors"
          >
            + 添加选项
          </button>
        </div>
      </div>

      {/* 限时压迫抉择配置栏 */}
      {timer && hasChoices && (
        <div className="bg-paper-dim border border-vermilion/30 border-l-[3px] border-l-vermilion px-3 py-2.5 space-y-2">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5 text-ink-soft">
              <span>倒计时秒数</span>
              <input
                type="number"
                min={2}
                max={120}
                value={timer.seconds}
                onChange={e =>
                  onUpdateNode(selected.id, {
                    choiceTimer: { ...timer, seconds: Math.max(2, Number(e.target.value) || 10) },
                  })
                }
                className="w-16 border border-line bg-paper text-ink px-2 py-1 text-xs focus:border-vermilion focus:outline-none"
              />
            </label>
            <label className="flex items-center gap-1.5 text-ink-soft flex-1 min-w-[180px]">
              <span className="shrink-0">超时默认触发</span>
              <select
                value={timer.defaultChoiceId ?? selected.choices[0]?.id ?? ''}
                onChange={e =>
                  onUpdateNode(selected.id, {
                    choiceTimer: { ...timer, defaultChoiceId: e.target.value || undefined },
                  })
                }
                className="flex-1 border border-line bg-paper text-ink px-2 py-1 text-xs focus:border-vermilion focus:outline-none"
              >
                {selected.choices.map((c, idx) => (
                  <option key={c.id} value={c.id}>
                    {String.fromCharCode(65 + idx)}. {c.text || '（无文字）'}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <BufferedInput
            value={timer.timeoutLabel ?? ''}
            onCommit={v =>
              onUpdateNode(selected.id, {
                choiceTimer: { ...timer, timeoutLabel: v.trim() || undefined },
              })
            }
            placeholder="压迫条提示文案（可选，如：迟疑不决将默认保持沉默…）"
            className={`${inputClass} text-xs`}
          />
        </div>
      )}

      {hasChoices ? (
        <div className="flex flex-wrap gap-3">
          {selected.choices.map((choice, i) => {
            const critical = choice.choiceWeight === 'critical'
            const letter = String.fromCharCode(65 + i)
            const showLockedHintInput =
              Boolean((choice.conditions ?? '').trim()) ||
              Boolean((choice.lockedHint ?? '').trim()) ||
              expandedHintIds.has(choice.id)

            return (
              <div
                key={choice.id}
                className={`group relative flex-1 min-w-[230px] bg-paper border-t-[3px] px-3 pt-4 pb-3 space-y-2 ${
                  critical ? 'border-t-vermilion' : 'border-t-pencil'
                }`}
                style={{ boxShadow: 'var(--shadow-card)' }}
              >
                <span
                  aria-hidden
                  className={`courier absolute -top-3 left-2.5 w-5 h-5 rounded-full flex items-center justify-center text-[12px] font-bold text-paper ${
                    critical ? 'bg-vermilion' : 'bg-pencil'
                  }`}
                >
                  {letter}
                </span>

                <div className="flex items-start gap-1.5">
                  <BufferedInput
                    value={choice.text}
                    onCommit={v => onUpdateChoice(choice.id, { text: v })}
                    className="text-sm font-semibold text-ink bg-transparent border-none outline-none flex-1 min-w-0"
                    placeholder="选项文字..."
                  />
                  <ConfirmButton
                    size="sm"
                    variant="ghost"
                    confirmLabel={`确认删除选项「${(choice.text || '未命名').slice(0, 8)}」`}
                    className="text-[10px] px-1.5 py-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                    onConfirm={() => {
                      onDeleteChoice(choice.id)
                      onToastUndo('已删除选项')
                    }}
                  >
                    ✕
                  </ConfirmButton>
                </div>

                {/* 目标节点连接 + 权重 + 单次消耗开关 */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-pencil">→</span>
                  <select
                    aria-label="选项跳转目标"
                    value={choice.targetNodeId || ''}
                    onChange={e => onUpdateChoice(choice.id, { targetNodeId: e.target.value })}
                    className="border border-line-soft bg-paper-dim text-inkblue px-1.5 py-0.5 text-[11px] max-w-[10rem] truncate focus:border-inkblue focus:outline-none"
                  >
                    <option value="">（未连接目标）</option>
                    {project.nodes
                      .filter(n => n.id !== selected.id)
                      .map(n => (
                        <option key={n.id} value={n.id}>
                          {n.title || '（无标题）'}
                        </option>
                      ))}
                  </select>

                  <select
                    aria-label="选项分量"
                    value={choice.choiceWeight ?? 'light'}
                    onChange={e =>
                      onUpdateChoice(choice.id, {
                        choiceWeight: e.target.value as 'light' | 'heavy' | 'critical',
                      })
                    }
                    className={`text-[10px] font-medium px-1.5 py-0.5 border focus:outline-none ${
                      critical
                        ? 'bg-vermilion/10 border-vermilion/40 text-vermilion'
                        : choice.choiceWeight === 'heavy'
                        ? 'bg-amberink/10 border-amberink/40 text-amberink'
                        : 'bg-paper-dim border-line-soft text-pencil'
                    }`}
                  >
                    <option value="light">轻选择</option>
                    <option value="heavy">重要</option>
                    <option value="critical">⚡ 关键不可逆</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => onUpdateChoice(choice.id, { once: !choice.once })}
                    title="开启后：玩家选过一次即消耗，循环回到本场时不再重复出现（Ink 导出为 *）"
                    className={`cursor-pointer text-[10px] px-1.5 py-0.5 border transition-colors ${
                      choice.once
                        ? 'bg-inkblue/10 border-inkblue/40 text-inkblue font-medium'
                        : 'border-line-soft text-pencil hover:border-line'
                    }`}
                  >
                    {choice.once ? '◎ 单次消耗' : '单次'}
                  </button>
                </div>

                {choice.consequence && (
                  <p className="text-[11px] text-pencil italic">↳ {choice.consequence}</p>
                )}

                <ConditionEditor
                  conditions={choice.conditions}
                  variables={project.variables}
                  onCommit={conditions => onUpdateChoice(choice.id, { conditions })}
                />

                {showLockedHintInput ? (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-amberink shrink-0" title="条件未满足时置灰展示给玩家的解锁线索">
                      🔒
                    </span>
                    <BufferedInput
                      value={choice.lockedHint ?? ''}
                      onCommit={v => onUpdateChoice(choice.id, { lockedHint: v.trim() || undefined })}
                      placeholder="条件未满足时的置灰提示（留空则隐藏）"
                      className="flex-1 text-[11px] bg-paper-dim border border-line-soft px-2 py-1 text-ink-soft focus:border-amberink focus:outline-none"
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setExpandedHintIds(prev => new Set(prev).add(choice.id))}
                    className="cursor-pointer text-[10px] text-pencil hover:text-amberink"
                  >
                    + 配置置灰解锁提示
                  </button>
                )}

                {project.variables.length > 0 && (
                  <div className="pt-0.5 flex flex-wrap gap-1">
                    {project.variables.map(v => {
                      const vars = project.variables
                      const effects = choiceEffects(choice, vars)
                      const hits = (e: (typeof effects)[number]) => e.k === 'eff' && refKey(e.ref, vars) === v.id
                      const isActive = effects.some(hits)
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => {
                            const next = isActive
                              ? effects.filter(e => !hits(e))
                              : [...effects, { k: 'eff' as const, ref: { varId: v.id, name: v.name }, kind: 'inc' as const, value: 1 }]
                            onUpdateChoice(choice.id, { variableEffects: printEffects(next, ref => refLabel(ref, vars)) })
                          }}
                          className={`cursor-pointer text-[10px] px-2 py-0.5 border transition-colors ${
                            isActive
                              ? 'bg-vermilion/10 border-vermilion/40 text-vermilion'
                              : 'border-line text-pencil hover:border-vermilion/30'
                          }`}
                        >
                          {v.type === 'counter' ? (isActive ? `+${v.name}` : v.name) : v.name}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      ) : (
        <p className="text-xs text-pencil italic">
          尚未添加分支或推进选项——可点击右上角「+ 添加选项」，或在节拍上点击「⑂ 从此拍分叉」。
        </p>
      )}

      {/* 可选探索节点连接 */}
      {(() => {
        const linkedExplores = selected.choices
          .map(c => project.nodes.find(n => n.id === c.targetNodeId && n.type === 'explore'))
          .filter((n): n is NonNullable<typeof n> => !!n)
        const unlinkedExplores = project.nodes.filter(
          n => n.type === 'explore' && !selected.choices.some(c => c.targetNodeId === n.id),
        )
        if (linkedExplores.length === 0 && unlinkedExplores.length === 0) return null
        return (
          <div className="mt-3 pt-3 border-t border-dashed border-inkblue/20">
            <div className="text-xs text-inkblue font-medium mb-2">◎ 可选探索入口</div>
            {linkedExplores.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-2">
                {linkedExplores.map(n => (
                  <span key={n.id} className="text-xs bg-inkblue/10 border border-inkblue/30 text-inkblue px-2.5 py-0.5">
                    ◎ {n.title}
                  </span>
                ))}
              </div>
            )}
            {unlinkedExplores.length > 0 && (
              <select
                value=""
                onChange={e => onLinkExploreNode(selected.id, e.target.value)}
                className={`${inputClass} text-xs focus:border-inkblue`}
              >
                <option value="" disabled>
                  + 连接探索节点（可选内容）…
                </option>
                {unlinkedExplores.map(n => (
                  <option key={n.id} value={n.id}>
                    {n.title || '（无标题）'}
                  </option>
                ))}
              </select>
            )}
          </div>
        )
      })()}
    </div>
  )
}
