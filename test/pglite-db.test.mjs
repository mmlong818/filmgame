// Phase 4：PGlite 零 Docker 本地嵌入式 Postgres 持久化单测（完整覆盖 projects/nodes 乐观锁事务与加密 settings 读写）
import { test } from 'node:test'
import assert from 'node:assert/strict'

// 在首次查询前指定使用内存态 PGlite，确保测试零外部依赖、不污染磁盘且不依赖 Docker
process.env.FILMGAME_DB_DRIVER = 'pglite'
process.env.PGLITE_DATA_DIR = 'memory://'
process.env.ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'

import {
  resolveDbConfig,
  getActiveDbDriver,
  ensureDbReady,
  resetDbConnection,
} from '../lib/db/index.ts'
import {
  saveProject,
  getProjectWithVersion,
  saveNode,
  listProjects,
  archiveProject,
  unarchiveProject,
  ConflictError,
} from '../lib/db/projects.ts'
import { saveSettings, getSettings } from '../lib/db/settings.ts'
import { migrateProject } from '../lib/schema/migrations.ts'

test('PGlite 双模配置解析：无 DATABASE_URL 时默认启用本地 PGlite，配置 postgres:// 时切换外部 Postgres', () => {
  const prevDriver = process.env.FILMGAME_DB_DRIVER
  const prevUrl = process.env.DATABASE_URL
  const prevDir = process.env.PGLITE_DATA_DIR

  try {
    delete process.env.FILMGAME_DB_DRIVER
    delete process.env.PGLITE_DATA_DIR
    delete process.env.DATABASE_URL
    const defCfg = resolveDbConfig()
    assert.equal(defCfg.driver, 'pglite')
    assert.ok(defCfg.dataDir && defCfg.dataDir.endsWith('data/pglite'))

    process.env.DATABASE_URL = 'postgres://filmgame:filmgame@db.example.com:5432/filmgame'
    const pgCfg = resolveDbConfig()
    assert.equal(pgCfg.driver, 'postgres')
    assert.equal(pgCfg.connectionString, 'postgres://filmgame:filmgame@db.example.com:5432/filmgame')
  } finally {
    process.env.FILMGAME_DB_DRIVER = prevDriver
    if (prevUrl === undefined) delete process.env.DATABASE_URL
    else process.env.DATABASE_URL = prevUrl
    process.env.PGLITE_DATA_DIR = prevDir
  }
})

