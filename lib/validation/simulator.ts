// 10,000 次多策略蒙特卡洛试玩仿真器（Phase 3）：
// - 预编译变量槽位与条件/效果 AST 为整数下标数组，10,000 次完整跑图耗时 ~10-30ms；
// - 四类虚拟玩家策略（随机直觉 / 全搜证解谜 / 谨慎求生 / 激进速通）各占 25%，采用确定性 xorshift32 种子保证重放稳定；
// - 精确捕捉静态累加界（numericBounds）漏判的「互斥分支真状态死锁」、中途无出口软锁、前期即死折损峰值，
//   并采集玩家抵达每个门控节点时的真实变量分位数（P50 / P90 / Max），自动生成可一键应用的阈值调优建议。
import type {
  Project,
  StoryNode,
  Ending,
  Variable,
  SimulationReport,
  EndingSimStat,
  ChapterSimStat,
  GateRecommendation,
} from '../types/project.ts'
import type { CondNode, EffectItem, VarRef } from '../refs/types.ts'
import { choiceCond, choiceEffects, endingCond, refKey, refLabel } from '../refs/access.ts'
import { printCond } from '../refs/print.ts'
import { compareValues } from '../conditions.ts'
import { orderedProjectNodes } from '../continuity/topology.ts'

export interface SimulationOptions {
  runs?: number
  seed?: number
}

// ─── 预编译整数槽位 AST（消除万次循环内一切字符串哈希查找） ─────────────

type FastCond =
  | { k: 'cmp'; slot: number; op: '>=' | '<=' | '==' | '!=' | '>' | '<'; val: string | number }
  | { k: 'and'; parts: FastCond[] }
  | { k: 'or'; parts: FastCond[] }

interface FastEffect {
  slot: number
  kind: 'inc' | 'dec' | 'set'
  val: string | number
}

interface CompiledChoice {
  choiceIdx: number
  id: string
  label: string
  targetNodeIdx: number
  isExploreTarget: boolean
  leadsToBadEnding: boolean
  onceBit: number // -1 表示非跟踪项
  cond: FastCond | null
  origCond: CondNode | null
  rawConditions: string
  effects: FastEffect[]
  hasPositiveEffect: boolean
  weightRank: number
}

interface CompiledEnding {
  endingIdx: number
  id: string
  nodeId: string
  title: string
  type: 'good' | 'bad' | 'neutral' | 'secret'
  hasExplicitRule: boolean
  cond: FastCond | null
  origCond: CondNode | null
  rawConditions: string
  varConds: { slot: number; op: '>=' | '<=' | '==' | '!=' | '>' | '<'; val: string | number }[]
  reqChoiceBits: number[]
}

interface CompiledNode {
  idx: number
  id: string
  title: string
  type: StoryNode['type']
  chapterIdx: number
  isEarlyStage: boolean
  exploreReturnIdx: number
  hasGraphExit: boolean
  choices: CompiledChoice[]
  endings: CompiledEnding[]
  trackedSlots: number[]
}

function evalFastCond(c: FastCond | null, state: (string | number)[]): boolean {
  if (!c) return true
  if (c.k === 'cmp') return compareValues(state[c.slot], c.op, c.val)
  if (c.k === 'and') {
    for (let i = 0; i < c.parts.length; i++) if (!evalFastCond(c.parts[i], state)) return false
    return true
  }
  for (let i = 0; i < c.parts.length; i++) if (evalFastCond(c.parts[i], state)) return true
  return false
}

function applyFastEffects(state: (string | number)[], effects: FastEffect[]): void {
  for (let i = 0; i < effects.length; i++) {
    const e = effects[i]
    if (e.kind === 'set') {
      state[e.slot] = e.val
    } else {
      const cur = typeof state[e.slot] === 'number' ? (state[e.slot] as number) : Number(state[e.slot]) || 0
      state[e.slot] = e.kind === 'inc' ? cur + (e.val as number) : cur - (e.val as number)
    }
  }
}

