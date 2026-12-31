// Phase 3：10,000 次多策略蒙特卡洛试玩仿真器、互斥分支真状态死锁、中途状态软锁、前期即死预警与一键调参单测
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

import { runMonteCarloSimulation } from '../lib/validation/simulator.ts'
import { runValidation } from '../lib/validation/engine.ts'
import { migrateProject } from '../lib/schema/migrations.ts'
import { bindChoiceRefs, bindEndingRefs, newBindReport } from '../lib/refs/bind.ts'
import { ValidationReportSchema } from '../lib/schema/project.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const V = (id, name, defaultValue = '0') => ({
  id,
  name,
  type: 'counter',
  defaultValue,
  description: '',
})

const N = (id, extra = {}) => ({
  id,
  title: extra.title ?? id,
  type: 'normal',
  actId: 'act1',
  order: 0,
  position: { x: 0, y: 0 },
  emotionFunction: { emotionIn: '', emotionOut: '', playerEmotion: '', tension: 5, internal_lie: '谎言' },
  systemFunction: { variablesRead: [], variablesWrite: [], requirements: '' },
  sceneDesc: '雨夜霓虹映在潮湿的柏油路面上，远处警笛声隐约逼近，室内台灯剧烈闪烁。'.repeat(2),
  dialogue: Array.from({ length: 6 }, (_, i) => ({
    id: `${id}_d${i}`,
    speaker: '林警官',
    text: `台词 ${i}`,
    emotion: '冷静',
  })),
  choices: [],
  durationSeconds: 30,
  notes: '',
  ...extra,
})

const C = (id, targetNodeId, extra = {}) => ({
  id,
  nodeId: 'n',
  text: extra.text ?? id,
  order: 0,
  targetNodeId,
  conditions: '',
  variableEffects: '',
  ...extra,
})

const E = (id, nodeId, extra = {}) => ({
  id,
  nodeId,
  title: extra.title ?? id,
  type: 'good',
  description: '结局描述',
  conditions: '',
  variableConditions: [],
  requiredChoiceIds: [],
  reachPath: '',
  ...extra,
})

const P = (over) =>
  migrateProject({
    id: 'sim_proj',
    title: '仿真测试项目',
    createdAt: '2026-12-30T00:00:00.000Z',
    updatedAt: '2026-12-30T00:00:00.000Z',
    currentPhase: 'validate',
    phaseProgress: { world: 'done', scale: 'done', structure: 'done', workshop: 'done', validate: 'in_progress' },
    worldAnchor: null,
    characters: [{ id: 'char1', name: '林警官', role: 'protagonist', motivation: '', relationship: '' }],
    selectedScalePlanId: null,
    scalePlanOptions: [],
    chapters: [{ id: 'ch1', title: '第一章', order: 0, summary: '' }],
    acts: [{ id: 'act1', chapterId: 'ch1', title: '第一幕', order: 0, summary: '', nodeIds: [] }],
    variables: [],
    nodes: [],
    endings: [],
    lastValidation: null,
    directorReview: null,
    ...over,
  })

