// 叙事有向图的连续性拓扑工具：
// 1. 标准章→幕→节点序与入边索引（含 explore 自动返回边）；
// 2. 祖先集求解（用于判断某场戏之前哪些线索/秘密可能已揭晓，防上游剧透穿帮）；
// 3. 拓扑波次切分（Topological Waves：批量/样片生成按上游→下游逐波推进，让下游真实读到上游刚写完的台词与场记）；
// 4. 序章可玩样片（Pilot Vertical Slice）节点自动选取。
import type { Project, StoryNode, Choice } from '../types/project.ts'

export interface IncomingEdge {
  fromNode: StoryNode
  choice?: Choice
  isExploreReturn?: boolean
}

/** 按 章.order → 幕.order → act.nodeIds 提取全局规范顺序节点（孤儿节点附在末尾） */
export function orderedProjectNodes(project: Pick<Project, 'chapters' | 'acts' | 'nodes'>): StoryNode[] {
  const byId = new Map((project.nodes ?? []).map(n => [n.id, n]))
  const seen = new Set<string>()
  const out: StoryNode[] = []

  const chapters = [...(project.chapters ?? [])].sort((a, b) => a.order - b.order)
  for (const ch of chapters) {
    const acts = (project.acts ?? []).filter(a => a.chapterId === ch.id).sort((a, b) => a.order - b.order)
    for (const act of acts) {
      for (const nid of act.nodeIds ?? []) {
        if (seen.has(nid)) continue
        const node = byId.get(nid)
        if (node) {
          seen.add(nid)
          out.push(node)
        }
      }
    }
  }

  for (const node of project.nodes ?? []) {
    if (!seen.has(node.id)) {
      seen.add(node.id)
      out.push(node)
    }
  }
  return out
}

/** 构建全图每个节点的入边列表（含普通/分支 Choice 边与 explore 节点的自动返回边） */
export function buildIncomingMap(nodesOrProject: StoryNode[] | Pick<Project, 'nodes'>): Map<string, IncomingEdge[]> {
  const nodes = Array.isArray(nodesOrProject) ? nodesOrProject : (nodesOrProject.nodes ?? [])
  const nodeIds = new Set(nodes.map(n => n.id))
  const incoming = new Map<string, IncomingEdge[]>()
  for (const n of nodes) incoming.set(n.id, [])

  for (const node of nodes) {
    if (node.type === 'ending') continue
    for (const choice of node.choices ?? []) {
      const t = choice.targetNodeId
      if (t && nodeIds.has(t) && t !== node.id) {
        incoming.get(t)!.push({ fromNode: node, choice })
      }
    }
    if (node.type === 'explore' && node.exploreReturnNodeId && nodeIds.has(node.exploreReturnNodeId)) {
      incoming.get(node.exploreReturnNodeId)!.push({ fromNode: node, isExploreReturn: true })
    }
  }
  return incoming
}

/** 反向 BFS 求节点 nodeId 的全部上游祖先节点 id 集合（不含自身，环安全） */
export function computeAncestors(nodeId: string, incomingMap: Map<string, IncomingEdge[]>): Set<string> {
  const ancestors = new Set<string>()
  const queue: string[] = []
  for (const edge of incomingMap.get(nodeId) ?? []) {
    if (edge.fromNode.id !== nodeId) queue.push(edge.fromNode.id)
  }

  while (queue.length > 0) {
    const curr = queue.shift()!
    if (ancestors.has(curr) || curr === nodeId) continue
    ancestors.add(curr)
    for (const edge of incomingMap.get(curr) ?? []) {
      if (!ancestors.has(edge.fromNode.id) && edge.fromNode.id !== nodeId) {
        queue.push(edge.fromNode.id)
      }
    }
  }
  return ancestors
}

/**
 * 将待生成节点集切分为拓扑波次 StoryNode[][]：
 * - 同一波次内的节点彼此无前后依赖，可并发执行；
 * - 下一波次的节点必定在其所有波内前驱节点落库之后才启动，从而实时读取上游刚生成的末尾台词与 NodeContinuity；
 * - 若存在回环（如探索返回或循环分支），按剧本规范序打破回环，绝不死锁。
 */
