// Phase 2 影游交互原语、从节拍分叉与画布直编纯函数单测：
// 覆盖：1) lockedHint 置灰锁提示与 once 单次消耗过滤；2) choiceTimer 超时默认选项回退；
// 3) Ending.cond / variableConditions / requiredChoiceIds 同节点多结局动态判定；
// 4) forkNodeAtBeatPure 节拍级原地拆分分支；5) 画布快捷建即死 BE 与拖拽连线；6) Ink * 单次选项导出。
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  evaluateChoiceAvailability,
  resolveTimeoutChoice,
  resolveEndingForNode,
} from '../lib/refs/runtime.ts'
import {
  forkNodeAtBeatPure,
  addQuickCanvasNodePure,
  connectCanvasNodesPure,
} from '../lib/store/structureOps.ts'
import { buildInkSource } from '../lib/export/ink.ts'
import { migrateProject } from '../lib/schema/migrations.ts'

function buildPhase2Fixture() {
  const doc = {
    id: 'p_phase2',
    title: '倒计时测试剧',
    createdAt: '2026-12-30',
    updatedAt: '2026-12-30',
    currentPhase: 'workshop',
    schemaVersion: 3,
    aiMode: 'thinking',
    worldAnchor: {
      storyCore: '拆弹专家在最后十秒做出抉择',
      theme: '代价',
      genre: '悬疑惊悚',
      worldRules: '现实物理规则',
      durationMinutes: 30,
      endingCount: 2,
    },
    characters: [
      { id: 'c_chen', name: '陈队', role: 'protagonist', motivation: '拆弹救人', relationship: '队长' },
      { id: 'c_xu', name: '许宁', role: 'support', motivation: '提供图纸', relationship: '技术员' },
    ],
    variables: [
      { id: 'v_trust', name: 'trust', type: 'counter', defaultValue: '0', description: '信任度' },
      { id: 'v_code', name: 'has_code', type: 'flag', defaultValue: '0', description: '拿到密码' },
    ],
    chapters: [{ id: 'ch1', title: '第一章', order: 0 }],
    acts: [{ id: 'act1', chapterId: 'ch1', title: '第一幕', order: 0, nodeIds: ['n_hub', 'n_exp', 'n_end'] }],
    nodes: [
      {
        id: 'n_hub',
        actId: 'act1',
        title: '控制室倒计时',
        type: 'start',
        order: 0,
        position: { x: 0, y: 0 },
        emotionFunction: { emotionIn: '紧绷', emotionOut: '决断', playerEmotion: '压迫', tension: 9 },
        systemFunction: { variablesRead: ['trust', 'has_code'], variablesWrite: [], requirements: '' },
        sceneHeader: { interior: 'INT', location: '地下控制室', timeOfDay: 'NIGHT' },
        sceneDesc: '红色警示灯在铁壁上疯狂旋转。',
        beats: [
          { id: 'b1', kind: 'action', shot: 'CU', text: '倒计时器跳入最后十秒。' },
          { id: 'b2', kind: 'dialogue', speaker: '陈队', speakerId: 'c_chen', emotion: '低吼', text: '蓝线还是红线？现在必须剪！' },
          { id: 'b3', kind: 'dialogue', speaker: '许宁', speakerId: 'c_xu', emotion: '颤声', text: '等等，备用图纸背面好像还有一行小字！' },
          { id: 'b4', kind: 'action', shot: 'INSERT', text: '钳口抵住蓝线绝缘皮。' },
        ],
        dialogue: [
          { id: 'b2', speaker: '陈队', speakerId: 'c_chen', emotion: '低吼', text: '蓝线还是红线？现在必须剪！' },
          { id: 'b3', speaker: '许宁', speakerId: 'c_xu', emotion: '颤声', text: '等等，备用图纸背面好像还有一行小字！' },
        ],
        choiceTimer: { seconds: 8, defaultChoiceId: 'ch_locked_first', timeoutLabel: '超时将强行剪断红线' },
        choices: [
          {
            id: 'ch_locked_first',
            nodeId: 'n_hub',
            text: '输入底层覆写密码停表',
            order: 0,
            targetNodeId: 'n_end',
            conditions: 'has_code >= 1',
            lockedHint: '需要先在配电箱找到【底层覆写密码】',
            variableEffects: 'trust + 2',
          },
          {
            id: 'ch_hidden',
            nodeId: 'n_hub',
            text: '呼叫外部支援（无提示隐藏项）',
            order: 1,
            targetNodeId: 'n_end',
            conditions: 'trust >= 5',
            variableEffects: '',
          },
          {
            id: 'ch_cut_red',
            nodeId: 'n_hub',
            text: '直接剪断红线',
            order: 2,
            targetNodeId: 'n_end',
            conditions: '',
            variableEffects: '',
          },
          {
            id: 'ch_search_box',
            nodeId: 'n_hub',
            text: '撬开配电箱搜查',
            order: 3,
            targetNodeId: 'n_exp',
            conditions: '',
            variableEffects: 'has_code + 1',
            once: true,
          },
        ],
        durationSeconds: 60,
        notes: '',
      },
      {
        id: 'n_exp',
        actId: 'act1',
        title: '配电箱暗格',
        type: 'explore',
        order: 1,
        position: { x: 120, y: 140 },
        exploreReturnNodeId: 'n_hub',
        emotionFunction: { emotionIn: '急迫', emotionOut: '惊喜', playerEmotion: '搜证', tension: 7 },
        systemFunction: { variablesRead: [], variablesWrite: [], requirements: '' },
        sceneDesc: '暗格里贴着半张泛黄的密码纸。',
        dialogue: [],
        choices: [],
        durationSeconds: 30,
        notes: '',
      },
      {
        id: 'n_end',
        actId: 'act1',
        title: '终局时刻',
        type: 'ending',
        order: 2,
        position: { x: 300, y: 0 },
        emotionFunction: { emotionIn: '屏息', emotionOut: '释然', playerEmotion: '震撼', tension: 10 },
        systemFunction: { variablesRead: [], variablesWrite: [], requirements: '' },
        sceneDesc: '蜂鸣声戛然而止。',
        dialogue: [],
        choices: [],
        durationSeconds: 40,
        notes: '',
      },
    ],
    endings: [
      {
        id: 'end_true',
        nodeId: 'n_end',
        title: '真结局：毫发无伤',
        type: 'secret',
        description: '用覆写密码完美解除危机',
        conditions: 'trust >= 2',
        variableConditions: [],
        requiredChoiceIds: ['ch_locked_first'],
        reachPath: '',
      },
      {
        id: 'end_normal',
        nodeId: 'n_end',
        title: '普通结局：险象环生',
        type: 'neutral',
        description: '赌命剪线侥幸生还',
        conditions: '',
        variableConditions: [],
        requiredChoiceIds: [],
        reachPath: '',
      },
    ],
    scalePlanOptions: [],
    selectedScalePlanId: null,
  }
  return migrateProject(doc)
}