test('互斥分支真状态死锁：静态上界无法发现的菱形互斥累加死锁被仿真器精确捕获，且一键套用推荐阈值后恢复可达', () => {
  // 两条互斥路线各自 trust+1（全图正向和 = 2，故静态 UNSATISFIABLE_CONDITION 不会报警），
  // 但单次游玩最多只能拿到 trust = 1，导致下游 trust >= 2 的真结局死锁。
  const project = P({
    variables: [V('v_trust', 'trust', '0')],
    nodes: [
      N('start', {
        type: 'start',
        choices: [
          C('c_left', 'route_a', { text: '走左线调查', variableEffects: 'trust+1' }),
          C('c_right', 'route_b', { text: '走右线潜入', variableEffects: 'trust+1' }),
        ],
      }),
      N('route_a', { choices: [C('ca_merge', 'gate', { text: '汇合' })] }),
      N('route_b', { choices: [C('cb_merge', 'gate', { text: '汇合' })] }),
      N('gate', {
        type: 'branch',
        choices: [
          C('c_true', 'end_true', { text: '揭开真相', conditions: 'trust >= 2' }),
          C('c_norm', 'end_norm', { text: '草草结案' }),
        ],
      }),
      N('end_true', { type: 'ending', dialogue: [] }),
      N('end_norm', { type: 'ending', dialogue: [] }),
    ],
    endings: [
      E('e_true', 'end_true', { title: '真结局：黎明破晓', type: 'secret' }),
      E('e_norm', 'end_norm', { title: '普通结局：尘封卷宗', type: 'neutral' }),
    ],
  })

  const report = runValidation(project)
  ValidationReportSchema.parse(report)

  const codes = report.issues.map(i => i.code)
  assert.ok(!codes.includes('UNSATISFIABLE_CONDITION'), '静态全局求和=2，静态检查不会报错')
  assert.ok(codes.includes('UNREACHABLE_ENDING_BY_STATE'), '动态仿真应捕获真结局 0% 达成死锁')

  const deadlockIssue = report.issues.find(i => i.code === 'UNREACHABLE_ENDING_BY_STATE')
  assert.equal(deadlockIssue.level, 'error')
  assert.ok(deadlockIssue.fix && deadlockIssue.fix.kind === 'tune_condition', '应附带一键调参修复建议')
  assert.equal(deadlockIssue.fix.targetType, 'choice')
  assert.equal(deadlockIssue.fix.targetId, 'c_true')
  assert.equal(deadlockIssue.fix.suggestedConditions, 'trust >= 1')

  const trueStat = report.simulation.endingStats.find(e => e.endingId === 'e_true')
  assert.equal(trueStat.hits, 0)

  // 模拟用户在校验页点击「套用 trust >= 1」
  const gateNode = project.nodes.find(n => n.id === 'gate')
  gateNode.choices = gateNode.choices.map(c =>
    c.id === deadlockIssue.fix.targetId
      ? bindChoiceRefs({ ...c, conditions: deadlockIssue.fix.suggestedConditions }, project.variables, newBindReport())
      : c,
  )

  const fixedReport = runValidation(project)
  assert.ok(
    !fixedReport.issues.some(i => i.code === 'UNREACHABLE_ENDING_BY_STATE'),
    '套用推荐阈值后真状态死锁应彻底消除',
  )
  const fixedTrueStat = fixedReport.simulation.endingStats.find(e => e.endingId === 'e_true')
  assert.ok(fixedTrueStat.hits > 1000, `调参后真结局达成次数应显著大于 0（实测 ${fixedTrueStat.hits}）`)
})

test('同节点多结局条件死锁：Ending 自身条件因互斥分支无法达标时给出 ending 级一键调优', () => {
  const project = P({
    variables: [V('v_clue', 'clue', '0')],
    nodes: [
      N('start', {
        type: 'start',
        choices: [
          C('c1', 'end_hub', { text: '搜查书房', variableEffects: 'clue+2' }),
          C('c2', 'end_hub', { text: '搜查地下室', variableEffects: 'clue+2' }),
          C('c3', 'end_hub', { text: '不搜查直接结案' }),
        ],
      }),
      N('end_hub', { type: 'ending', dialogue: [] }),
    ],
    endings: [
      E('e_secret', 'end_hub', { title: '隐藏真相', type: 'secret', conditions: 'clue >= 3' }),
      E('e_fallback', 'end_hub', { title: '迷雾未散', type: 'neutral', conditions: '' }),
    ],
  })

  const report = runValidation(project)
  const issue = report.issues.find(i => i.code === 'UNREACHABLE_ENDING_BY_STATE')
  assert.ok(issue, '应捕获隐藏结局条件死锁')
  assert.equal(issue.fix?.kind, 'tune_condition')
  assert.equal(issue.fix?.targetType, 'ending')
  assert.equal(issue.fix?.targetId, 'e_secret')
  assert.equal(issue.fix?.suggestedConditions, 'clue >= 2')

  // 套用 ending 级修复
  project.endings = project.endings.map(e =>
    e.id === issue.fix.targetId
      ? bindEndingRefs({ ...e, conditions: issue.fix.suggestedConditions }, project.variables, newBindReport())
      : e,
  )
  const after = runValidation(project)
  assert.ok(!after.issues.some(i => i.code === 'UNREACHABLE_ENDING_BY_STATE'))
  assert.ok(after.simulation.endingStats.find(e => e.endingId === 'e_secret').hits > 0)
})

