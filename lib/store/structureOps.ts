// 结构树（章 / 幕 / 节点 / 画布连线 / 节拍分叉）增删改的纯函数模块，供 projectStore 与 node:test 共用。
import { nanoid } from 'nanoid'
import type { Project, StoryNode, NodeType, Choice, Ending } from '../types/project.ts'
import { deriveBeatsFromNode, projectDialogueFromBeats, summarizeActionDescFromBeats } from '../refs/beats.ts'
import { bindNodeRefs, newBindReport } from '../refs/bind.ts'

/** 删除一批节点并清理牵连：其他节点指向它们的 choices、acts.nodeIds、绑定在其上的 endings */
export function removeNodes(p: Project, ids: Set<string>): Pick<Project, 'nodes' | 'acts' | 'endings'> {
  return {
    nodes: p.nodes
      .filter(n => !ids.has(n.id))
      .map(n => ({
        ...n,
        choices: n.choices.filter(c => !ids.has(c.targetNodeId)),
        ...(n.exploreReturnNodeId && ids.has(n.exploreReturnNodeId) ? { exploreReturnNodeId: undefined } : {}),
      })),
    acts: p.acts.map(a => ({ ...a, nodeIds: a.nodeIds.filter(id => !ids.has(id)) })),
    endings: p.endings.filter(e => !ids.has(e.nodeId)),
  }
}

/** 同级列表按 order 排好后把 id 与相邻项换位，返回全体新 order（按下标重编，顺带修掉重复 order）；越界返回 null */
export function swapOrder(siblings: { id: string; order: number }[], id: string, dir: -1 | 1): Map<string, number> | null {
  const sorted = [...siblings].sort((a, b) => a.order - b.order)
  const i = sorted.findIndex(x => x.id === id)
  const j = i + dir
  if (i < 0 || j < 0 || j >= sorted.length) return null
  ;[sorted[i], sorted[j]] = [sorted[j], sorted[i]]
  return new Map(sorted.map((x, idx) => [x.id, idx]))
}

/**
 * 从节点第 splitRawBeatIndex 拍之后原地拆出新分支（「⑂ 从此处分叉」）：
 * - 原节点保留 0..splitRawBeatIndex 拍，升级为 branch（start 保持 start），挂两条新选项；
 * - 新建「（续）」节点承接剩余 splitRawBeatIndex+1..end 拍以及原节点的全部出边 choices；
 * - 新建「（新分支）」空白节点承接另一条路线，置于同一幕内紧随原节点之后。
 */