test('PGlite 零 Docker 嵌入式数据库全链路 CRUD：自动建表、schemaVersion 3 字段无损往返、节点保存、乐观锁 409 与加密配置', async () => {
  await resetDbConnection()
  await ensureDbReady()
  assert.equal(getActiveDbDriver(), 'pglite')

  const sample = migrateProject({
    id: 'pglite_p1',
    title: '嵌入式持久化验收项目',
    createdAt: '2026-12-30T01:00:00.000Z',
    updatedAt: '2026-12-30T01:00:00.000Z',
    currentPhase: 'workshop',
    phaseProgress: { world: 'done', scale: 'done', structure: 'done', workshop: 'in_progress', validate: 'locked' },
    worldAnchor: {
      storyCore: '零 Docker 本地开箱即用验收',
      theme: '真相',
      genre: '悬疑',
      worldRules: '写实',
      durationMinutes: 30,
      endingCount: 1,
      styleAnchorNodeId: 'n1',
    },
    characters: [
      {
        id: 'ch_1',
        name: '苏记者',
        role: 'protagonist',
        motivation: '追查到底',
        relationship: '主角',
        secrets: ['藏有底片'],
      },
    ],
    selectedScalePlanId: null,
    scalePlanOptions: [],
    chapters: [{ id: 'c1', title: '第一章', order: 0, summary: '' }],
    acts: [{ id: 'a1', chapterId: 'c1', title: '第一幕', order: 0, summary: '', nodeIds: ['n1', 'n2'] }],
    variables: [{ id: 'v1', name: 'courage', type: 'counter', defaultValue: '0', description: '' }],
    nodes: [
      {
        id: 'n1',
        title: '暗房冲洗',
        type: 'start',
        actId: 'a1',
        order: 0,
        position: { x: 10, y: 20 },
        emotionFunction: { emotionIn: '专注', emotionOut: '惊愕', playerEmotion: '好奇', tension: 6 },
        systemFunction: { variablesRead: [], variablesWrite: ['courage'], requirements: '' },
        sceneHeader: { interior: 'INT', location: '报社暗房', timeOfDay: 'NIGHT' },
        sceneDesc: '红灯亮起，显影液里浮现熟悉的面孔。',
        castIds: ['ch_1'],
        choiceTimer: { seconds: 10, timeoutLabel: '脚步声逼近暗房' },
        beats: [
          { id: 'b1', kind: 'action', shot: 'CU', sfx: '水滴声', text: '相纸慢慢显影。' },
          { id: 'b2', kind: 'dialogue', speakerId: 'ch_1', speaker: '苏记者', emotion: '低声', text: '果然是他。' },
        ],
        dialogue: [],
        choices: [
          {
            id: 'choice_1',
            nodeId: 'n1',
            text: '藏好底片夺门而出',
            order: 0,
            targetNodeId: 'n2',
            conditions: '',
            variableEffects: 'courage+1',
            lockedHint: '需要钥匙',
            once: true,
          },
        ],
        durationSeconds: 40,
        notes: '',
      },
      {
        id: 'n2',
        title: '夜巷突围',
        type: 'ending',
        actId: 'a1',
        order: 1,
        position: { x: 240, y: 20 },
        emotionFunction: { emotionIn: '紧张', emotionOut: '脱险', playerEmotion: '释然', tension: 4 },
        systemFunction: { variablesRead: ['courage'], variablesWrite: [], requirements: '' },
        sceneDesc: '冲入清晨街口。',
        dialogue: [],
        choices: [],
        durationSeconds: 25,
        notes: '',
      },
    ],
    endings: [
      {
        id: 'e1',
        nodeId: 'n2',
        title: '发稿黎明',
        type: 'good',
        description: '头条顺利付印。',
        conditions: 'courage >= 1',
        variableConditions: [],
        requiredChoiceIds: [],
        reachPath: '',
      },
    ],
    lastValidation: null,
    directorReview: null,
  })

  // 1. 首次整档落库
  await saveProject(sample)
  const loaded1 = await getProjectWithVersion('pglite_p1')
  assert.ok(loaded1)
  assert.equal(loaded1.version, 1)
  assert.equal(loaded1.project.worldAnchor?.styleAnchorNodeId, 'n1')
  assert.deepEqual(loaded1.project.characters[0].secrets, ['藏有底片'])
  assert.equal(loaded1.project.nodes[0].choiceTimer?.seconds, 10)
  assert.equal(loaded1.project.nodes[0].choices[0].once, true)
  assert.equal(loaded1.project.nodes[0].beats?.length, 2)

  // 2. 单节点差量保存推进项目乐观锁版本 1 -> 2
  const editedNode = {
    ...loaded1.project.nodes[0],
    title: '暗房冲洗（修订版）',
  }
  const nodeSaveRes = await saveNode('pglite_p1', editedNode, 1)
  assert.equal(nodeSaveRes.projectVersion, 2)

  // 3. 携带过期 expectedVersion=1 整档保存必须触发 ConflictError（验证 SELECT ... FOR UPDATE 事务锁在 PGlite 下完整生效）
  await assert.rejects(
    () => saveProject(loaded1.project, 1),
    (err) => err instanceof ConflictError && err.currentVersion === 2,
  )

  // 4. 列表聚合统计与归档切换
  const activeList = await listProjects()
  assert.equal(activeList.length, 1)
  assert.equal(activeList[0].nodeCount, 2)
  assert.equal(activeList[0].title, '嵌入式持久化验收项目')

  await archiveProject('pglite_p1')
  assert.equal((await listProjects()).length, 0)
  assert.equal((await listProjects({ includeArchived: true })).length, 1)
  await unarchiveProject('pglite_p1')
  assert.equal((await listProjects()).length, 1)

  // 5. Settings 单例加解密读写
  await saveSettings({
    provider: 'openai',
    model: 'gpt-5.4',
    apiKey: 'sk-test-secret-key',
    modelFast: 'gpt-5.4-mini',
    modelThinking: 'gpt-5.4',
  })
  const cfg = await getSettings()
  assert.ok(cfg)
  assert.equal(cfg.provider, 'openai')
  assert.equal(cfg.apiKey, 'sk-test-secret-key')
  assert.equal(cfg.modelFast, 'gpt-5.4-mini')

  await resetDbConnection()
})