function compileCond(node: CondNode | null, slotOf: (ref: VarRef) => number): FastCond | null {
  if (!node || node.k === 'raw') return null
  if (node.k === 'cmp') {
    return { k: 'cmp', slot: slotOf(node.ref), op: node.op, val: node.value }
  }
  const parts = node.parts.map(p => compileCond(p, slotOf)).filter((p): p is FastCond => p !== null)
  if (parts.length === 0) return null
  if (parts.length === 1) return parts[0]
  return { k: node.k, parts }
}

function collectNumericSlots(c: FastCond | null, out: Set<number>): void {
  if (!c) return
  if (c.k === 'cmp') {
    if (typeof c.val === 'number' || !isNaN(Number(c.val))) out.add(c.slot)
    return
  }
  for (const p of c.parts) collectNumericSlots(p, out)
}

interface NumericCmpLeaf {
  ref: VarRef
  slot: number
  op: '>=' | '<=' | '==' | '!=' | '>' | '<'
  numVal: number
}

function extractNumericLeaves(
  node: CondNode | null,
  slotOf: (ref: VarRef) => number,
  out: NumericCmpLeaf[] = [],
): NumericCmpLeaf[] {
  if (!node || node.k === 'raw') return out
  if (node.k === 'cmp') {
    const num = Number(node.value)
    if (!isNaN(num)) out.push({ ref: node.ref, slot: slotOf(node.ref), op: node.op, numVal: num })
    return out
  }
  if (node.k === 'and') node.parts.forEach(p => extractNumericLeaves(p, slotOf, out))
  return out
}

function replaceLeafThreshold(
  node: CondNode,
  targetSlot: number,
  newOp: '>=' | '<=' | '==' | '!=' | '>' | '<',
  newVal: number,
  slotOf: (ref: VarRef) => number,
): CondNode {
  if (node.k === 'cmp' && slotOf(node.ref) === targetSlot) {
    return { ...node, op: newOp, value: newVal }
  }
  if (node.k === 'and' || node.k === 'or') {
    return {
      ...node,
      parts: node.parts.map(p => replaceLeafThreshold(p, targetSlot, newOp, newVal, slotOf)),
    }
  }
  return node
}

function quantile(sorted: Float64Array, q: number): number {
  if (sorted.length === 0) return 0
  const pos = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * q)))
  return sorted[pos]
}

// ─── 主入口：运行蒙特卡洛试玩仿真 ─────────────────────────────────────────

