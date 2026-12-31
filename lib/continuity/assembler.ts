// 连续性图上下文装配器（Narrative Graph Context Assembler）：
// 为任意待创作/修订的节点自动组装：
// 1. 分层调度档位（Tier-1 完整编剧室 vs Tier-2 连续性快写）；
// 2. 精准在场角色（彻底废除 slice(0,3) 盲截）+ 同台角色双向关系矩阵；
// 3. 入边前驱末尾节拍与触发选项 + merge 多来路差异回响指令；
// 4. 基于有向图祖先集的防剧透认知边界（已知线索 vs 严禁提前泄露的真相/角色盲区）；
// 5. 出边抉择靶心 + 全剧文风标尺（Style Anchor）样本。
import type { Project, StoryNode, Character, StoryBeat } from '../types/project.ts'
import { deriveBeatsFromNode } from '../refs/beats.ts'
import { speakerLabel } from '../refs/access.ts'
import { resolveCharacter } from '../refs/resolve.ts'
import { orderedProjectNodes, buildIncomingMap, computeAncestors, type IncomingEdge } from './topology.ts'

export type WritersRoomTier = 'full_room' | 'fast_track'

export interface ActiveRelationItem {
  fromName: string
  toName: string
  publicStance: string
  privateTension: string
  leverage?: string
}

export interface IncomingRouteContext {
  routeLabel: string
  fromNodeId: string
  fromTitle: string
  viaChoiceText?: string
  viaConditions?: string
  viaEffects?: string
  viaConsequence?: string
  exitHook?: string
  tailBeats: string[]
}

export interface OutgoingStakeItem {
  choiceText: string
  targetTitle: string
  targetType?: string
  conditions?: string
  variableEffects?: string
  consequence?: string
  weight?: string
}

export interface StyleAnchorSample {
  nodeId: string
  title: string
  sceneDesc: string
  sampleBeats: string[]
}

export interface AssembledSceneContext {
  tier: WritersRoomTier
  node: StoryNode
  chapterTitle: string
  actTitle: string
  actDramaticFunction?: string
  storyProgressPct: number
  cast: Character[]
  activeRelations: ActiveRelationItem[]
  incomingRoutes: IncomingRouteContext[]
  isMergePoint: boolean
  mergeEchoDirectives: string[]
  knownFacts: string[]
  forbiddenSpoilers: string[]
  outgoingStakes: OutgoingStakeItem[]
  styleAnchor: StyleAnchorSample | null
}

/** 判定节点应走完整编剧室（Tier-1）还是快速衔接通道（Tier-2） */
export function selectWritersRoomTier(node: StoryNode, incomingCount = 0): WritersRoomTier {
  if (node.type === 'start' || node.type === 'branch' || node.type === 'merge' || node.type === 'ending') {
    return 'full_room'
  }
  if (incomingCount >= 2) return 'full_room'
  const distinctTargets = new Set((node.choices ?? []).map(c => c.targetNodeId).filter(Boolean))
  if (distinctTargets.size >= 2) return 'full_room'
  if ((node.choices ?? []).some(c => c.choiceWeight === 'critical' || c.choiceWeight === 'heavy')) {
    return 'full_room'
  }
  return 'fast_track'
}

function formatBeatSummary(beat: StoryBeat, characters: Character[]): string {
  const condPrefix = (beat.conditions ?? '').trim() ? `[若 ${beat.conditions!.trim()}] ` : ''
  if (beat.kind === 'action') {
    const shot = beat.shot ? `(${beat.shot}) ` : ''
    return `${condPrefix}【动作】${shot}${beat.text}`
  }
  const who = speakerLabel({ id: beat.id, speaker: beat.speaker, speakerId: beat.speakerId, text: beat.text, emotion: beat.emotion }, characters)
  const emo = beat.emotion ? `（${beat.emotion}）` : ''
  return `${condPrefix}${who}${emo}：「${beat.text}」`
}

/**
 * 解析本场真实出场角色（按显式 castIds → 已有对白说话人 → 标题/备注/选项文本提及角色名 → 前驱延续）：
 * 彻底消除旧版 allCharacters.slice(0, 3) 导致第 4+ 号角色失踪或无关角色乱入的问题。
 */