test('中途状态软锁（STATE_SOFT_LOCK）：玩家抵达全门控节点但所有条件均落空时精确报错', () => {
  const project = P({
    variables: [V('v_trust', 'trust', '0')],
    nodes: [
      N('start', {
        type: 'start',
        choices: [
          C('c_high', 'hub', { text: '全力援助', variableEffects: 'trust+2' }),
          C('c_mid', 'hub', { text: '保持沉默' }), // trust 保持 0，抵达 hub 后既不 >=2 也不 <=-1
          C('c_low', 'hub', { text: '当面拆穿', variableEffects: 'trust-2' }),
        ],
      }),
      N('hub', {
        type: 'branch',
        title: '审讯室对峙',
        choices: [
          C('c_ally', 'end_good', { text: '秘密结盟', conditions: 'trust >= 2' }),
          C('c_break', 'end_bad', { text: '彻底决裂', conditions: 'trust <= -1' }),
        ],
      }),
      N('end_good', { type: 'ending', dialogue: [] }),
      N('end_bad', { type: 'ending', dialogue: [] }),
    ],
    endings: [
      E('eg', 'end_good', { title: '结盟结局', type: 'good' }),
      E('eb', 'end_bad', { title: '决裂结局', type: 'bad' }),
    ],
  })

  const report = runValidation(project)
  const softLock = report.issues.find(i => i.code === 'STATE_SOFT_LOCK')
  assert.ok(softLock, '应检出中途状态软锁 STATE_SOFT_LOCK')
  assert.equal(softLock.level, 'error')
  assert.deepEqual(softLock.relatedIds, ['hub'])
  assert.ok(report.simulation.softLockedRuns > 1500, `软锁次数应显著大于 0（实测 ${report.simulation.softLockedRuns}）`)
})

test('前期即死风暴预警（EARLY_BE_SPIKE）：首章即死率超过 35% 时触发劝退警告与章节漏斗统计', () => {
  const project = P({
    chapters: [
      { id: 'ch1', title: '第一章：潜入', order: 0, summary: '' },
      { id: 'ch2', title: '第二章：终局', order: 1, summary: '' },
    ],
    acts: [
      { id: 'act1', chapterId: 'ch1', title: '开篇', order: 0, summary: '', nodeIds: ['n1', 'n2', 'be1', 'be2', 'be3'] },
      { id: 'act2', chapterId: 'ch2', title: '收束', order: 1, summary: '', nodeIds: ['n3', 'he1'] },
    ],
    nodes: [
      N('n1', {
        type: 'start',
        actId: 'act1',
        choices: [C('c_go', 'n2', { text: '推门进入' })],
      }),
      N('n2', {
        type: 'branch',
        actId: 'act1',
        choices: [
          C('c_d1', 'be1', { text: '触碰红线' }),
          C('c_d2', 'be2', { text: '强行开锁' }),
          C('c_d3', 'be3', { text: '大声呼救' }),
          C('c_safe', 'n3', { text: '切断电源' }),
        ],
      }),
      N('be1', { type: 'ending', actId: 'act1', dialogue: [] }),
      N('be2', { type: 'ending', actId: 'act1', dialogue: [] }),
      N('be3', { type: 'ending', actId: 'act1', dialogue: [] }),
      N('n3', { type: 'normal', actId: 'act2', choices: [C('c_win', 'he1', { text: '逃出大楼' })] }),
      N('he1', { type: 'ending', actId: 'act2', dialogue: [] }),
    ],
    endings: [
      E('e_be1', 'be1', { title: '警报触发', type: 'bad' }),
      E('e_be2', 'be2', { title: '陷阱引爆', type: 'bad' }),
      E('e_be3', 'be3', { title: '守卫合围', type: 'bad' }),
      E('e_he1', 'he1', { title: '全身而退', type: 'good' }),
    ],
  })

  const report = runValidation(project)
  assert.ok(report.simulation.earlyBadEndingRate > 0.35, `前期即死率应 > 35%（实测 ${report.simulation.earlyBadEndingRate}）`)
  assert.ok(report.issues.some(i => i.code === 'EARLY_BE_SPIKE'), '应产出 EARLY_BE_SPIKE 警告')
  assert.equal(report.simulation.chapterFunnel.length, 2)
  assert.equal(report.simulation.chapterFunnel[0].enterRate, 1)
  assert.ok(report.simulation.chapterFunnel[1].enterRate < 0.65)
})

test('65 节点真实剧本项目万次仿真基准：种子结果 100% 确定性不抖动且单次耗时 < 300ms', () => {
  const samplePath = path.join(__dirname, '..', 'public', 'director-run', 'final-project.json')
  const raw = JSON.parse(readFileSync(samplePath, 'utf8'))
  const project = migrateProject(raw)

  const sim1 = runMonteCarloSimulation(project, { runs: 10000 })
  const sim2 = runMonteCarloSimulation(project, { runs: 10000 })

  assert.equal(sim1.totalRuns, 10000)
  assert.equal(sim1.completionRate, sim2.completionRate, '固定种子下通关率必须完全一致')
  assert.deepEqual(sim1.endingStats, sim2.endingStats, '固定种子下各结局达成次数必须完全一致')
  assert.ok(sim1.elapsedMs < 300, `65 节点 10,000 次仿真应在 300ms 内完成（实测 ${sim1.elapsedMs}ms）`)

  const fullReport = runValidation(project)
  ValidationReportSchema.parse(fullReport)
})
