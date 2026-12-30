'use client'
import { useEffect, useState } from 'react'
import type { Project, StoryNode, Choice, NodeType } from '@/lib/types/project'
import type { QuickCanvasNodeOpts } from '@/lib/store/structureOps'
import { NODE_TYPES } from '@/lib/ui/nodeTypes'
import { BufferedInput, inputClass } from '../workshop/components/widgets'

export type CanvasContextMenuState =
  | {
      kind: 'pane'
      x: number
      y: number
      flowPos: { x: number; y: number }
    }
  | {
      kind: 'node'
      x: number
      y: number
      nodeId: string
      nodePos: { x: number; y: number }
    }

interface ContextMenuProps {
  project: Project
  menu: CanvasContextMenuState
  onClose: () => void
  onEditInWorkshop: (nodeId: string) => void
  onAddCanvasNode: (opts: QuickCanvasNodeOpts) => void
  onChangeNodeType: (nodeId: string, nextType: NodeType) => void
  onDeleteNode: (nodeId: string, title: string) => void
}

export function FlowContextMenu({
  project,
  menu,
  onClose,
  onEditInWorkshop,
  onAddCanvasNode,
  onChangeNodeType,
  onDeleteNode,
}: ContextMenuProps) {
  const [actId, setActId] = useState<string>(() => project.acts[0]?.id ?? '')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  if (menu.kind === 'pane') {
    return (
      <div
        className="absolute z-40 bg-paper border border-line py-1.5 min-w-[215px] text-xs"
        style={{ left: menu.x, top: menu.y, boxShadow: 'var(--shadow-card-lift)' }}
        onClick={e => e.stopPropagation()}
      >
        <div className="px-3 py-1 text-[10px] uppercase tracking-wider text-pencil border-b border-line-soft flex items-center justify-between gap-2">
          <span>在此处新建节点</span>
          {project.acts.length > 1 && (
            <select
              value={actId}
              onChange={e => setActId(e.target.value)}
              className="border border-line-soft bg-paper-dim text-ink text-[10px] px-1 py-0.5 max-w-[110px]"
            >
              {project.acts.map(a => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
            </select>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            onAddCanvasNode({ actId, type: 'normal', position: menu.flowPos })
            onClose()
          }}
          className="cursor-pointer w-full text-left px-3 py-1.5 text-ink hover:bg-paper-dim"
        >
          + 新建推进场景（Normal）
        </button>
        <button
          type="button"
          onClick={() => {
            onAddCanvasNode({ actId, type: 'branch', position: menu.flowPos })
            onClose()
          }}
          className="cursor-pointer w-full text-left px-3 py-1.5 text-ink hover:bg-paper-dim"
        >
          ⑂ 新建分支抉择点（Branch）
        </button>
        <button
          type="button"
          onClick={() => {
            onAddCanvasNode({ actId, type: 'merge', position: menu.flowPos })
            onClose()
          }}
          className="cursor-pointer w-full text-left px-3 py-1.5 text-ink hover:bg-paper-dim"
        >
          ⇄ 新建多线汇合点（Merge）
        </button>
        <button
          type="button"
          onClick={() => {
            onAddCanvasNode({ actId, type: 'explore', position: menu.flowPos })
            onClose()
          }}
          className="cursor-pointer w-full text-left px-3 py-1.5 text-inkblue hover:bg-paper-dim"
        >
          ◎ 新建可选探索点（Explore）
        </button>
        <div className="border-t border-line-soft my-1" />
        <button
          type="button"
          onClick={() => {
            onAddCanvasNode({ actId, type: 'ending', isBadEnding: true, position: menu.flowPos })
            onClose()
          }}
          className="cursor-pointer w-full text-left px-3 py-1.5 text-vermilion font-medium hover:bg-vermilion/5"
        >
          ☠ 快速新建即死结局（Bad Ending）
        </button>
      </div>
    )
  }

  const targetNode = project.nodes.find(n => n.id === menu.nodeId)
  if (!targetNode) return null

  return (
    <div
      className="absolute z-40 bg-paper border border-line py-1.5 min-w-[225px] text-xs"
      style={{ left: menu.x, top: menu.y, boxShadow: 'var(--shadow-card-lift)' }}
      onClick={e => e.stopPropagation()}
    >
      <div className="px-3 py-1 text-[11px] font-medium text-ink truncate border-b border-line-soft max-w-[235px]">
        {targetNode.title || '（无标题节点）'}
      </div>
      <button
        type="button"
        onClick={() => {
          onEditInWorkshop(targetNode.id)
          onClose()
        }}
        className="cursor-pointer w-full text-left px-3 py-1.5 text-ink font-medium hover:bg-paper-dim"
      >
        ✎ 进入场景工坊精修剧本
      </button>

      {targetNode.type !== 'ending' && (
        <>
          <div className="border-t border-line-soft my-1" />
          <button
            type="button"
            onClick={() => {
              onAddCanvasNode({
                fromNodeId: targetNode.id,
                type: 'normal',
                position: { x: menu.nodePos.x + 260, y: menu.nodePos.y },
              })
              onClose()
            }}
            className="cursor-pointer w-full text-left px-3 py-1.5 text-ink hover:bg-paper-dim"
          >
            + 在右侧拉出顺接场景
          </button>
          {targetNode.type !== 'explore' && (
            <>
              <button
                type="button"
                onClick={() => {
                  onAddCanvasNode({
                    fromNodeId: targetNode.id,
                    type: 'explore',
                    position: { x: menu.nodePos.x + 130, y: menu.nodePos.y + 135 },
                  })
                  onClose()
                }}
                className="cursor-pointer w-full text-left px-3 py-1.5 text-inkblue hover:bg-paper-dim"
              >
                ◎ 引出旁支探索搜证点
              </button>
              <button
                type="button"
                onClick={() => {
                  onAddCanvasNode({
                    fromNodeId: targetNode.id,
                    type: 'ending',
                    isBadEnding: true,
                    position: { x: menu.nodePos.x + 260, y: menu.nodePos.y + 135 },
                  })
                  onClose()
                }}
                className="cursor-pointer w-full text-left px-3 py-1.5 text-vermilion hover:bg-vermilion/5"
              >
                ☠ 引出即死分支（快速 BE）
              </button>
            </>
          )}
        </>
      )}

      <div className="border-t border-line-soft my-1 px-3 py-1">
        <div className="text-[10px] text-pencil mb-1">切换节点类型</div>
        <div className="flex flex-wrap gap-1">
          {(Object.keys(NODE_TYPES) as NodeType[]).map(t => (
            <button
              key={t}
              type="button"
              onClick={() => {
                onChangeNodeType(targetNode.id, t)
                onClose()
              }}
              className={`cursor-pointer text-[10px] px-1.5 py-0.5 border ${
                targetNode.type === t
                  ? 'bg-inkblue/10 border-inkblue/50 text-inkblue font-medium'
                  : 'border-line-soft text-pencil hover:text-ink'
              }`}
            >
              {NODE_TYPES[t].label}
            </button>
          ))}
        </div>
      </div>

      <div className="border-t border-line-soft my-1" />
      <button
        type="button"
        onClick={() => {
          onDeleteNode(targetNode.id, targetNode.title)
          onClose()
        }}
        className="cursor-pointer w-full text-left px-3 py-1.5 text-vermilion hover:bg-vermilion/5"
      >
        ✕ 删除此节点
      </button>
    </div>
  )
}

export interface EditingEdgeState {
  sourceId: string
  targetId: string
  focusChoiceId?: string | null
}

interface EdgeModalProps {
  project: Project
  edgeState: EditingEdgeState
  onClose: () => void
  onUpdateNode: (nodeId: string, patch: Partial<StoryNode>) => void
  onUpdateChoice: (choiceId: string, patch: Partial<Choice>) => void
  onDeleteChoice: (choiceId: string) => void
  onAddParallelChoice: (sourceId: string, targetId: string) => void
}

export function EdgeChoiceEditorModal({
  project,
  edgeState,
  onClose,
  onUpdateNode,
  onUpdateChoice,
  onDeleteChoice,
  onAddParallelChoice,
}: EdgeModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const source = project.nodes.find(n => n.id === edgeState.sourceId)
  const target = project.nodes.find(n => n.id === edgeState.targetId)
  if (!source || !target) return null

  const matchingChoices = source.choices.filter(c => c.targetNodeId === target.id)
  const isExploreReturn =
    source.type === 'explore' && source.exploreReturnNodeId === target.id && matchingChoices.length === 0

  return (
    <div
      className="absolute inset-0 z-40 bg-kraft/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-paper border border-line w-full max-w-lg p-5 space-y-4 max-h-[82vh] overflow-y-auto"
        style={{ boxShadow: 'var(--shadow-card-lift)' }}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-line-soft pb-3">
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-widest text-pencil">连线选项直编</div>
            <div className="text-sm font-semibold text-ink truncate mt-0.5">
              {source.title || '（无标题）'} <span className="text-pencil mx-1">→</span>{' '}
              <span className="text-inkblue">{target.title || '（无标题）'}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer text-xs text-pencil hover:text-vermilion px-2 py-1"
          >
            关闭 ✕
          </button>
        </div>

        {isExploreReturn ? (
          <div className="space-y-3 text-xs text-ink-soft">
            <p className="bg-inkblue/10 border border-inkblue/30 px-3 py-2 text-inkblue">
              ◎ 此虚线为探索节点「{source.title}」结束后的自动返回主线连接。
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  onUpdateNode(source.id, { exploreReturnNodeId: undefined })
                  onClose()
                }}
                className="cursor-pointer text-xs border border-vermilion/40 text-vermilion px-3 py-1.5 hover:bg-vermilion/10"
              >
                断开返回连接
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {matchingChoices.map((choice, idx) => (
              <div key={choice.id} className="bg-paper-dim border border-line-soft p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-inkblue">
                    选项 #{idx + 1}
                  </span>
                  <div className="flex items-center gap-2">
                    <select
                      value={choice.choiceWeight ?? 'light'}
                      onChange={e =>
                        onUpdateChoice(choice.id, {
                          choiceWeight: e.target.value as 'light' | 'heavy' | 'critical',
                        })
                      }
                      className="text-[11px] border border-line bg-paper text-ink px-1.5 py-0.5"
                    >
                      <option value="light">轻选择</option>
                      <option value="heavy">重要</option>
                      <option value="critical">关键不可逆</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => onUpdateChoice(choice.id, { once: !choice.once })}
                      className={`cursor-pointer text-[11px] px-2 py-0.5 border ${
                        choice.once
                          ? 'bg-inkblue/10 border-inkblue/40 text-inkblue font-medium'
                          : 'border-line bg-paper text-pencil'
                      }`}
                    >
                      {choice.once ? '◎ 单次消耗' : '可重复'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const isLast = matchingChoices.length <= 1
                        onDeleteChoice(choice.id)
                        if (isLast) onClose()
                      }}
                      className="cursor-pointer text-[11px] text-pencil hover:text-vermilion px-1.5"
                    >
                      删除
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-[11px] text-pencil block mb-1">选项文案</label>
                  <BufferedInput
                    autoFocus={
                      edgeState.focusChoiceId
                        ? edgeState.focusChoiceId === choice.id
                        : idx === 0
                    }
                    value={choice.text}
                    onCommit={v => onUpdateChoice(choice.id, { text: v })}
                    className={inputClass}
                    placeholder="玩家看到的选项台词或行动…"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] text-pencil block mb-1">解锁条件（可选）</label>
                    <BufferedInput
                      value={choice.conditions}
                      onCommit={v => onUpdateChoice(choice.id, { conditions: v })}
                      className={`${inputClass} text-xs`}
                      placeholder="例：trust >= 2"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-pencil block mb-1">变量效果（可选）</label>
                    <BufferedInput
                      value={choice.variableEffects}
                      onCommit={v => onUpdateChoice(choice.id, { variableEffects: v })}
                      className={`${inputClass} text-xs`}
                      placeholder="例：trust + 1"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] text-pencil block mb-1">
                    🔒 条件未满足时的置灰解锁提示（留空则条件不满足时隐藏）
                  </label>
                  <BufferedInput
                    value={choice.lockedHint ?? ''}
                    onCommit={v => onUpdateChoice(choice.id, { lockedHint: v.trim() || undefined })}
                    className={`${inputClass} text-xs`}
                    placeholder="例：需要先在档案室找到旧底片才能当面对质"
                  />
                </div>
              </div>
            ))}

            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => onAddParallelChoice(source.id, target.id)}
                className="cursor-pointer text-xs text-inkblue hover:text-vermilion border border-dashed border-inkblue/40 px-3 py-1.5"
              >
                + 新增同向平行选项
              </button>
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer text-xs bg-vermilion text-paper px-4 py-1.5 hover:bg-vermilion-deep"
              >
                完成
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