test('evaluateChoiceAvailability & resolveTimeoutChoice：置灰锁保留展示但不可被超时触发，once 选后即消且回退可还原', () => {
  const project = buildPhase2Fixture()
  const hub = project.nodes.find(n => n.id === 'n_hub')
  const nodeMap = new Map(project.nodes.map(n => [n.id, n]))

  // 初始状态：has_code = 0, trust = 0
  const initEval = evaluateChoiceAvailability({
    node: hub,
    nodeMap,
    variables: project.variables,
    varState: { v_trust: 0, v_code: 0 },
    usedChoiceIds: [],
  })

  // ch_locked_first 带 lockedHint 应保留且 locked=true；ch_hidden 无 lockedHint 应隐藏；ch_cut_red 可用
  assert.equal(initEval.mainChoices.length, 2)
  assert.equal(initEval.mainChoices[0].choice.id, 'ch_locked_first')
  assert.equal(initEval.mainChoices[0].locked, true)
  assert.match(initEval.mainChoices[0].lockedReason, /底层覆写密码/)
  assert.equal(initEval.mainChoices[1].choice.id, 'ch_cut_red')
  assert.equal(initEval.mainChoices[1].locked, false)

  // defaultChoiceId 指向了当前处于 locked 状态的 ch_locked_first，超时器必须自动回退到首个未锁定选项 ch_cut_red
  const fallbackTimeout = resolveTimeoutChoice(initEval.mainChoices, hub.choiceTimer)
  assert.equal(fallbackTimeout?.id, 'ch_cut_red')

  // 探索完配电箱后：ch_search_box (once: true) 已进入 usedChoiceIds，且 has_code = 1
  const afterExplore = evaluateChoiceAvailability({
    node: hub,
    nodeMap,
    variables: project.variables,
    varState: { v_trust: 0, v_code: 1 },
    usedChoiceIds: ['ch_search_box'],
  })
  assert.equal(afterExplore.exploreChoices.length, 0, 'once 单次搜证选项消费后不再重复出现')
  assert.equal(afterExplore.mainChoices[0].choice.id, 'ch_locked_first')
  assert.equal(afterExplore.mainChoices[0].locked, false, '拿到密码后置灰选项自动解锁')
  assert.equal(resolveTimeoutChoice(afterExplore.mainChoices, hub.choiceTimer)?.id, 'ch_locked_first')
})