export function computeTopologicalWaves(
  project: Pick<Project, 'chapters' | 'acts' | 'nodes'>,
  targetNodes: StoryNode[],
): StoryNode[][] {
  if (targetNodes.length === 0) return []
  const canonical = orderedProjectNodes(project)
  const rankOf = new Map(canonical.map((n, i) => [n.id, i]))
  const targetMap = new Map(targetNodes.map(n => [n.id, n]))

  // 仅统计目标子集内部的有向依赖；忽略 explore 返回主线的回边以免人为制造环
  const inDegree = new Map<string, number>()
  const dependents = new Map<string, Set<string>>()
  for (const n of targetNodes) {
    inDegree.set(n.id, 0)
    dependents.set(n.id, new Set())
  }

  for (const n of targetNodes) {
    if (n.type === 'ending') continue
    for (const c of n.choices ?? []) {
      const t = c.targetNodeId
      if (!t || t === n.id || !targetMap.has(t)) continue
      // 若目标在规范序上明显早于源节点且已形成反向回跳（常见于循环搜证），跳过回边防环
      const srcRank = rankOf.get(n.id) ?? 0
      const dstRank = rankOf.get(t) ?? 0
      if (dstRank < srcRank && n.type === 'explore') continue
      if (!dependents.get(n.id)!.has(t)) {
        dependents.get(n.id)!.add(t)
        inDegree.set(t, (inDegree.get(t) ?? 0) + 1)
      }
    }
  }

  const remaining = new Set(targetNodes.map(n => n.id))
  const waves: StoryNode[][] = []

  while (remaining.size > 0) {
    let readyIds = [...remaining].filter(id => (inDegree.get(id) ?? 0) <= 0)
    if (readyIds.length === 0) {
      // 存在真环：取规范序最靠前的一个节点破环
      const earliest = [...remaining].sort((a, b) => (rankOf.get(a) ?? 0) - (rankOf.get(b) ?? 0))[0]
      readyIds = [earliest]
    } else {
      readyIds.sort((a, b) => (rankOf.get(a) ?? 0) - (rankOf.get(b) ?? 0))
    }

    waves.push(readyIds.map(id => targetMap.get(id)!))
    for (const id of readyIds) {
      remaining.delete(id)
      for (const dep of dependents.get(id) ?? []) {
        inDegree.set(dep, (inDegree.get(dep) ?? 1) - 1)
      }
    }
  }

  return waves
}

/**
 * 自动抽取「序章可玩样片（Pilot Vertical Slice）」节点集（默认最多 6 个节点）：
 * 从开场节点出发做有界广度遍历，确保包含开场、首个关键抉择点、其直接分支路径（含可能的首个即死 BE 或汇合点），
 * 让编剧 2 分钟即可跑通并试玩一段完整闭环戏来锁定全剧文风标尺。
 */
export function selectPilotSliceNodes(
  project: Pick<Project, 'chapters' | 'acts' | 'nodes'>,
  maxNodes = 6,
): StoryNode[] {
  const ordered = orderedProjectNodes(project)
  if (ordered.length === 0 || maxNodes <= 0) return []
  const byId = new Map(ordered.map(n => [n.id, n]))
  const rankOf = new Map(ordered.map((n, i) => [n.id, i]))

  const start = ordered.find(n => n.type === 'start') ?? ordered[0]
  const picked: StoryNode[] = []
  const seen = new Set<string>()
  const queue: string[] = [start.id]

  while (queue.length > 0 && picked.length < maxNodes) {
    const id = queue.shift()!
    if (seen.has(id)) continue
    const node = byId.get(id)
    if (!node) continue
    seen.add(id)
    picked.push(node)

    if (node.type === 'ending') continue
    const nextIds = (node.choices ?? [])
      .map(c => c.targetNodeId)
      .filter((tid): tid is string => Boolean(tid) && byId.has(tid) && !seen.has(tid))
    for (const tid of nextIds) queue.push(tid)
  }

  // 若分支尚未连接（仅完成了节点结构但还没接好边），按规范序补足前 maxNodes 个节点
  if (picked.length < Math.min(maxNodes, ordered.length) && picked.length <= 1) {
    for (const n of ordered) {
      if (picked.length >= maxNodes) break
      if (!seen.has(n.id)) {
        seen.add(n.id)
        picked.push(n)
      }
    }
  }

  return picked.sort((a, b) => (rankOf.get(a.id) ?? 0) - (rankOf.get(b.id) ?? 0))
}