export function forkNodeAtBeatPure(
  project: Project,
  nodeId: string,
  splitRawBeatIndex: number,
): {
  nodes: StoryNode[]
  acts: Project['acts']
  continuationNodeId: string
  branchNodeId: string
} | null {
  const source = project.nodes.find(n => n.id === nodeId)
  if (!source || source.type === 'ending' || source.type === 'explore') return null

  const allBeats = deriveBeatsFromNode(source)
  if (splitRawBeatIndex < 0 || splitRawBeatIndex >= allBeats.length) return null

  const headBeats = allBeats.slice(0, splitRawBeatIndex + 1)
  const tailBeats = allBeats.slice(splitRawBeatIndex + 1)
  const contId = nanoid(8)
  const altId = nanoid(8)
  const baseTitle = source.title || '场景'

  const rawCont: StoryNode = {
    id: contId,
    actId: source.actId,
    title: `${baseTitle}（续）`,
    type: source.choices.length > 1 ? 'branch' : 'normal',
    order: source.order + 1,
    position: { x: source.position.x + 260, y: source.position.y },
    ...(source.positionManual ? { positionManual: true } : {}),
    emotionFunction: { ...source.emotionFunction },
    systemFunction: { ...source.systemFunction },
    ...(source.sceneHeader ? { sceneHeader: { ...source.sceneHeader } } : {}),
    sceneDesc: summarizeActionDescFromBeats(tailBeats),
    beats: tailBeats,
    dialogue: projectDialogueFromBeats(tailBeats),
    ...(source.castIds ? { castIds: [...source.castIds] } : {}),
    ...(source.continuity ? { continuity: { ...source.continuity } } : {}),
    ...(source.choiceTimer ? { choiceTimer: { ...source.choiceTimer } } : {}),
    choices: source.choices.map((c, idx) => ({ ...c, nodeId: contId, order: idx })),
    durationSeconds: Math.max(30, Math.round((source.durationSeconds || 60) / 2)),
    notes: source.notes,
  }

  const rawAlt: StoryNode = {
    id: altId,
    actId: source.actId,
    title: `${baseTitle}（新分支）`,
    type: 'normal',
    order: source.order + 2,
    position: { x: source.position.x + 260, y: source.position.y + 140 },
    ...(source.positionManual ? { positionManual: true } : {}),
    emotionFunction: {
      emotionIn: source.emotionFunction.emotionOut || source.emotionFunction.emotionIn || '',
      emotionOut: '',
      playerEmotion: '',
      tension: source.emotionFunction.tension,
    },
    systemFunction: { variablesRead: [], variablesWrite: [], requirements: '' },
    ...(source.sceneHeader ? { sceneHeader: { ...source.sceneHeader } } : {}),
    sceneDesc: '',
    dialogue: [],
    ...(source.castIds ? { castIds: [...source.castIds] } : {}),
    choices: [],
    durationSeconds: 60,
    notes: `自「${baseTitle}」第 ${splitRawBeatIndex + 1} 拍分叉出的新路线`,
  }

  const choiceToCont: Choice = {
    id: nanoid(8),
    nodeId: source.id,
    text: '顺沿原势推进',
    order: 0,
    targetNodeId: contId,
    conditions: '',
    variableEffects: '',
  }
  const choiceToAlt: Choice = {
    id: nanoid(8),
    nodeId: source.id,
    text: '打断 / 另择新路',
    order: 1,
    targetNodeId: altId,
    conditions: '',
    variableEffects: '',
  }

  const rawSource: StoryNode = {
    ...source,
    type: source.type === 'start' ? 'start' : 'branch',
    beats: headBeats,
    dialogue: projectDialogueFromBeats(headBeats),
    choiceTimer: undefined,
    continuity: undefined,
    choices: [choiceToCont, choiceToAlt],
  }

  const bind = (n: StoryNode) => bindNodeRefs(n, project.variables, project.characters, newBindReport())
  const boundSource = bind(rawSource)
  const boundCont = bind(rawCont)
  const boundAlt = bind(rawAlt)

  const acts = project.acts.map(a => {
    if (a.id !== source.actId) return a
    const idx = a.nodeIds.indexOf(source.id)
    const nextIds = [...a.nodeIds]
    if (idx >= 0) nextIds.splice(idx + 1, 0, contId, altId)
    else nextIds.push(contId, altId)
    return { ...a, nodeIds: nextIds }
  })

  const targetAct = acts.find(a => a.id === source.actId)
  const orderMap = new Map((targetAct?.nodeIds ?? []).map((id, i) => [id, i]))

  const nextNodes: StoryNode[] = []
  for (const n of project.nodes) {
    if (n.id === source.id) {
      nextNodes.push(
        { ...boundSource, order: orderMap.get(boundSource.id) ?? boundSource.order },
        { ...boundCont, order: orderMap.get(contId) ?? boundCont.order },
        { ...boundAlt, order: orderMap.get(altId) ?? boundAlt.order },
      )
    } else {
      nextNodes.push(orderMap.has(n.id) ? { ...n, order: orderMap.get(n.id)! } : n)
    }
  }

  return {
    nodes: nextNodes,
    acts,
    continuationNodeId: contId,
    branchNodeId: altId,
  }
}

export interface QuickCanvasNodeOpts {
  actId?: string
  type: NodeType
  title?: string
  position: { x: number; y: number }
  fromNodeId?: string
  choiceText?: string
  isBadEnding?: boolean
}

