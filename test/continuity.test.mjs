// Phase 1 连续性图上下文装配器与拓扑波次单测：
// 覆盖：1) 角色出场解析（废除 slice(0,3) 盲截）；2) 关系子图裁剪；3) 前驱末尾节拍与 merge 多来路回响；
// 4) 基于有向图祖先集的防剧透护栏；5) 拓扑波次切分（含回环破环）与序章样片选取。
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  buildIncomingMap,
  computeAncestors,
  computeTopologicalWaves,
  selectPilotSliceNodes,
} from '../lib/continuity/topology.ts'
import {
  resolveSceneCast,
  assembleNodeContext,
  formatContinuityBriefing,
  selectWritersRoomTier,
} from '../lib/continuity/assembler.ts'
import { migrateProject } from '../lib/schema/migrations.ts'

const makeNode = (id, over = {}) => ({
  id,
  title: id,
  type: 'normal',
  actId: 'act1',
  order: 0,
  position: { x: 0, y: 0 },
  emotionFunction: { emotionIn: '平静', emotionOut: '紧绷', playerEmotion: '警觉', tension: 5 },
  systemFunction: { variablesRead: [], variablesWrite: [], requirements: '' },
  sceneDesc: '',
  dialogue: [],
  choices: [],
  durationSeconds: 60,
  notes: '',
  ...over,
})

const makeChoice = (id, targetNodeId, over = {}) => ({
  id,
  nodeId: 'src',
  text: id,
  order: 0,
  targetNodeId,
  conditions: '',
  variableEffects: '',
  ...over,
})