test('resolveEndingForNode：支持同节点多结局按 Ending.cond 与 requiredChoiceIds 动态分流', () => {
  const project = buildPhase2Fixture()

  // 未满足真结局条件时命中同节点无条件普通结局
  const normalHit = resolveEndingForNode({
    endings: project.endings,
    nodeId: 'n_end',
    variables: project.variables,
    varState: { v_trust: 0, v_code: 0 },
    usedChoiceIds: ['ch_cut_red'],
  })
  assert.equal(normalHit.ending?.id, 'end_normal')
  assert.equal(normalHit.conditionMet, true)

  // 满足 trust >= 2 且选过 ch_locked_first 时优先命中真结局
  const trueHit = resolveEndingForNode({
    endings: project.endings,
    nodeId: 'n_end',
    variables: project.variables,
    varState: { v_trust: 2, v_code: 1 },
    usedChoiceIds: ['ch_search_box', 'ch_locked_first'],
  })
  assert.equal(trueHit.ending?.id, 'end_true')
  assert.equal(trueHit.conditionMet, true)

  // 若结局节点只有带条件的结局且未满足，返回 conditionMet: false 供作者诊断
  const unmetOnly = resolveEndingForNode({
    endings: [project.endings[0]],
    nodeId: 'n_end',
    variables: project.variables,
    varState: { v_trust: 0, v_code: 0 },
    usedChoiceIds: [],
  })
  assert.equal(unmetOnly.ending?.id, 'end_true')
  assert.equal(unmetOnly.conditionMet, false)
})

test('forkNodeAtBeatPure：在指定节拍后无损拆出「（续）」与「（新分支）」并转移出边', () => {
  const project = buildPhase2Fixture()
  const forked = forkNodeAtBeatPure(project, 'n_hub', 1) // 在第 2 拍（b2）之后切分
  assert.ok(forked)

  const updatedHub = forked.nodes.find(n => n.id === 'n_hub')
  const contNode = forked.nodes.find(n => n.id === forked.continuationNodeId)
  const altNode = forked.nodes.find(n => n.id === forked.branchNodeId)

  assert.equal(updatedHub.type, 'start', 'start 节点分叉后仍保持 start 入口身份')
  assert.deepEqual(updatedHub.beats.map(b => b.id), ['b1', 'b2'])
  assert.equal(updatedHub.dialogue.length, 1)
  assert.equal(updatedHub.choices.length, 2)
  assert.equal(updatedHub.choices[0].targetNodeId, contNode.id)
  assert.equal(updatedHub.choices[1].targetNodeId, altNode.id)

  // 后半段节拍 b3, b4 与原节点的 4 条出边完整转移到「（续）」节点
  assert.deepEqual(contNode.beats.map(b => b.id), ['b3', 'b4'])
  assert.equal(contNode.dialogue.length, 1)
  assert.equal(contNode.dialogue[0].speakerId, 'c_xu')
  assert.equal(contNode.choices.length, 4)
  assert.ok(contNode.choices.every(c => c.nodeId === contNode.id))

  // 幕内顺序紧随 n_hub 排列
  const actNodeIds = forked.acts[0].nodeIds
  assert.deepEqual(actNodeIds.slice(0, 3), ['n_hub', contNode.id, altNode.id])
})

test('画布直编与 Ink 导出：右键一键引出即死 BE 自动建结局，once: true 导出为 Ink * 单次选项', () => {
  const project = buildPhase2Fixture()

  // 从 n_hub 右键引出即死 BE
  const addedBe = addQuickCanvasNodePure(project, {
    fromNodeId: 'n_hub',
    type: 'ending',
    isBadEnding: true,
    position: { x: 260, y: 180 },
  })
  assert.ok(addedBe)
  assert.ok(addedBe.newChoiceId)
  assert.equal(addedBe.endings.length, project.endings.length + 1)
  const beEnding = addedBe.endings[addedBe.endings.length - 1]
  assert.equal(beEnding.nodeId, addedBe.newNodeId)
  assert.equal(beEnding.type, 'bad')

  // 画布拖拽连线至新建探索节点时自动回填 exploreReturnNodeId
  const p2 = { ...project, nodes: addedBe.nodes, acts: addedBe.acts, endings: addedBe.endings }
  const addedExp = addQuickCanvasNodePure(p2, {
    actId: 'act1',
    type: 'explore',
    title: '通风管暗槽',
    position: { x: 140, y: 240 },
  })
  const p3 = { ...p2, nodes: addedExp.nodes, acts: addedExp.acts }
  const wired = connectCanvasNodesPure(p3, 'n_hub', addedExp.newNodeId)
  assert.ok(wired?.choiceId)
  const expNodeAfterWire = wired.nodes.find(n => n.id === addedExp.newNodeId)
  assert.equal(expNodeAfterWire.exploreReturnNodeId, 'n_hub')

  // Ink 导出：ch_search_box (once: true) 使用 * [撬开配电箱搜查]，普通选项使用 + [...]
  const ink = buildInkSource(project)
  assert.match(ink, /^\* \[撬开配电箱搜查\]$/m)
  assert.match(ink, /^\+ \[直接剪断红线\]$/m)
})
