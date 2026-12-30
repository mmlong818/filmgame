// 影游运行时交互原语求值（Phase 2 纯函数模块，供预览播放器与 P3 蒙特卡洛仿真器共用）：
// 1. evaluateChoiceAvailability：处理条件求值、lockedHint 置灰锁提示、once 单次消耗过滤；
// 2. resolveTimeoutChoice：解析 choiceTimer 倒计时归零时的默认触发选项；
// 3. resolveEndingForNode：激活 Ending.cond / variableConditions / requiredChoiceIds 的运行时动态结局判定。
import type { Choice, ChoiceTimer, Ending, StoryNode, Variable } from '../types/project.ts'
import type { KeyOf } from './eval.ts'
import { evalCond, evalCondOrTrue } from './eval.ts'
import { choiceCond, endingCond, refKey } from './access.ts'
import { compareValues } from '../conditions.ts'

export interface EvaluatedChoice {
  choice: Choice
  /** true 表示条件未满足但因配置了 lockedHint 而保留置灰展示（禁止点击与快捷键触发） */
  locked: boolean
  lockedReason?: string
}

export function evaluateChoiceAvailability(opts: {
  node: StoryNode
  nodeMap: Map<string, StoryNode>
  variables: Variable[]
  varState: Record<string, string | number>
  usedChoiceIds: Iterable<string>
  keyOf?: KeyOf
}): {
  mainChoices: EvaluatedChoice[]
  exploreChoices: EvaluatedChoice[]
} {
  const { node, nodeMap, variables, varState, usedChoiceIds } = opts
  const keyOf: KeyOf = opts.keyOf ?? (ref => refKey(ref, variables))
  const used = usedChoiceIds instanceof Set ? usedChoiceIds : new Set(usedChoiceIds)

  const evaluated: EvaluatedChoice[] = []
  for (const c of node.choices ?? []) {
    if (!c.targetNodeId || !nodeMap.has(c.targetNodeId)) continue
    if (c.once && used.has(c.id)) continue

    const met = evalCondOrTrue(choiceCond(c, variables), varState, keyOf)
    if (met) {
      evaluated.push({ choice: c, locked: false })
    } else {
      const hint = (c.lockedHint ?? '').trim()
      if (hint) {
        evaluated.push({ choice: c, locked: true, lockedReason: hint })
      }
    }
  }

  evaluated.sort((a, b) => (a.choice.order ?? 0) - (b.choice.order ?? 0))

  const exploreChoices = evaluated.filter(item => nodeMap.get(item.choice.targetNodeId)?.type === 'explore')
  const mainChoices = evaluated.filter(item => nodeMap.get(item.choice.targetNodeId)?.type !== 'explore')
  return { mainChoices, exploreChoices }
}

/** 解析限时抉择归零时应自动触发的主线选项（仅在未锁定的可用主线选项中选择） */
export function resolveTimeoutChoice(
  mainChoices: EvaluatedChoice[],
  timer?: ChoiceTimer,
): Choice | null {
  const unlocked = mainChoices.filter(item => !item.locked).map(item => item.choice)
  if (unlocked.length === 0) return null
  if (timer?.defaultChoiceId) {
    const preferred = unlocked.find(c => c.id === timer.defaultChoiceId)
    if (preferred) return preferred
  }
  return unlocked[0]
}

export interface ResolvedEndingResult {
  ending: Ending | null
  /** 是否满足该结局声明的全部运行时触发条件（无条件结局恒为 true） */
  conditionMet: boolean
}

function checkEndingRules(
  ending: Ending,
  variables: Variable[],
  varState: Record<string, string | number>,
  used: Set<string>,
  keyOf: KeyOf,
): { hasExplicitRule: boolean; met: boolean } {
  const ast = endingCond(ending, variables)
  const astResult = evalCond(ast, varState, keyOf) // null 表示空或纯自然语言描述
  const hasAstRule = astResult !== null

  const varConds = ending.variableConditions ?? []
  const hasVarConds = varConds.length > 0
  const varCondsMet = varConds.every(vc => {
    const slot = vc.variableId ?? keyOf({ name: vc.variableName })
    return compareValues(varState[slot], vc.operator, vc.value)
  })

  const reqChoices = (ending.requiredChoiceIds ?? []).filter(Boolean)
  const hasReqChoices = reqChoices.length > 0
  const reqChoicesMet = reqChoices.every(cid => used.has(cid))

  const hasExplicitRule = hasAstRule || hasVarConds || hasReqChoices
  if (!hasExplicitRule) return { hasExplicitRule: false, met: true }

  const met = (astResult ?? true) && varCondsMet && reqChoicesMet
  return { hasExplicitRule: true, met }
}

/**
 * 为结局节点动态解析当前变量与选择轨迹下命中的 Ending 定义：
 * 1. 优先命中带有显式条件（cond / variableConditions / requiredChoiceIds）且全部满足的结局（支持同节点多结局分流）；
 * 2. 其次命中绑定在该节点上的无条件兜底结局；
 * 3. 若该节点绑定的结局条件均未满足，仍返回首条定义并标记 conditionMet: false（玩家端不白屏，作者模式给出条件未满足诊断）。
 */
export function resolveEndingForNode(opts: {
  endings: Ending[]
  nodeId: string
  variables: Variable[]
  varState: Record<string, string | number>
  usedChoiceIds?: Iterable<string>
  keyOf?: KeyOf
}): ResolvedEndingResult {
  const { endings, nodeId, variables, varState, usedChoiceIds = [] } = opts
  const candidates = (endings ?? []).filter(e => e.nodeId === nodeId)
  if (candidates.length === 0) return { ending: null, conditionMet: true }

  const keyOf: KeyOf = opts.keyOf ?? (ref => refKey(ref, variables))
  const used = usedChoiceIds instanceof Set ? usedChoiceIds : new Set(usedChoiceIds)

  const checked = candidates.map(ending => ({
    ending,
    ...checkEndingRules(ending, variables, varState, used, keyOf),
  }))

  const specificHit = checked.find(c => c.hasExplicitRule && c.met)
  if (specificHit) return { ending: specificHit.ending, conditionMet: true }

  const fallbackHit = checked.find(c => !c.hasExplicitRule && c.met)
  if (fallbackHit) return { ending: fallbackHit.ending, conditionMet: true }

  return { ending: checked[0].ending, conditionMet: false }
}
