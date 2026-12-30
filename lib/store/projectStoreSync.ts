// projectStore 的历史恢复桥接、重做栈失效监听与多标签页 BroadcastChannel 协同（抽离自 projectStore.ts 以保持单文件 < 800 行）。
import type { StoreApi, UseBoundStore } from 'zustand'
import type { Project } from '@/lib/types/project'
import type { SaveStateDetail } from '@/lib/persistence'
import { bindHistory, isRestoring, invalidateRedo, recordAfterState } from '@/lib/store/history'

interface SyncableProjectState {
  project: Project | null
  loadedVersion: number | null
  saveConflict: { currentVersion: number } | null
  stale: boolean
  restoreSnapshot: (p: Project) => void
}

export function attachProjectStoreSync<T extends SyncableProjectState>(
  useProjectStore: UseBoundStore<StoreApi<T>>,
) {
  // 撤销/重做恢复通道（history.ts 不反向依赖本模块）
  bindHistory({
    getProject: () => useProjectStore.getState().project,
    restore: (p) => useProjectStore.getState().restoreSnapshot(p),
  })

  // 撤销之后的任何新编辑都使重做快照过期——继续重做会用旧快照整档覆盖新编辑。
  // 大量非破坏性 action（updateNode/updateChoice/setWorldAnchor…）不经过 pushUndo，
  // 无法靠逐个 action 清 redo 栈（必有遗漏），改在 store 唯一出口统一拦截：
  // 同一项目内的 project 引用变化、且不是 undo/redo 恢复本身引起的，一律清空 redo 栈。
  // （跨项目切换由 clearHistory 处理；hydrate 对账更新同样清空——对账合并了远端数据，
  // 旧的重做快照同样过期。）
  useProjectStore.subscribe((state, prev) => {
    if (
      state.project && prev.project &&
      state.project !== prev.project &&
      state.project.id === prev.project.id &&
      !isRestoring()
    ) {
      invalidateRedo()
      // pushUndo 在 action 的 set 回调内调用，因此紧随其后的第一次变更就是该 action 的结果——
      // 记为「动作后」快照，供撤销时只回退动作触碰的条目、保留其后的编辑（见 history.revertTouched）
      recordAfterState(state.project)
    }
  })

  // ─── 多标签页协同（BroadcastChannel）+ 保存状态桥接 ───────────────────
  // 只处理整档保存（saveConflict/version/broadcast）：节点级保存没有暴露 per-node version
  // （GET /api/projects/:id 不回传各节点 version），多标签页下节点粒度冲突退化为最后写入胜出，
  // 结构性变更（走整档保存）仍受完整乐观锁与 stale 提示保护。
  if (typeof window !== 'undefined') {
    const channel: BroadcastChannel | null = 'BroadcastChannel' in window ? new BroadcastChannel('filmgame:project') : null

    window.addEventListener('filmgame:save-state', (e) => {
      const detail = (e as CustomEvent<SaveStateDetail>).detail
      if (!detail) return
      const state = useProjectStore.getState()
      if (!state.project || state.project.id !== detail.id) return

      if (detail.state === 'saved') {
        // 节点级保存现在同样推进 projects.version 并回传，一并更新基线与广播——
        // 其它标签页据此显示 stale 提示（此前节点编辑对它们完全不可见，会被整档保存覆盖）
        if (detail.version !== undefined) {
          useProjectStore.setState({ loadedVersion: detail.version } as Partial<T>)
          channel?.postMessage({ id: detail.id, version: detail.version })
        }
      } else if (detail.state === 'conflict' && detail.nodeId === undefined) {
        useProjectStore.setState({ saveConflict: { currentVersion: detail.currentVersion ?? 0 } } as Partial<T>)
      }
    })

    channel?.addEventListener('message', (e: MessageEvent) => {
      const { id, version } = (e.data ?? {}) as { id?: string; version?: number }
      if (!id) return
      const state = useProjectStore.getState()
      if (!state.project || state.project.id !== id) return
      if (state.loadedVersion != null && version != null && version <= state.loadedVersion) return
      useProjectStore.setState({ stale: true } as Partial<T>)
    })
  }
}