/** 画布右键直建节点（或从某节点一键拉出顺接节点 / 即死 Bad Ending） */
export function addQuickCanvasNodePure(
  project: Project,
  opts: QuickCanvasNodeOpts,
): {
  nodes: StoryNode[]
  acts: Project['acts']
  endings: Ending[]
  newNodeId: string
  newChoiceId: string | null
} | null {
  const fromNode = opts.fromNodeId ? project.nodes.find(n => n.id === opts.fromNodeId) : undefined
  const actId = fromNode?.actId ?? opts.actId ?? project.acts[0]?.id
  if (!actId) return null

  const effectiveType: NodeType = opts.isBadEnding ? 'ending' : opts.type
  const defaultTitle = opts.isBadEnding
    ? '即死结局（BE）'
    : effectiveType === 'branch'
    ? '新抉择点'
    : effectiveType === 'explore'
    ? '新探索点'
    : effectiveType === 'ending'
    ? '新结局'
    : effectiveType === 'merge'
    ? '新汇合点'
    : '新场景'

  const newNodeId = nanoid(8)
  const targetAct = project.acts.find(a => a.id === actId)
  const newNode: StoryNode = {
    id: newNodeId,
    actId,
    title: opts.title ?? defaultTitle,
    type: effectiveType,
    order: targetAct ? targetAct.nodeIds.length : project.nodes.length,
    position: { x: Math.round(opts.position.x), y: Math.round(opts.position.y) },
    positionManual: true,
    emotionFunction: { emotionIn: '', emotionOut: '', playerEmotion: '', tension: opts.isBadEnding ? 9 : 5 },
    systemFunction: { variablesRead: [], variablesWrite: [], requirements: '' },
    sceneDesc: '',
    dialogue: [],
    choices: [],
    durationSeconds: opts.isBadEnding ? 45 : 90,
    notes: '',
    ...(effectiveType === 'explore' && fromNode ? { exploreReturnNodeId: fromNode.id } : {}),
  }

  let newChoiceId: string | null = null
  const updatedExisting = project.nodes.map(n => {
    if (!fromNode || n.id !== fromNode.id || n.type === 'ending') return n
    if (n.type === 'explore') {
      return { ...n, exploreReturnNodeId: newNodeId }
    }
    newChoiceId = nanoid(8)
    const choice: Choice = {
      id: newChoiceId,
      nodeId: n.id,
      text:
        opts.choiceText ??
        (opts.isBadEnding
          ? '鲁莽抉择（触发即死 BE）'
          : effectiveType === 'explore'
          ? `查看${newNode.title}`
          : `前往${newNode.title}`),
      order: n.choices.length,
      targetNodeId: newNodeId,
      conditions: '',
      variableEffects: '',
      ...(opts.isBadEnding ? { choiceWeight: 'critical' as const } : {}),
    }
    const nextChoices = [...n.choices, choice]
    const distinctTargets = new Set(nextChoices.map(c => c.targetNodeId).filter(Boolean))
    const nextType: NodeType =
      n.type === 'normal' && distinctTargets.size >= 2 && effectiveType !== 'explore' ? 'branch' : n.type
    return { ...n, type: nextType, choices: nextChoices }
  })

  const acts = project.acts.map(a =>
    a.id === actId ? { ...a, nodeIds: [...a.nodeIds, newNodeId] } : a,
  )

  let endings = project.endings
  if (opts.isBadEnding) {
    endings = [
      ...project.endings,
      {
        id: nanoid(8),
        nodeId: newNodeId,
        title: newNode.title,
        type: 'bad',
        description: '关键抉择失误导致的提前退场结局',
        conditions: '',
        variableConditions: [],
        requiredChoiceIds: [],
        reachPath: fromNode ? `${fromNode.title} → ${newNode.title}` : newNode.title,
      },
    ]
  }

  return {
    nodes: [...updatedExisting, newNode],
    acts,
    endings,
    newNodeId,
    newChoiceId,
  }
}

/** 画布手柄拖拽连线（source → target）：普通节点新建 Choice，explore 节点设置 exploreReturnNodeId */
export function connectCanvasNodesPure(
  project: Project,
  sourceId: string,
  targetId: string,
): {
  nodes: StoryNode[]
  choiceId: string | null
} | null {
  if (!sourceId || !targetId || sourceId === targetId) return null
  const source = project.nodes.find(n => n.id === sourceId)
  const target = project.nodes.find(n => n.id === targetId)
  if (!source || !target || source.type === 'ending') return null

  if (source.type === 'explore') {
    return {
      nodes: project.nodes.map(n => (n.id === sourceId ? { ...n, exploreReturnNodeId: targetId } : n)),
      choiceId: null,
    }
  }

  const choiceId = nanoid(8)
  const newChoice: Choice = {
    id: choiceId,
    nodeId: sourceId,
    text: target.type === 'explore' ? `查看${target.title}` : (source.choices.length === 0 ? '继续' : `前往${target.title || '下一场'}`),
    order: source.choices.length,
    targetNodeId: targetId,
    conditions: '',
    variableEffects: '',
  }

  const nextChoices = [...source.choices, newChoice]
  const distinctTargets = new Set(nextChoices.map(c => c.targetNodeId).filter(Boolean))
  const nextSourceType: NodeType =
    source.type === 'normal' && distinctTargets.size >= 2 && target.type !== 'explore'
      ? 'branch'
      : source.type

  const nodes = project.nodes.map(n => {
    if (n.id === sourceId) return { ...n, type: nextSourceType, choices: nextChoices }
    if (n.id === targetId && target.type === 'explore' && !target.exploreReturnNodeId) {
      return { ...n, exploreReturnNodeId: sourceId }
    }
    return n
  })

  return { nodes, choiceId }
}