export function resolveSceneCast(
  project: Pick<Project, 'characters'>,
  node: StoryNode,
  incomingEdges: IncomingEdge[],
): Character[] {
  const all = project.characters ?? []
  if (all.length === 0) return []
  const byId = new Map(all.map(c => [c.id, c]))

  // 1. 显式指定了 castIds 时严格以此为准（过滤已删除 id）
  if (Array.isArray(node.castIds) && node.castIds.length > 0) {
    const explicit = node.castIds.map(id => byId.get(id)).filter((c): c is Character => Boolean(c))
    if (explicit.length > 0) return explicit
  }

  const pickedIds = new Set<string>()
  const addId = (id?: string) => { if (id && byId.has(id)) pickedIds.add(id) }

  // 2. 节点已有节拍/对白中的说话人
  for (const line of node.dialogue ?? []) {
    if (line.speakerId && byId.has(line.speakerId)) {
      addId(line.speakerId)
    } else if (line.speaker) {
      const r = resolveCharacter(all, line.speaker)
      if (r.kind === 'bound') addId(r.item.id)
    }
  }
  for (const b of node.beats ?? []) {
    if (b.kind === 'dialogue') {
      if (b.speakerId && byId.has(b.speakerId)) addId(b.speakerId)
      else if (b.speaker) {
        const r = resolveCharacter(all, b.speaker)
        if (r.kind === 'bound') addId(r.item.id)
      }
    }
  }

  // 3. 扫描本节点的标题、创作备注、场景描述与选项文本，捕获被点名的第 4+ 号配角
  const corpus = [
    node.title ?? '',
    node.notes ?? '',
    node.sceneDesc ?? '',
    ...(node.choices ?? []).map(c => `${c.text ?? ''} ${c.consequence ?? ''}`),
  ].join(' ')

  for (const ch of all) {
    const cleanName = ch.name.trim()
    if (!cleanName) continue
    // 支持完整名匹配，以及「艾拉·沃斯」取首段「艾拉」（≥2 字）匹配
    const shortName = cleanName.split(/[·\s（(]/)[0]?.trim() ?? ''
    if (corpus.includes(cleanName) || (shortName.length >= 2 && corpus.includes(shortName))) {
      addId(ch.id)
    }
  }

  // 确保主角在场（除非显式 castIds 排除了主角）
  const protagonist = all.find(c => c.role === 'protagonist') ?? all[0]
  addId(protagonist?.id)

  // 4. 若目前只有主角 1 人（空白骨架节点），优先从紧邻前驱节点的在场角色延续 1-2 位对手戏角色
  if (pickedIds.size <= 1) {
    for (const edge of incomingEdges) {
      for (const cid of edge.fromNode.castIds ?? []) {
        addId(cid)
        if (pickedIds.size >= 3) break
      }
      for (const line of edge.fromNode.dialogue ?? []) {
        addId(line.speakerId)
        if (pickedIds.size >= 3) break
      }
      if (pickedIds.size >= 3) break
    }
  }
  if (pickedIds.size <= 1 && all.length > 1) {
    for (const ch of all.slice(0, 3)) addId(ch.id)
  }

  return all.filter(c => pickedIds.has(c.id))
}

function extractVariableHintFromEffects(effects?: string, conditions?: string): string | null {
  const cond = (conditions ?? '').trim()
  if (cond) return cond
  const eff = (effects ?? '').trim()
  if (!eff) return null
  const first = eff.split(',')[0]?.trim() ?? ''
  const incMatch = first.match(/^([a-zA-Z_]\w*)\s*\+\s*(\d+)$/) ?? first.match(/^\+([a-zA-Z_]\w*)$/)
  if (incMatch) return `${incMatch[1]} >= 1`
  const setMatch = first.match(/^([a-zA-Z_]\w*)\s*=\s*(.+)$/)
  if (setMatch) return `${setMatch[1]} == ${setMatch[2].trim()}`
  return null
}

function pickStyleAnchor(project: Project, excludeNodeId: string): StyleAnchorSample | null {
  const ordered = orderedProjectNodes(project)
  const explicitId = project.worldAnchor?.styleAnchorNodeId
  const candidates = explicitId
    ? [ordered.find(n => n.id === explicitId), ...ordered]
    : ordered

  for (const cand of candidates) {
    if (!cand || cand.id === excludeNodeId) continue
    const beats = deriveBeatsFromNode(cand)
    const dialogueCount = beats.filter(b => b.kind === 'dialogue').length
    if (dialogueCount >= 4 || (cand.id === explicitId && beats.length >= 2)) {
      return {
        nodeId: cand.id,
        title: cand.title,
        sceneDesc: cand.sceneDesc,
        sampleBeats: beats.slice(0, 7).map(b => formatBeatSummary(b, project.characters ?? [])),
      }
    }
  }
  return null
}

/** 装配指定节点的完整连续性上下文包 */
export function assembleNodeContext(
  project: Project,
  nodeId: string,
  opts?: { forceTier?: WritersRoomTier },
): AssembledSceneContext {
  const ordered = orderedProjectNodes(project)
  const byId = new Map(ordered.map(n => [n.id, n]))
  const node = byId.get(nodeId) ?? project.nodes.find(n => n.id === nodeId)
  if (!node) throw new Error(`Node ${nodeId} not found in project ${project.id}`)

  const incomingMap = buildIncomingMap(ordered)
  const incomingEdges = incomingMap.get(node.id) ?? []
  const ancestors = computeAncestors(node.id, incomingMap)

  const act = (project.acts ?? []).find(a => (a.nodeIds ?? []).includes(node.id) || a.id === node.actId)
  const chapter = act ? (project.chapters ?? []).find(c => c.id === act.chapterId) : undefined
  const idx = ordered.findIndex(n => n.id === node.id)
  const storyProgressPct = ordered.length > 1 && idx >= 0 ? Math.round((idx / (ordered.length - 1)) * 100) : 0

  const cast = resolveSceneCast(project, node, incomingEdges)
  const castIdSet = new Set(cast.map(c => c.id))
  const charById = new Map((project.characters ?? []).map(c => [c.id, c]))

  // 仅提取同台角色两两之间的关系矩阵边
  const activeRelations: ActiveRelationItem[] = (project.worldAnchor?.relations ?? [])
    .filter(r => castIdSet.has(r.fromId) && castIdSet.has(r.toId) && r.fromId !== r.toId)
    .map(r => ({
      fromName: charById.get(r.fromId)?.name ?? r.fromId,
      toName: charById.get(r.toId)?.name ?? r.toId,
      publicStance: r.publicStance,
      privateTension: r.privateTension,
      ...(r.leverage ? { leverage: r.leverage } : {}),
    }))

  // 入边来路上下文（最多取前 4 条代表性入边防止超大汇合撑爆上下文）
  const incomingRoutes: IncomingRouteContext[] = incomingEdges.slice(0, 4).map((edge, i) => {
    const prevBeats = deriveBeatsFromNode(edge.fromNode)
    const tailBeats = prevBeats.slice(-3).map(b => formatBeatSummary(b, project.characters ?? []))
    return {
      routeLabel: `来路${String.fromCharCode(65 + i)}`,
      fromNodeId: edge.fromNode.id,
      fromTitle: edge.fromNode.title,
      ...(edge.choice?.text ? { viaChoiceText: edge.choice.text } : (edge.isExploreReturn ? { viaChoiceText: '（探索支线返回主线）' } : {})),
      ...(edge.choice?.conditions ? { viaConditions: edge.choice.conditions } : {}),
      ...(edge.choice?.variableEffects ? { viaEffects: edge.choice.variableEffects } : {}),
      ...(edge.choice?.consequence ? { viaConsequence: edge.choice.consequence } : {}),
      ...(edge.fromNode.continuity?.exitHook ? { exitHook: edge.fromNode.continuity.exitHook } : {}),
      tailBeats,
    }
  })

  const distinctIncomingSources = new Set(incomingEdges.map(e => `${e.fromNode.id}:${e.choice?.id ?? 'ret'}`))
  const isMergePoint = node.type === 'merge' || distinctIncomingSources.size >= 2

  const mergeEchoDirectives: string[] = []
  if (isMergePoint && incomingRoutes.length >= 2) {
    for (const r of incomingRoutes) {
      const condHint = extractVariableHintFromEffects(r.viaEffects, r.viaConditions)
      mergeEchoDirectives.push(
        `${r.routeLabel}：自「${r.fromTitle}」经选项「${r.viaChoiceText ?? '推进'}」汇入` +
        `${r.viaEffects ? `（变量变化：${r.viaEffects}）` : ''}` +
        `${condHint ? ` → 建议为开场前 1-2 拍设置 conditions: "${condHint}" 写出此来路专属的动作细节或台词回响` : ' → 建议作为无条件通用承接拍'}`,
      )
    }
  }

  // 防剧透认知边界：区分「本场及上游已知线索」与「下游才揭晓或角色盲区的禁言项」
  const knownFacts: string[] = []
  const forbiddenSpoilers: string[] = []

  for (const lore of project.worldAnchor?.loreEntries ?? []) {
    const isRevealedHereOrBefore = !lore.revealNodeId || lore.revealNodeId === node.id || ancestors.has(lore.revealNodeId)
    if (isRevealedHereOrBefore) {
      knownFacts.push(`【${lore.category}/${lore.name}】${lore.summary}${lore.secretTruth ? `（已揭晓真相：${lore.secretTruth}）` : ''}`)
    } else {
      knownFacts.push(`【${lore.category}/${lore.name}（表面已知）】${lore.summary}`)
      if (lore.secretTruth) {
        forbiddenSpoilers.push(`严禁提前泄露「${lore.name}」尚未揭晓的真相：${lore.secretTruth}`)
      }
    }
  }

  // 收集上游祖先节点已揭晓的动态事实
  for (const ancId of ancestors) {
    const anc = byId.get(ancId)
    for (const fact of anc?.continuity?.revealedFacts ?? []) {
      if (fact.trim() && !knownFacts.includes(fact.trim())) knownFacts.push(`【前情已发生】${fact.trim()}`)
    }
  }

  // 角色个人认知盲区（防上帝视角台词）
  for (const ch of cast) {
    for (const blind of ch.blindSpots ?? []) {
      if (blind.trim()) forbiddenSpoilers.push(`角色「${ch.name}」此刻不知情（严禁在台词中说漏）：${blind.trim()}`)
    }
  }

  const outgoingStakes: OutgoingStakeItem[] = (node.choices ?? []).map(c => {
    const target = byId.get(c.targetNodeId)
    return {
      choiceText: c.text,
      targetTitle: target?.title ?? '下一节点',
      ...(target?.type ? { targetType: target.type } : {}),
      ...(c.conditions ? { conditions: c.conditions } : {}),
      ...(c.variableEffects ? { variableEffects: c.variableEffects } : {}),
      ...(c.consequence ? { consequence: c.consequence } : {}),
      ...(c.choiceWeight ? { weight: c.choiceWeight } : {}),
    }
  })
  if (node.type === 'explore' && node.exploreReturnNodeId) {
    const retTarget = byId.get(node.exploreReturnNodeId)
    outgoingStakes.push({
      choiceText: '（探索结束自动返回主线）',
      targetTitle: retTarget?.title ?? '主线节点',
    })
  }

  const tier = opts?.forceTier ?? selectWritersRoomTier(node, distinctIncomingSources.size)
  const styleAnchor = pickStyleAnchor(project, node.id)

  return {
    tier,
    node,
    chapterTitle: chapter?.title ?? '未分章',
    actTitle: act?.title ?? '未分幕',
    actDramaticFunction: act?.dramaticFunction,
    storyProgressPct,
    cast,
    activeRelations,
    incomingRoutes,
    isMergePoint,
    mergeEchoDirectives,
    knownFacts: knownFacts.slice(0, 12),
    forbiddenSpoilers: forbiddenSpoilers.slice(0, 12),
    outgoingStakes,
    styleAnchor,
  }
}

/** 将连续性上下文包格式化为高信噪比的编剧室简报文本块 */
export function formatContinuityBriefing(ctx: AssembledSceneContext): string {
  const sections: string[] = []

  sections.push(
    `【场次定位】${ctx.chapterTitle} › ${ctx.actTitle}${ctx.actDramaticFunction ? `（戏剧功能：${ctx.actDramaticFunction}）` : ''} · 全剧进度 ${ctx.storyProgressPct}%` +
    `\n节点：「${ctx.node.title}」[${ctx.node.type}]${ctx.node.notes ? `\n本场创作意图：${ctx.node.notes}` : ''}` +
    `${ctx.node.continuity?.entrySituation ? `\n预设开场接戏点：${ctx.node.continuity.entrySituation}` : ''}`,
  )

  if (ctx.cast.length > 0) {
    const castLines = ctx.cast.map(ch => {
      const parts = [`- ${ch.name}（${ch.role}）｜动机：${ch.motivation || '见设定'}`]
      if (ch.bio) parts.push(`  前史底色：${ch.bio}`)
      parts.push(`  四维心理：伤痛="${ch.wound ?? '推断'}" / 谎言="${ch.lie ?? '推断'}" / 想要="${ch.want ?? ch.motivation}" / 需要="${ch.need ?? '推断'}"`)
      if (ch.secrets?.length) parts.push(`  隐瞒秘密：${ch.secrets.join('；')}`)
      if (ch.blindSpots?.length) parts.push(`  认知盲区（不知情）：${ch.blindSpots.join('；')}`)
      if (ch.voiceProfile) {
        const vp = ch.voiceProfile
        const vParts = [
          vp.speaking_rhythm && `节奏=${vp.speaking_rhythm}`,
          vp.vocabulary && `用词=${vp.vocabulary}`,
          vp.defense_mechanism && `防御=${vp.defense_mechanism}`,
          vp.lie_tells && `说谎特征=${vp.lie_tells}`,
          vp.forbidden_words?.length && `禁用词=[${vp.forbidden_words.join('、')}]`,
          vp.sample_lines?.[0] && `样本="${vp.sample_lines[0]}"`,
        ].filter(Boolean)
        if (vParts.length) parts.push(`  声纹指纹：${vParts.join(' ｜ ')}`)
      }
      return parts.join('\n')
    })
    sections.push(`【本场在场角色档案（仅限以下角色开口，严禁无关角色乱入）】\n${castLines.join('\n')}`)
  }

  if (ctx.activeRelations.length > 0) {
    const relLines = ctx.activeRelations.map(r =>
      `- ${r.fromName} → ${r.toName}：表面「${r.publicStance}」｜暗流「${r.privateTension}」${r.leverage ? `｜筹码/把柄：「${r.leverage}」` : ''}`,
    )
    sections.push(`【同台角色关系张力网】\n${relLines.join('\n')}`)
  }

  if (ctx.incomingRoutes.length > 0) {
    const routeLines = ctx.incomingRoutes.map(r => {
      const header = `- ${r.routeLabel}：来自上一场「${r.fromTitle}」${r.viaChoiceText ? ` → 玩家刚选了「${r.viaChoiceText}」` : ''}${r.viaEffects ? `（${r.viaEffects}）` : ''}${r.viaConsequence ? `［后果：${r.viaConsequence}］` : ''}`
      const hook = r.exitHook ? `\n  上场交接钩子：${r.exitHook}` : ''
      const tail = r.tailBeats.length > 0
        ? `\n  上场末尾实况：\n${r.tailBeats.map(b => `    ${b}`).join('\n')}`
        : ''
      return `${header}${hook}${tail}`
    })
    sections.push(`【前情接力账本——本场开场第 1 拍必须紧咬上场余震，严禁情绪断片或重新寒暄】\n${routeLines.join('\n')}`)
  }

  if (ctx.mergeEchoDirectives.length > 0) {
    sections.push(
      `【多路线汇合回响指令（MERGE 节点强制要求）】\n` +
      `本场是 ${ctx.incomingRoutes.length} 条分支的汇合点！严禁所有来路看到一字不差的开场，必须用节拍级 conditions 字段写出至少 1-2 拍路线差异回响：\n` +
      ctx.mergeEchoDirectives.map(d => `- ${d}`).join('\n'),
    )
  }

  if (ctx.knownFacts.length > 0 || ctx.forbiddenSpoilers.length > 0) {
    const lines: string[] = []
    if (ctx.knownFacts.length > 0) lines.push(`已知背景与前情事实：\n${ctx.knownFacts.map(f => `  · ${f}`).join('\n')}`)
    if (ctx.forbiddenSpoilers.length > 0) lines.push(`⚠ 防穿帮红线（违反即废稿）：\n${ctx.forbiddenSpoilers.map(s => `  ✕ ${s}`).join('\n')}`)
    sections.push(`【剧情连续性与信息隔离护栏】\n${lines.join('\n')}`)
  }

  if (ctx.outgoingStakes.length > 0) {
    const outLines = ctx.outgoingStakes.map((o, i) =>
      `${i + 1}. 「${o.choiceText}」→ 通向「${o.targetTitle}」${o.targetType === 'ending' ? '[即死/结局]' : ''}${o.conditions ? ` [条件:${o.conditions}]` : ''}${o.variableEffects ? ` [效果:${o.variableEffects}]` : ''}${o.consequence ? `（${o.consequence}）` : ''}`,
    )
    sections.push(`【场末收束靶心——最后 1-2 拍必须把压力顶到以下抉择点，禁止提前泄气或闭合情绪】\n${outLines.join('\n')}`)
  }

  if (ctx.styleAnchor) {
    sections.push(
      `【全剧文风标尺（参照标杆场「${ctx.styleAnchor.title}」的镜头克制度与台词呼吸感）】\n` +
      ctx.styleAnchor.sampleBeats.map(b => `  ${b}`).join('\n'),
    )
  }

  return sections.join('\n\n')
}
