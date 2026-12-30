'use client'
import type { Project, StoryNode, Choice } from '@/lib/types/project'
import { ConfirmButton } from '@/app/components/ui/confirm'
import { choiceEffects, refKey, refLabel } from '@/lib/refs/access'
import { printEffects } from '@/lib/refs/print'
import { ConditionEditor } from './ConditionEditor'
import { Section, BufferedInput, inputClass } from './widgets'

interface Props {
  project: Project
  selected: StoryNode
  onUpdateNode: (nodeId: string, patch: Partial<StoryNode>) => void
  onUpdateChoice: (choiceId: string, patch: Partial<Choice>) => void
  onDeleteChoice: (choiceId: string) => void
  onLinkExploreNode: (fromNodeId: string, exploreNodeId: string) => void
  onToastUndo: (msg: string) => void
}

export function NodeChoicesSection({
  project,
  selected,
  onUpdateNode,
  onUpdateChoice,
  onDeleteChoice,
  onLinkExploreNode,
  onToastUndo,
}: Props) {
  if (selected.choices.length === 0 && selected.type !== 'branch') return null

  return (
    <Section title="节点选择">
      <div className="flex flex-wrap gap-3">
        {selected.choices.map((choice, i) => {
          const targetNode = project.nodes.find(n => n.id === choice.targetNodeId)
          const critical = choice.choiceWeight === 'critical'
          const letter = String.fromCharCode(65 + i)
          return (
            <div
              key={choice.id}
              className={`group relative flex-1 min-w-[200px] bg-paper border-t-[3px] px-3 pt-4 pb-3 ${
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
              <BufferedInput
                value={choice.text}
                onCommit={v => {
                  const updated = selected.choices.map((c, j) => (j === i ? { ...c, text: v } : c))
                  onUpdateNode(selected.id, { choices: updated })
                }}
                className="text-sm font-semibold text-ink bg-transparent border-none outline-none w-full"
                placeholder="选项文字..."
              />
              <div className="flex items-center gap-1.5 mt-1.5 text-[11px] text-pencil flex-wrap">
                {choice.choiceWeight && (
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 ${
                      critical
                        ? 'bg-vermilion/10 text-vermilion'
                        : choice.choiceWeight === 'heavy'
                        ? 'bg-amberink/10 text-amberink'
                        : 'bg-pencil/10 text-pencil'
                    }`}
                  >
                    {critical ? '关键' : choice.choiceWeight === 'heavy' ? '重要' : '轻'}
                  </span>
                )}
                <span>→</span>
                <span className="text-inkblue truncate max-w-[9rem]">{targetNode?.title ?? '未连接'}</span>
                {critical && <span className="text-vermilion">⚠ 不可逆</span>}
                <ConfirmButton
                  size="sm"
                  variant="ghost"
                  confirmLabel={`确认删除选项「${(choice.text || '未命名').slice(0, 8)}」`}
                  className="ml-auto text-[10px] px-1.5 py-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                  onConfirm={() => {
                    onDeleteChoice(choice.id)
                    onToastUndo('已删除选项')
                  }}
                >
                  ✕
                </ConfirmButton>
              </div>
              {choice.consequence && <p className="text-[11px] text-pencil italic mt-1">↳ {choice.consequence}</p>}
              <ConditionEditor
                conditions={choice.conditions}
                variables={project.variables}
                onCommit={conditions => onUpdateChoice(choice.id, { conditions })}
              />
              {project.variables.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1">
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

      {selected.type !== 'explore' &&
        selected.type !== 'ending' &&
        (() => {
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
    </Section>
  )
}