export function runMonteCarloSimulation(
  project: Project,
  opts: SimulationOptions = {},
): SimulationReport {
  const t0 = performance.now()
  const totalRuns = Math.max(100, opts.runs ?? 10000)
  const ordered = orderedProjectNodes(project)
  const variables = project.variables ?? []

  if (ordered.length === 0) {
    return {
      totalRuns: 0,
      elapsedMs: 0,
      completedRuns: 0,
      completionRate: 0,
      earlyBadEndingRuns: 0,
      earlyBadEndingRate: 0,
      softLockedRuns: 0,
      softLockRate: 0,
      loopTimeoutRuns: 0,
      endingStats: [],
      chapterFunnel: [],
      softLockNodes: [],
      gateRecommendations: [],
      choiceTriggerRates: {},
    }
  }

  // 1. 变量槽位编译
  const slotMap = new Map<string, number>()
  const slotName: string[] = []
  const baseState: (string | number)[] = []

  for (const v of variables) {
    const idx = baseState.length
    slotMap.set(v.id, idx)
    slotName.push(v.name)
    const num = Number(v.defaultValue)
    baseState.push(!isNaN(num) && String(v.defaultValue ?? '').trim() !== '' ? num : (v.defaultValue ?? 0))
  }

  const slotOf = (ref: VarRef): number => {
    const key = refKey(ref, variables)
    const existing = slotMap.get(key)
    if (existing !== undefined) return existing
    const idx = baseState.length
    slotMap.set(key, idx)
    slotName.push(refLabel(ref, variables))
    baseState.push(0)
    return idx
  }

  // 2. 章节与节点索引映射
  const sortedChapters = [...(project.chapters ?? [])].sort((a, b) => a.order - b.order)
  const chapterIdxById = new Map(sortedChapters.map((c, i) => [c.id, i]))
  const actById = new Map((project.acts ?? []).map(a => [a.id, a]))
  const nodeChapterIdx = new Map<string, number>()
  for (const act of project.acts ?? []) {
    const cIdx = chapterIdxById.get(act.chapterId) ?? -1
    for (const nid of act.nodeIds ?? []) nodeChapterIdx.set(nid, cIdx)
  }

  const nodeIdxById = new Map(ordered.map((n, i) => [n.id, i]))
  const startNode = ordered.find(n => n.type === 'start') ?? ordered[0]
  const startIdx = nodeIdxById.get(startNode.id) ?? 0

  // 3. 跟踪 once 与 requiredChoiceIds 的位图编号
  const trackedChoiceBit = new Map<string, number>()
  let nextBit = 0
  const ensureChoiceBit = (cid: string): number => {
    const got = trackedChoiceBit.get(cid)
    if (got !== undefined) return got
    const b = nextBit++
    trackedChoiceBit.set(cid, b)
    return b
  }
  for (const n of ordered) {
    for (const c of n.choices ?? []) {
      if (c.once) ensureChoiceBit(c.id)
    }
  }
  for (const e of project.endings ?? []) {
    for (const cid of e.requiredChoiceIds ?? []) {
      if (cid) ensureChoiceBit(cid)
    }
  }

  // 4. 结局定义编译（并为缺少 Ending 记录的孤立结局节点建虚拟统计槽）
  const compiledEndingsAll: CompiledEnding[] = []
  const endingsByNodeId = new Map<string, CompiledEnding[]>()
  const badEndingNodeIds = new Set<string>()

  for (const e of project.endings ?? []) {
    if (!nodeIdxById.has(e.nodeId)) continue
    const origCond = endingCond(e, variables)
    const fastCond = compileCond(origCond, slotOf)
    const varConds = (e.variableConditions ?? []).map(vc => ({
      slot: vc.variableId && slotMap.has(vc.variableId) ? slotMap.get(vc.variableId)! : slotOf({ name: vc.variableName }),
      op: vc.operator,
      val: vc.value,
    }))
    const reqChoiceBits = (e.requiredChoiceIds ?? []).filter(Boolean).map(ensureChoiceBit)
    const hasExplicitRule = fastCond !== null || varConds.length > 0 || reqChoiceBits.length > 0
    const ce: CompiledEnding = {
      endingIdx: compiledEndingsAll.length,
      id: e.id,
      nodeId: e.nodeId,
      title: e.title || '未命名结局',
      type: e.type,
      hasExplicitRule,
      cond: fastCond,
      origCond,
      rawConditions: e.conditions ?? '',
      varConds,
      reqChoiceBits,
    }
    compiledEndingsAll.push(ce)
    const arr = endingsByNodeId.get(e.nodeId) ?? []
    arr.push(ce)
    endingsByNodeId.set(e.nodeId, arr)
  }

  for (const n of ordered) {
    if (n.type !== 'ending') continue
    const defs = endingsByNodeId.get(n.id)
    if (!defs || defs.length === 0) {
      // 未绑定 Ending 定义的结局节点（常见于中途即死小结局）：按章节位置推断默认类别以便统计覆盖
      const cIdx = nodeChapterIdx.get(n.id) ?? (actById.get(n.actId) ? (chapterIdxById.get(actById.get(n.actId)!.chapterId) ?? -1) : -1)
      const inferredBad = sortedChapters.length >= 2 && cIdx >= 0 && cIdx < sortedChapters.length - 1
      const ce: CompiledEnding = {
        endingIdx: compiledEndingsAll.length,
        id: `node:${n.id}`,
        nodeId: n.id,
        title: n.title || '未登记结局节点',
        type: inferredBad ? 'bad' : 'neutral',
        hasExplicitRule: false,
        cond: null,
        origCond: null,
        rawConditions: '',
        varConds: [],
        reqChoiceBits: [],
      }
      compiledEndingsAll.push(ce)
      endingsByNodeId.set(n.id, [ce])
    }
    const finalDefs = endingsByNodeId.get(n.id)!
    if (finalDefs.every(d => d.type === 'bad')) badEndingNodeIds.add(n.id)
  }

  // 5. 节点与选项编译
  const allCompiledChoices: CompiledChoice[] = []
  const choiceOwnerNodeIdx: number[] = []

  const compiledNodes: CompiledNode[] = ordered.map((n, idx) => {
    const cIdx =
      nodeChapterIdx.get(n.id) ??
      (actById.get(n.actId) ? (chapterIdxById.get(actById.get(n.actId)!.chapterId) ?? -1) : -1)
    const progressRatio = ordered.length > 1 ? idx / (ordered.length - 1) : 0
    const isEarlyStage =
      sortedChapters.length >= 2
        ? cIdx === 0
        : ordered.length >= 6 && progressRatio <= 0.4

    const exploreReturnIdx =
      n.type === 'explore' && n.exploreReturnNodeId && nodeIdxById.has(n.exploreReturnNodeId)
        ? nodeIdxById.get(n.exploreReturnNodeId)!
        : -1

    const trackedSlotSet = new Set<number>()
    const nodeEndings = endingsByNodeId.get(n.id) ?? []
    for (const ce of nodeEndings) {
      collectNumericSlots(ce.cond, trackedSlotSet)
      for (const vc of ce.varConds) trackedSlotSet.add(vc.slot)
    }

    const validChoices: CompiledChoice[] = []
    for (const c of n.choices ?? []) {
      if (!c.targetNodeId || !nodeIdxById.has(c.targetNodeId)) continue
      const targetIdx = nodeIdxById.get(c.targetNodeId)!
      const targetNode = ordered[targetIdx]
      const origCond = choiceCond(c, variables)
      const fastCond = compileCond(origCond, slotOf)
      collectNumericSlots(fastCond, trackedSlotSet)

      const rawEffs = choiceEffects(c, variables)
      const fastEffs: FastEffect[] = []
      let hasPos = false
      for (const it of rawEffs) {
        if (it.k !== 'eff') continue
        fastEffs.push({ slot: slotOf(it.ref), kind: it.kind, val: it.value })
        if (it.kind === 'inc' && Number(it.value) > 0) hasPos = true
      }

      const cc: CompiledChoice = {
        choiceIdx: allCompiledChoices.length,
        id: c.id,
        label: c.text || '（无文字选项）',
        targetNodeIdx: targetIdx,
        isExploreTarget: targetNode.type === 'explore',
        leadsToBadEnding: badEndingNodeIds.has(targetNode.id),
        onceBit: c.once ? ensureChoiceBit(c.id) : -1,
        cond: fastCond,
        origCond,
        rawConditions: c.conditions ?? '',
        effects: fastEffs,
        hasPositiveEffect: hasPos,
        weightRank: c.choiceWeight === 'critical' ? 2 : c.choiceWeight === 'heavy' ? 1 : 0,
      }
      allCompiledChoices.push(cc)
      choiceOwnerNodeIdx.push(idx)
      validChoices.push(cc)
    }

    return {
      idx,
      id: n.id,
      title: n.title || '未命名节点',
      type: n.type,
      chapterIdx: cIdx,
      isEarlyStage,
      exploreReturnIdx,
      hasGraphExit: validChoices.length > 0 || exploreReturnIdx >= 0,
      choices: validChoices,
      endings: nodeEndings,
      trackedSlots: [...trackedSlotSet],
    }
  })

  // 6. 统计容器初始化
  const nodeVisits = new Uint32Array(compiledNodes.length)
  const softLockHits = new Uint32Array(compiledNodes.length)
  const choiceUnlockOpportunities = new Uint32Array(allCompiledChoices.length)
  const choiceTriggers = new Uint32Array(allCompiledChoices.length)
  const endingHits = new Uint32Array(compiledEndingsAll.length)
  const endingUnmetHits = new Uint32Array(compiledEndingsAll.length)
  const chapterEntered = new Uint32Array(sortedChapters.length)
  const chapterBadDrops = new Uint32Array(sortedChapters.length)

  // (nodeIdx * slotCount + slot) -> 采样与极值
  const slotCount = baseState.length
  const MAX_SAMPLES = 1000
  interface ArrivalDist {
    count: number
    min: number
    max: number
    samples: number[]
  }
  const arrivalDists = new Map<number, ArrivalDist>()
  for (const cn of compiledNodes) {
    for (const s of cn.trackedSlots) {
      arrivalDists.set(cn.idx * slotCount + s, { count: 0, min: Infinity, max: -Infinity, samples: [] })
    }
  }

  // 确定性 xorshift32 PRNG
  let rngState = (opts.seed ?? 0x20261230) >>> 0
  if (rngState === 0) rngState = 123456789
  const nextRand = (): number => {
    let x = rngState
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    rngState = x >>> 0
    return rngState / 4294967296
  }

  const maxSteps = Math.max(60, compiledNodes.length * 3)
  let completedRuns = 0
  let earlyBadEndingRuns = 0
  let softLockedRuns = 0
  let loopTimeoutRuns = 0

  const usedBits = new Uint8Array(Math.max(1, nextBit))
  const visitedExploreNodes = new Uint8Array(compiledNodes.length)
  const chapterSeenInRun = new Uint8Array(Math.max(1, sortedChapters.length))
  const availMain: CompiledChoice[] = []
  const availExplore: CompiledChoice[] = []

  // 7. 10,000 次热循环
  for (let run = 0; run < totalRuns; run++) {
    // 0: uniform, 1: explorer (搜证解谜优先), 2: cautious (规避即死 + 攒正向变量), 3: speedrunner (不搜证激进)
    const strategy = run & 3
    const state = baseState.slice()
    usedBits.fill(0)
    visitedExploreNodes.fill(0)
    if (sortedChapters.length > 0) chapterSeenInRun.fill(0)

    let currIdx = startIdx
    let steps = 0

    while (steps < maxSteps) {
      steps++
      const cn = compiledNodes[currIdx]
      nodeVisits[currIdx]++

      if (cn.chapterIdx >= 0 && chapterSeenInRun[cn.chapterIdx] === 0) {
        chapterSeenInRun[cn.chapterIdx] = 1
        chapterEntered[cn.chapterIdx]++
      }

      if (cn.trackedSlots.length > 0) {
        for (let i = 0; i < cn.trackedSlots.length; i++) {
          const s = cn.trackedSlots[i]
          const numVal = typeof state[s] === 'number' ? (state[s] as number) : Number(state[s]) || 0
          const dist = arrivalDists.get(currIdx * slotCount + s)!
          dist.count++
          if (numVal < dist.min) dist.min = numVal
          if (numVal > dist.max) dist.max = numVal
          if (dist.samples.length < MAX_SAMPLES) {
            dist.samples.push(numVal)
          } else if ((dist.count & 7) === 0) {
            dist.samples[Math.floor(nextRand() * MAX_SAMPLES)] = numVal
          }
        }
      }

      // 到达结局节点
      if (cn.type === 'ending') {
        completedRuns++
        let matched: CompiledEnding | null = null
        let fallback: CompiledEnding | null = null
        for (let i = 0; i < cn.endings.length; i++) {
          const ce = cn.endings[i]
          if (!ce.hasExplicitRule) {
            if (!fallback) fallback = ce
            continue
          }
          if (!evalFastCond(ce.cond, state)) continue
          let vcOk = true
          for (let j = 0; j < ce.varConds.length; j++) {
            const vc = ce.varConds[j]
            if (!compareValues(state[vc.slot], vc.op, vc.val)) {
              vcOk = false
              break
            }
          }
          if (!vcOk) continue
          let reqOk = true
          for (let j = 0; j < ce.reqChoiceBits.length; j++) {
            if (usedBits[ce.reqChoiceBits[j]] === 0) {
              reqOk = false
              break
            }
          }
          if (reqOk) {
            matched = ce
            break
          }
        }

        const chosenEnding = matched ?? fallback
        if (chosenEnding) {
          endingHits[chosenEnding.endingIdx]++
          if (chosenEnding.type === 'bad') {
            if (cn.chapterIdx >= 0) chapterBadDrops[cn.chapterIdx]++
            if (cn.isEarlyStage) earlyBadEndingRuns++
          }
        } else if (cn.endings.length > 0) {
          // 抵达结局节点但该节点所有带条件结局都未满足
          endingUnmetHits[cn.endings[0].endingIdx]++
        }
        break
      }

      // 探索节点自动返回主线
      if (cn.type === 'explore' && cn.choices.length === 0) {
        visitedExploreNodes[currIdx] = 1
        if (cn.exploreReturnIdx >= 0) {
          currIdx = cn.exploreReturnIdx
          continue
        }
        break
      }

      // 筛选当前可用选项
      availMain.length = 0
      availExplore.length = 0
      for (let i = 0; i < cn.choices.length; i++) {
        const cc = cn.choices[i]
        if (cc.onceBit >= 0 && usedBits[cc.onceBit] === 1) continue
        if (evalFastCond(cc.cond, state)) {
          choiceUnlockOpportunities[cc.choiceIdx]++
          if (cc.isExploreTarget) {
            // 同一轮试玩对非 once 探索旁支最多访问一次，避免无意义的无限原地刷旁支
            if (visitedExploreNodes[cc.targetNodeIdx] === 0) availExplore.push(cc)
          } else {
            availMain.push(cc)
          }
        }
      }

      if (availMain.length === 0 && availExplore.length === 0) {
        if (cn.hasGraphExit) {
          softLockedRuns++
          softLockHits[currIdx]++
        }
        break
      }

      // 按虚拟玩家人格选边
      let picked: CompiledChoice | null = null
      if (strategy === 1 && availExplore.length > 0) {
        // explorer：必先搜遍当前可进的探索支线
        picked = availExplore[Math.floor(nextRand() * availExplore.length)]
      } else if (strategy === 0 && availExplore.length > 0 && nextRand() < 0.5) {
        picked = availExplore[Math.floor(nextRand() * availExplore.length)]
      } else if (availMain.length === 0) {
        picked = availExplore[Math.floor(nextRand() * availExplore.length)]
      } else if (strategy === 1) {
        // explorer 主线：偏好有条件解锁的高阶选项或正向变量选项
        const gated = availMain.filter(c => c.cond !== null)
        const pool = gated.length > 0 && nextRand() < 0.75 ? gated : availMain
        picked = pool[Math.floor(nextRand() * pool.length)]
      } else if (strategy === 2) {
        // cautious：规避即死选项并偏好正向变量增益
        const safe = availMain.filter(c => !c.leadsToBadEnding)
        const basePool = safe.length > 0 ? safe : availMain
        const pos = basePool.filter(c => c.hasPositiveEffect)
        const pool = pos.length > 0 && nextRand() < 0.7 ? pos : basePool
        picked = pool[Math.floor(nextRand() * pool.length)]
      } else if (strategy === 3) {
        // speedrunner：不进探索，偏爱重冲突抉择
        const heavy = availMain.filter(c => c.weightRank > 0)
        const pool = heavy.length > 0 && nextRand() < 0.65 ? heavy : availMain
        picked = pool[Math.floor(nextRand() * pool.length)]
      } else {
        picked = availMain[Math.floor(nextRand() * availMain.length)]
      }

      choiceTriggers[picked.choiceIdx]++
      if (picked.onceBit >= 0) usedBits[picked.onceBit] = 1
      if (picked.effects.length > 0) applyFastEffects(state, picked.effects)
      currIdx = picked.targetNodeIdx
    }

    if (steps >= maxSteps) loopTimeoutRuns++
  }

  // 8. 汇总结局、章节漏斗、软锁节点与门控阈值调优建议
  const endingStats: EndingSimStat[] = compiledEndingsAll.map(ce => ({
    endingId: ce.id,
    nodeId: ce.nodeId,
    title: ce.title,
    type: ce.type,
    hits: endingHits[ce.endingIdx],
    rate: endingHits[ce.endingIdx] / totalRuns,
    ...(endingUnmetHits[ce.endingIdx] > 0 ? { unmetConditionHits: endingUnmetHits[ce.endingIdx] } : {}),
  }))

  const chapterFunnel: ChapterSimStat[] = sortedChapters.map((ch, i) => {
    const entered = chapterEntered[i]
    const drops = chapterBadDrops[i]
    return {
      chapterId: ch.id,
      title: ch.title,
      enteredRuns: entered,
      enterRate: entered / totalRuns,
      badEndingDrops: drops,
      dropRate: entered > 0 ? drops / entered : 0,
    }
  })

  const softLockNodes = compiledNodes
    .filter(cn => softLockHits[cn.idx] > 0)
    .map(cn => ({
      nodeId: cn.id,
      title: cn.title,
      hits: softLockHits[cn.idx],
      rate: softLockHits[cn.idx] / totalRuns,
    }))
    .sort((a, b) => b.hits - a.hits)

  const choiceTriggerRates: Record<string, number> = {}
  for (const cc of allCompiledChoices) {
    const ownerVisits = nodeVisits[choiceOwnerNodeIdx[cc.choiceIdx]]
    choiceTriggerRates[cc.id] = ownerVisits > 0 ? choiceTriggers[cc.choiceIdx] / ownerVisits : 0
  }

  // 生成门控变量分位数与阈值调优建议（针对到达次数 >= 20 但解锁率 < 3% 或 0% 的数值门控）
  const gateRecommendations: GateRecommendation[] = []
  const varNameForCond = (ref: VarRef) => refLabel(ref, variables)

  function inspectNumericGate(params: {
    targetType: 'choice' | 'ending'
    targetId: string
    nodeIdx: number
    nodeId: string
    nodeTitle: string
    label: string
    origCond: CondNode | null
    rawConditions: string
    arrivalCount: number
    unlockCount: number
  }) {
    const {
      targetType, targetId, nodeIdx, nodeId, nodeTitle, label,
      origCond, rawConditions, arrivalCount, unlockCount,
    } = params
    if (!origCond || arrivalCount < 20) return
    const unlockRate = unlockCount / arrivalCount
    if (unlockRate >= 0.03) return

    const leaves = extractNumericLeaves(origCond, slotOf)
    for (const leaf of leaves) {
      const dist = arrivalDists.get(nodeIdx * slotCount + leaf.slot)
      if (!dist || dist.count === 0) continue
      const sorted = Float64Array.from(dist.samples).sort()
      const p50 = quantile(sorted, 0.5)
      const p90 = quantile(sorted, 0.9)
      const maxObs = dist.max
      const minObs = dist.min
      const vName = slotName[leaf.slot] || leaf.ref.name

      let suggestedConditions: string | undefined
      let reason = ''

      if ((leaf.op === '>=' || leaf.op === '>') && (leaf.op === '>=' ? leaf.numVal > maxObs : leaf.numVal >= maxObs)) {
        const baseDefault = typeof baseState[leaf.slot] === 'number' ? (baseState[leaf.slot] as number) : Number(baseState[leaf.slot]) || 0
        if (maxObs > baseDefault) {
          const tunedVal = p90 > baseDefault ? p90 : maxObs
          const patchedAst = replaceLeafThreshold(origCond, leaf.slot, '>=', tunedVal, slotOf)
          suggestedConditions = printCond(patchedAst, varNameForCond)
          reason = `${arrivalCount} 次到达中解锁率 0%：玩家抵达此处时 ${vName} 实测峰值仅 ${maxObs}（P90=${p90}，P50=${p50}），低于门控 ${leaf.op} ${leaf.numVal}（常由上游互斥分支无法同时累加导致）。建议调为 ${vName} >= ${tunedVal}`
        } else {
          reason = `${arrivalCount} 次到达中解锁率 0%：玩家抵达此处时 ${vName} 恒为 ${maxObs}（上游可达路径未对该变量产生有效正向增益）`
        }
      } else if ((leaf.op === '<=' || leaf.op === '<') && (leaf.op === '<=' ? leaf.numVal < minObs : leaf.numVal <= minObs)) {
        const patchedAst = replaceLeafThreshold(origCond, leaf.slot, '<=', minObs, slotOf)
        suggestedConditions = printCond(patchedAst, varNameForCond)
        reason = `${arrivalCount} 次到达中解锁率 0%：玩家抵达此处时 ${vName} 实测最低为 ${minObs}（P50=${p50}），高于门控上限 ${leaf.op} ${leaf.numVal}。建议调为 ${vName} <= ${minObs}`
      } else if (unlockRate === 0) {
        reason = `${arrivalCount} 次到达中从未满足复合条件「${rawConditions}」（${vName} 到达分布：最小=${minObs}，P50=${p50}，P90=${p90}，最大=${maxObs}）`
      } else {
        // 极低解锁率 (0 < rate < 3%)
        if ((leaf.op === '>=' || leaf.op === '>') && p90 < leaf.numVal && p90 > (Number(baseState[leaf.slot]) || 0)) {
          const patchedAst = replaceLeafThreshold(origCond, leaf.slot, '>=', p90, slotOf)
          suggestedConditions = printCond(patchedAst, varNameForCond)
        }
        reason = `门控过于严苛（解锁率仅 ${(unlockRate * 100).toFixed(1)}%）：玩家抵达时 ${vName} 的 P90=${p90}、峰值=${maxObs}`
      }

      gateRecommendations.push({
        targetType,
        targetId,
        nodeId,
        nodeTitle,
        label,
        variableName: vName,
        operator: leaf.op,
        requiredValue: leaf.numVal,
        arrivalCount,
        unlockCount,
        unlockRate,
        p50,
        p90,
        maxObserved: maxObs,
        minObserved: minObs,
        currentConditions: rawConditions,
        ...(suggestedConditions && suggestedConditions !== rawConditions ? { suggestedConditions } : {}),
        reason,
      })
      break
    }
  }

  for (const cc of allCompiledChoices) {
    if (!cc.origCond) continue
    const ownerIdx = choiceOwnerNodeIdx[cc.choiceIdx]
    const cn = compiledNodes[ownerIdx]
    inspectNumericGate({
      targetType: 'choice',
      targetId: cc.id,
      nodeIdx: ownerIdx,
      nodeId: cn.id,
      nodeTitle: cn.title,
      label: `选项「${cc.label}」`,
      origCond: cc.origCond,
      rawConditions: cc.rawConditions,
      arrivalCount: nodeVisits[ownerIdx],
      unlockCount: choiceUnlockOpportunities[cc.choiceIdx],
    })
  }

  for (const ce of compiledEndingsAll) {
    if (!ce.origCond) continue
    const ownerIdx = nodeIdxById.get(ce.nodeId)
    if (ownerIdx === undefined) continue
    const cn = compiledNodes[ownerIdx]
    inspectNumericGate({
      targetType: 'ending',
      targetId: ce.id,
      nodeIdx: ownerIdx,
      nodeId: cn.id,
      nodeTitle: cn.title,
      label: `结局「${ce.title}」`,
      origCond: ce.origCond,
      rawConditions: ce.rawConditions,
      arrivalCount: nodeVisits[ownerIdx],
      unlockCount: endingHits[ce.endingIdx],
    })
  }

  const elapsedMs = Math.round((performance.now() - t0) * 10) / 10

  return {
    totalRuns,
    elapsedMs,
    completedRuns,
    completionRate: completedRuns / totalRuns,
    earlyBadEndingRuns,
    earlyBadEndingRate: earlyBadEndingRuns / totalRuns,
    softLockedRuns,
    softLockRate: softLockedRuns / totalRuns,
    loopTimeoutRuns,
    endingStats,
    chapterFunnel,
    softLockNodes,
    gateRecommendations,
    choiceTriggerRates,
  }
}