function buildDiamondFixture() {
  const characters = [
    { id: 'c1', name: '沈默', role: 'protagonist', motivation: '查清坠楼案', relationship: '刑警', blindSpots: ['不知道周法医篡改了尸检时间'] },
    { id: 'c2', name: '林晚', role: 'antagonist', motivation: '销毁底片', relationship: '死者合伙人', secrets: ['底片藏在旧钟楼暗格'] },
    { id: 'c3', name: '老陈', role: 'support', motivation: '自保退休', relationship: '档案管理员' },
    { id: 'c4', name: '周法医', role: 'other', motivation: '替林晚掩护', relationship: '法医科主任', secrets: ['曾受林晚资助'] },
    { id: 'c5', name: '阿鬼', role: 'other', motivation: '勒索买船票', relationship: '码头线人' },
  ]

  const nStart = makeNode('n_start', {
    title: '雨夜天台勘验',
    type: 'start',
    sceneDesc: '暴雨冲刷水泥护栏，警戒线在夜风里抽打。',
    beats: [
      { id: 'b1', kind: 'action', shot: 'CU', text: '沈默蹲在护栏边捏起半枚染灰铜扣。' },
      { id: 'b2', kind: 'dialogue', speaker: '沈默', speakerId: 'c1', emotion: '冷峻', text: '这不是失足，有人在背后推了一把。' },
    ],
    dialogue: [
      { id: 'b2', speaker: '沈默', speakerId: 'c1', emotion: '冷峻', text: '这不是失足，有人在背后推了一把。' },
    ],
    continuity: {
      entrySituation: '案发后十分钟抵达天台',
      exitHook: '沈默攥紧铜扣走向停尸房电梯',
      revealedFacts: ['护栏边遗留半枚铜扣'],
    },
    choices: [makeChoice('ch_to_branch', 'n_branch', { text: '下楼前往法医室对质' })],
  })

  const nBranch = makeNode('n_branch', {
    title: '停尸房分歧',
    type: 'branch',
    notes: '沈默与周法医、阿鬼在走廊狭路相逢',
    choices: [
      makeChoice('ch_a', 'n_route_a', {
        text: '当面把铜扣拍在解剖台上逼问',
        variableEffects: 'trust - 1',
        consequence: '周法医恼羞成怒关上冷柜',
      }),
      makeChoice('ch_b', 'n_route_b', {
        text: '隐瞒铜扣，私下塞烟套阿鬼的话',
        variableEffects: 'trust + 1',
        consequence: '阿鬼透露昨晚见过林晚的车',
      }),
    ],
  })

  const nRouteA = makeNode('n_route_a', {
    title: '硬闯解剖室',
    type: 'normal',
    beats: [
      { id: 'ra1', kind: 'dialogue', speaker: '周法医', speakerId: 'c4', emotion: '戒备', text: '没有搜查令，谁也别想翻我的原始记录。' },
    ],
    dialogue: [
      { id: 'ra1', speaker: '周法医', speakerId: 'c4', emotion: '戒备', text: '没有搜查令，谁也别想翻我的原始记录。' },
    ],
    continuity: {
      entrySituation: '沈默亮出铜扣施压',
      exitHook: '周法医摔门离去并暗中给林晚发短信',
    },
    choices: [makeChoice('ch_a_merge', 'n_merge', { text: '赶往旧钟楼蹲守', conditions: '' })],
  })

  const nRouteB = makeNode('n_route_b', {
    title: '后巷套话',
    type: 'normal',
    beats: [
      { id: 'rb1', kind: 'dialogue', speaker: '阿鬼', speakerId: 'c5', emotion: '心虚', text: '凌晨两点，林晚那辆黑轿车就停在钟楼底下。' },
    ],
    dialogue: [
      { id: 'rb1', speaker: '阿鬼', speakerId: 'c5', emotion: '心虚', text: '凌晨两点，林晚那辆黑轿车就停在钟楼底下。' },
    ],
    continuity: {
      entrySituation: '沈默递烟稳住阿鬼',
      exitHook: '阿鬼指认旧钟楼方向后匆匆溜走',
    },
    choices: [makeChoice('ch_b_merge', 'n_merge', { text: '悄悄摸进旧钟楼', conditions: '' })],
  })

  const nMerge = makeNode('n_merge', {
    title: '钟楼对峙',
    type: 'merge',
    castIds: ['c1', 'c2'],
    choices: [makeChoice('ch_end', 'n_end', { text: '亮出底牌结案', choiceWeight: 'critical' })],
  })

  const nEnd = makeNode('n_end', {
    title: '黎明审讯室',
    type: 'ending',
    notes: '揭晓尸检报告被篡改的终局真相',
  })

  const doc = {
    id: 'proj_cont',
    title: '雾港回声',
    createdAt: '2026-12-30',
    updatedAt: '2026-12-30',
    currentPhase: 'workshop',
    schemaVersion: 3,
    aiMode: 'thinking',
    worldAnchor: {
      storyCore: '刑警沈默追查挚友坠楼真相',
      theme: '程序正义与私刑执念',
      genre: '悬疑刑侦',
      worldRules: '潮湿多雾的港口城市，所有搜查受限于封锁时限',
      durationMinutes: 45,
      endingCount: 2,
      styleAnchorNodeId: 'n_start',
      relations: [
        { id: 'r1', fromId: 'c1', toId: 'c2', publicStance: '例行询问的警民关系', privateTension: '沈默怀疑林晚买凶，却苦无直接物证', leverage: '天台拾获的半枚铜扣' },
        { id: 'r2', fromId: 'c2', toId: 'c4', publicStance: '校友旧识', privateTension: '林晚握有周法医受贿账本', leverage: '海外汇款单' },
      ],
      loreEntries: [
        { id: 'l_known', name: '半枚染灰铜扣', category: 'clue', summary: '天台护栏边发现的袖扣残片', secretTruth: '属于林晚定制风衣', revealNodeId: 'n_start' },
        { id: 'l_future', name: '篡改的尸检原始页', category: 'clue', summary: '缺失的一页尸检草稿', secretTruth: '死亡时间被周法医推迟了两小时', revealNodeId: 'n_end' },
      ],
    },
    characters,
    variables: [{ id: 'v_trust', name: 'trust', type: 'counter', defaultValue: '0', description: '调查顺畅度' }],
    chapters: [{ id: 'ch1', title: '第一章 雾夜', order: 0, summary: '' }],
    acts: [{ id: 'act1', chapterId: 'ch1', title: '第一幕', order: 0, summary: '', nodeIds: ['n_start', 'n_branch', 'n_route_a', 'n_route_b', 'n_merge', 'n_end'] }],
    nodes: [nStart, nBranch, nRouteA, nRouteB, nMerge, nEnd],
    endings: [{ id: 'e1', nodeId: 'n_end', title: '真相大白', type: 'good', conditions: '', description: '成功破案' }],
    scalePlanOptions: [],
    selectedScalePlanId: null,
  }

  return migrateProject(doc)
}

test('resolveSceneCast 精准识别第 4、5 号出场角色，彻底消除 slice(0,3) 盲截', () => {
  const project = buildDiamondFixture()
  const incomingMap = buildIncomingMap(project)
  const branchNode = project.nodes.find(n => n.id === 'n_branch')
  const cast = resolveSceneCast(project, branchNode, incomingMap.get('n_branch') ?? [])
  const names = cast.map(c => c.name)

  assert.ok(names.includes('沈默'), '应包含主角沈默')
  assert.ok(names.includes('周法医'), '应识别第 4 号角色周法医')
  assert.ok(names.includes('阿鬼'), '应识别第 5 号角色阿鬼')
  assert.ok(!names.includes('老陈'), '未提及的第 3 号角色老陈不应乱入本场')
})

