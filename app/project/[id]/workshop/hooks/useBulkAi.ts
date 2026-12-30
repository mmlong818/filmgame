import { useCallback, useEffect, useRef, useState } from 'react'
import { setRunningGeneration } from '@/lib/ui/pendingDraftGuard'
import { useProjectStore } from '@/lib/store/projectStore'
import { streamWritersRoomScene } from '@/lib/ai/writers-room/client'
import { computeTopologicalWaves, selectPilotSliceNodes } from '@/lib/continuity/topology'
import type { Project, StoryNode } from '@/lib/types/project'
import type { BulkScope } from '../components/BulkAiControls'
import type { BulkProgressInfo } from '../components/widgets'

interface Params {
  project: Project | null
  selectedId: string | null
  initialPilot?: boolean
  updateNode: (id: string, patch: Partial<StoryNode>) => void
  toast: (message: string, type?: 'success' | 'error' | 'info') => void
}

// 后台静默编剧室批量状态机：
// 1. 支持「序章可玩样片（pilot）」先行生成前 5–6 场并自动锁定文风标尺；
// 2. 按有向图拓扑波次（computeTopologicalWaves）从上游往下游推进，每场提交后下一波实时读取上游刚落盘的
//    对白末尾节拍与动态场记账本（continuity），彻底消除逐场盲写导致的叙事断层；
// 3. 保留失败清单 localStorage 持久化、仅重试失败项与卸载即中止保护。
export function useBulkAi({ project, selectedId, initialPilot, updateNode, toast }: Params) {
  const [bulkLoading, setBulkLoading] = useState(false)
  const [bulkProgress, setBulkProgress] = useState<BulkProgressInfo | null>(null)
  const [bulkScope, setBulkScope] = useState<BulkScope>(() => {
    if (initialPilot) return 'pilot'
    const writtenCount = project?.nodes.filter(n => (n.dialogue?.length ?? 0) > 0).length ?? 0
    return writtenCount < 3 ? 'pilot' : 'act'
  })

  useEffect(() => {
    if (initialPilot) setBulkScope('pilot')
  }, [initialPilot])

  const failedKey = project ? `filmgame:bulk-failed:${project.id}` : null
  const [bulkFailedIds, setBulkFailedIdsState] = useState<string[]>([])
  const loadedFailedFor = useRef<string | null>(null)
  useEffect(() => {
    if (!failedKey || !project || loadedFailedFor.current === failedKey) return
    loadedFailedFor.current = failedKey
    try {
      const raw = localStorage.getItem(failedKey)
      if (!raw) return
      const alive = new Set(project.nodes.map(n => n.id))
      const ids = (JSON.parse(raw) as string[]).filter(id => alive.has(id))
      if (ids.length) setBulkFailedIdsState(ids)
    } catch { /* ignore */ }
  }, [failedKey, project])

  const setBulkFailedIds = useCallback((ids: string[]) => {
    setBulkFailedIdsState(ids)
    if (!failedKey) return
    try {
      ids.length ? localStorage.setItem(failedKey, JSON.stringify(ids)) : localStorage.removeItem(failedKey)
    } catch { /* ignore */ }
  }, [failedKey])

  useEffect(() => {
    setRunningGeneration(bulkLoading ? '编剧室批量统稿' : null)
    return () => setRunningGeneration(null)
  }, [bulkLoading])

  const bulkCancelRef = useRef(false)
  const bulkCtlRef = useRef<AbortController | null>(null)

  useEffect(() => () => {
    bulkCancelRef.current = true
    bulkCtlRef.current?.abort()
  }, [])

  function getScopedNodes(scope: BulkScope): StoryNode[] {
    if (!project) return []
    if (scope === 'pilot') return selectPilotSliceNodes(project, 6)
    if (scope === 'all' || !selectedId) return project.nodes
    const act = project.acts.find(a => a.nodeIds.includes(selectedId))
    if (!act) return project.nodes
    if (scope === 'act') {
      const idSet = new Set(act.nodeIds)
      return project.nodes.filter(n => idSet.has(n.id))
    }
    const chapterActs = project.acts.filter(a => a.chapterId === act.chapterId)
    const idSet = new Set(chapterActs.flatMap(a => a.nodeIds))
    return project.nodes.filter(n => idSet.has(n.id))
  }

  async function runTopologicalWritersRoomPass(
    nodesToProcess: StoryNode[],
    signal: AbortSignal,
  ): Promise<{ failed: string[]; succeededIds: string[] }> {
    const startProject = useProjectStore.getState().project ?? project
    if (!startProject || nodesToProcess.length === 0) return { failed: [], succeededIds: [] }

    const waves = computeTopologicalWaves(startProject, nodesToProcess)
    const total = nodesToProcess.length
    let done = 0
    const failed: string[] = []
    const succeededIds: string[] = []

    for (let wIdx = 0; wIdx < waves.length; wIdx++) {
      if (bulkCancelRef.current) break
      const wave = waves[wIdx]
      const waveLabel = waves.length > 1 ? `拓扑波次 ${wIdx + 1}/${waves.length}` : undefined

      for (const node of wave) {
        if (bulkCancelRef.current) break
        const liveProject = useProjectStore.getState().project ?? startProject
        setBulkProgress({
          done,
          total,
          phase: 'writers_room',
          currentTitle: node.title || '未命名场景',
          waveLabel,
          stageLabel: '正在装配前驱连续性与角色档案…',
        })

        let succeeded = false
        try {
          const { patch } = await streamWritersRoomScene({
            project: liveProject,
            nodeId: node.id,
            signal,
            onProgress: p => {
              setBulkProgress(prev => (prev ? { ...prev, stageLabel: p.label } : null))
            },
          })
          updateNode(node.id, patch)
          succeeded = true
          succeededIds.push(node.id)
        } catch {
          /* succeeded 保持 false，计入失败清单 */
        }

        if (!succeeded) failed.push(node.id)
        done += 1
        setBulkProgress(prev => (prev ? { ...prev, done } : null))
      }
    }

    return { failed, succeededIds }
  }

  async function retryFailedNodes() {
    if (!project || bulkFailedIds.length === 0) return
    const nodesToRetry = project.nodes.filter(n => bulkFailedIds.includes(n.id))
    bulkCancelRef.current = false
    const ctl = new AbortController()
    bulkCtlRef.current = ctl
    setBulkLoading(true)
    setBulkProgress({ done: 0, total: nodesToRetry.length, phase: 'writers_room' })
    const { failed } = await runTopologicalWritersRoomPass(nodesToRetry, ctl.signal)
    setBulkFailedIds(failed)
    setBulkLoading(false)
    setBulkProgress(null)
    bulkCtlRef.current = null
    if (bulkCancelRef.current) {
      toast('重试已取消', 'error')
    } else if (failed.length > 0) {
      toast(`重试完成，仍有 ${failed.length} 场失败`, 'error')
    } else {
      toast('失败场次已按拓扑序全部重新统稿', 'success')
    }
  }

  async function runBulkAi() {
    if (!project) return
    const nodes = getScopedNodes(bulkScope)
    if (nodes.length === 0) return
    bulkCancelRef.current = false
    const ctl = new AbortController()
    bulkCtlRef.current = ctl
    setBulkLoading(true)
    setBulkFailedIds([])
    setBulkProgress({ done: 0, total: nodes.length, phase: 'writers_room' })

    const { failed, succeededIds } = await runTopologicalWritersRoomPass(nodes, ctl.signal)

    setBulkFailedIds(failed)
    setBulkLoading(false)
    setBulkProgress(null)
    bulkCtlRef.current = null

    if (bulkCancelRef.current) {
      toast('编剧室批量统稿已取消', 'error')
      return
    }

    if (bulkScope === 'pilot' && succeededIds.length > 0) {
      const latest = useProjectStore.getState().project
      if (latest && !latest.worldAnchor?.styleAnchorNodeId) {
        const anchorCandidate =
          nodes.find(n => n.type === 'start' && succeededIds.includes(n.id)) ??
          nodes.find(n => succeededIds.includes(n.id))
        if (anchorCandidate) {
          useProjectStore.getState().setStyleAnchorNode(anchorCandidate.id)
          const failNote = failed.length > 0 ? `（${failed.length} 场失败可重试）` : ''
          toast(
            `序章样片（${succeededIds.length} 场）已统稿完成，已将「${anchorCandidate.title}」设为全剧文风标尺${failNote}。建议先点右上角「预览」试玩定调！`,
            failed.length > 0 ? 'error' : 'success',
          )
          return
        }
      }
    }

    const failNote = failed.length > 0 ? `，${failed.length} 场失败（可一键重试）` : ''
    toast(
      `编剧室统稿完成，已按拓扑序处理 ${nodes.length} 场${failNote}`,
      failed.length > 0 ? 'error' : 'success',
    )
  }

  function cancelBulk() {
    bulkCancelRef.current = true
    bulkCtlRef.current?.abort()
  }

  return {
    bulkLoading,
    bulkProgress,
    bulkScope,
    setBulkScope,
    bulkFailedIds,
    setBulkFailedIds,
    getScopedNodes,
    runBulkAi,
    retryFailedNodes,
    cancelBulk,
  }
}
