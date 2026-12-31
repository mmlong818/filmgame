'use client'
import { Button } from '@/app/components/ui/button'
import { Tag } from '@/app/components/ui/tag'
import { inputClass } from '@/app/components/ui/input'
import { PulseDot } from './widgets'

export type BulkScope = 'pilot' | 'act' | 'chapter' | 'all'

export interface FailedNodeInfo {
  id: string
  title: string
}

interface ScopeBarProps {
  scope: BulkScope
  onScopeChange: (s: BulkScope) => void
  scopeDisabled: boolean
  scopeFallback: boolean
  nodeCount: number
  bulkLoading: boolean
  onStart: () => void
  onCancel: () => void
}

// 编剧室批量统稿范围选择 + 耗时估算：支持「序章可玩样片（先行定调）」与按拓扑序波次推进的幕/章/全书统稿。
export function BulkAiScopeBar({ scope, onScopeChange, scopeDisabled, scopeFallback, nodeCount, bulkLoading, onStart, onCancel }: ScopeBarProps) {
  const estimateMin = nodeCount > 0 ? Math.max(1, Math.round(nodeCount * 75 / 60)) : 0
  const actionLabel = bulkLoading
    ? '中止编剧室'
    : scope === 'pilot'
    ? '🎬 生成序章样片'
    : '🏛 编剧室批量统稿'
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="primary"
        size="sm"
        onClick={bulkLoading ? onCancel : onStart}
        disabled={!bulkLoading && nodeCount === 0}
      >
        {bulkLoading && <PulseDot />}
        {actionLabel}
      </Button>
      <select
        aria-label="批量范围"
        value={scope}
        onChange={e => onScopeChange(e.target.value as BulkScope)}
        disabled={bulkLoading}
        className={`${inputClass} text-xs px-2 py-1.5 w-auto disabled:opacity-40`}
      >
        <option value="pilot">🎬 序章可玩样片（前 5–6 场先行定调）</option>
        <option value="act" disabled={scopeDisabled}>当前幕（按拓扑序衔接）</option>
        <option value="chapter" disabled={scopeDisabled}>当前章（按拓扑序衔接）</option>
        <option value="all">全部节点（按拓扑序衔接）</option>
      </select>
      <span className="text-xs text-pencil">
        {nodeCount} 场 · 预计约 {estimateMin} 分钟（关键场四岗深写，过渡场连续性快写）
        {scopeFallback && '（未选中节点，暂按全部节点处理）'}
      </span>
    </div>
  )
}

interface FailureReportProps {
  nodes: FailedNodeInfo[]
  retrying: boolean
  onRetry: () => void
  onDismiss: () => void
}

// 批量结束后的失败清单：列出失败节点名 + 一键只重跑失败项。
export function BulkFailureReport({ nodes, retrying, onRetry, onDismiss }: FailureReportProps) {
  if (nodes.length === 0) return null
  return (
    <div className="flex-shrink-0 px-6 py-2.5 border-b border-vermilion/30 bg-paper flex items-center gap-3">
      <span className="text-xs text-vermilion font-medium shrink-0">{nodes.length} 个节点生成失败：</span>
      <div className="flex-1 flex flex-wrap gap-1.5 min-w-0">
        {nodes.map(n => (
          <Tag key={n.id} tone="vermilion">{n.title || '（无标题）'}</Tag>
        ))}
      </div>
      <Button
        size="sm"
        variant="danger"
        onClick={onRetry}
        disabled={retrying}
        loading={retrying}
        className="shrink-0"
      >
        重试失败项
      </Button>
      <button type="button" onClick={onDismiss} className="cursor-pointer text-xs text-pencil hover:text-vermilion shrink-0">✕</button>
    </div>
  )
}