test('assembleNodeContext 裁剪在场关系子图、注入多来路回响与祖先集防剧透边界', () => {
  const project = buildDiamondFixture()
  const ctx = assembleNodeContext(project, 'n_merge')

  assert.equal(ctx.tier, 'full_room', 'merge 汇合场必须调度 Tier-1 完整四岗编剧室')
  assert.deepEqual(ctx.cast.map(c => c.name), ['沈默', '林晚'], '显式 castIds 应严格锁定在场两人')

  // 关系子图仅保留沈默↔林晚，过滤掉不在场的周法医关系 r2
  assert.equal(ctx.activeRelations.length, 1)
  assert.equal(ctx.activeRelations[0].fromName, '沈默')
  assert.equal(ctx.activeRelations[0].toName, '林晚')

  // 两条上游分支来路的末尾台词与留钩均已汇入
  assert.equal(ctx.isMergePoint, true)
  assert.equal(ctx.incomingRoutes.length, 2)
  assert.ok(ctx.incomingRoutes.some(r => r.fromNodeId === 'n_route_a' && r.exitHook?.includes('发短信')))
  assert.ok(ctx.incomingRoutes.some(r => r.fromNodeId === 'n_route_b' && r.tailBeats.some(b => b.includes('黑轿车'))))
  assert.ok(ctx.mergeEchoDirectives.length >= 2, 'merge 节点应自动生成多来路差异回响指令')

  // 防剧透边界：n_start 已揭晓的铜扣进入 knownFacts；n_end 才揭晓的尸检篡改与沈默盲区进入 forbiddenSpoilers
  assert.ok(ctx.knownFacts.some(f => f.includes('半枚染灰铜扣')))
  assert.ok(ctx.forbiddenSpoilers.some(s => s.includes('篡改的尸检原始页')))
  assert.ok(ctx.forbiddenSpoilers.some(s => s.includes('不知道周法医篡改了尸检时间')))

  // 文风标尺样本已从 n_start 提取
  assert.ok(ctx.styleAnchor)
  assert.equal(ctx.styleAnchor.nodeId, 'n_start')
  assert.ok(ctx.styleAnchor.sampleBeats.some(b => b.includes('这不是失足')))

  const briefing = formatContinuityBriefing(ctx)
  assert.match(briefing, /多路线汇合回响指令（MERGE 节点强制要求）/)
  assert.match(briefing, /剧情连续性与信息隔离护栏/)
})

test('selectWritersRoomTier 对单入单出普通推进场走 fast_track，关键分支走 full_room', () => {
  const project = buildDiamondFixture()
  const incomingMap = buildIncomingMap(project)
  const routeA = project.nodes.find(n => n.id === 'n_route_a')
  const branch = project.nodes.find(n => n.id === 'n_branch')

  assert.equal(selectWritersRoomTier(routeA, incomingMap.get('n_route_a').length), 'fast_track')
  assert.equal(selectWritersRoomTier(branch, incomingMap.get('n_branch').length), 'full_room')
})

test('computeTopologicalWaves 按上游→下游分层且对回环安全；selectPilotSliceNodes 抽取闭环序章样片', () => {
  const project = buildDiamondFixture()
  const waves = computeTopologicalWaves(project, project.nodes)
  const waveIds = waves.map(w => w.map(n => n.id))

  assert.deepEqual(waveIds, [
    ['n_start'],
    ['n_branch'],
    ['n_route_a', 'n_route_b'],
    ['n_merge'],
    ['n_end'],
  ])

  // 注入一条回跳边（模拟循环搜证），验证绝不死循环
  const cyclicNodes = project.nodes.map(n =>
    n.id === 'n_merge'
      ? { ...n, choices: [...n.choices, makeChoice('loop_back', 'n_branch', { text: '返回重查' })] }
      : n,
  )
  const cyclicWaves = computeTopologicalWaves({ ...project, nodes: cyclicNodes }, cyclicNodes)
  assert.equal(cyclicWaves.flat().length, cyclicNodes.length, '存在回环时仍须完整覆盖全部目标节点且不死锁')

  const pilot = selectPilotSliceNodes(project, 4)
  assert.equal(pilot.length, 4)
  assert.equal(pilot[0].id, 'n_start')
  assert.ok(pilot.some(n => n.id === 'n_branch'))
})
