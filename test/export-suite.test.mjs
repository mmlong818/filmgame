// Phase 4：四件套工业交付导出器单测（独立可玩 HTML5 样片、Fountain 剧本与跨分支实拍顺场表、AI 漫剧分镜/TTS 包、升级版 Ink）
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { migrateProject } from '../lib/schema/migrations.ts'
import { buildPlayableHtml, safeJsonForInlineScript } from '../lib/export/htmlPlayer.ts'
import {
  buildFountainScreenplay,
  buildPrintableScreenplayHtml,
  buildLocationShootBreakdown,
  buildShootingScheduleCsv,
  buildShootingScheduleMarkdown,
} from '../lib/export/screenplay.ts'
import {
  buildStoryboardTtsPack,
  buildTtsLinesCsv,
} from '../lib/export/storyboardPack.ts'
import { buildInkSource } from '../lib/export/ink.ts'

function makeSampleProject() {
  return migrateProject({
    id: 'p4_demo',
    title: '雾港暗线',
    createdAt: '2026-12-30T00:00:00.000Z',
    updatedAt: '2026-12-30T00:00:00.000Z',
    currentPhase: 'validate',
    phaseProgress: { world: 'done', scale: 'done', structure: 'done', workshop: 'done', validate: 'done' },
    worldAnchor: {
      storyCore: '卧底刑警在暴风夜审讯室与码头之间追查内鬼。',
      theme: '信任与代价',
      genre: '悬疑犯罪',
      worldRules: '全程发生于 12 小时停电夜。',
      durationMinutes: 45,
      endingCount: 2,
      loreEntries: [
        {
          id: 'lore_pen',
          name: '带血录音笔',
          category: 'item',
          summary: '证物袋里的关键录音笔',
          secretTruth: '录有副局长原声',
          revealNodeId: 'n_start',
        },
        {
          id: 'lore_call',
          name: '午夜通话记录',
          category: 'clue',
          summary: '匿名基站记录',
        },
      ],
    },
    characters: [
      {
        id: 'c_lin',
        name: '林警官',
        role: 'protagonist',
        bio: '黑色风衣，左眉有旧伤疤',
        motivation: '查清搭档死因',
        relationship: '审讯者',
        voiceProfile: {
          speaking_rhythm: '冷峻短句，压低嗓音',
          sample_lines: ['看着我的眼睛'],
          forbidden_words: ['绝绝子'],
        },
      },
      {
        id: 'c_chen',
        name: '陈默',
        role: 'antagonist',
        bio: '金丝眼镜，神情阴鸷的会计师',
        motivation: '销毁账本',
        relationship: '嫌疑人',
        voiceProfile: {
          speaking_rhythm: '反问句居多，语速平稳',
        },
      },
    ],
    selectedScalePlanId: null,
    scalePlanOptions: [],
    chapters: [{ id: 'ch1', title: '第一章：停电审讯', order: 0, summary: '' }],
    acts: [{ id: 'act1', chapterId: 'ch1', title: '第一幕', order: 0, summary: '', nodeIds: ['n_start', 'n_dock', 'n_return_room', 'n_end'] }],
    variables: [
      { id: 'v_trust', name: 'trust', type: 'counter', defaultValue: '0', description: '信任值' },
      { id: 'v_clue', name: 'clue', type: 'counter', defaultValue: '0', description: '线索数' },
    ],
    nodes: [
      {
        id: 'n_start',
        title: '审讯室交锋',
        type: 'start',
        actId: 'act1',
        order: 0,
        position: { x: 0, y: 0 },
        emotionFunction: { emotionIn: '压抑', emotionOut: '紧绷', playerEmotion: '警觉', tension: 7 },
        systemFunction: { variablesRead: [], variablesWrite: ['trust'], requirements: '' },
        sceneHeader: { interior: 'INT', location: '市局三号审讯室', timeOfDay: 'NIGHT' },
        sceneDesc: '吊灯忽明忽暗，桌上放着带血录音笔。',
        castIds: ['c_lin', 'c_chen'],
        choiceTimer: { seconds: 8, defaultChoiceId: 'ch_dock', timeoutLabel: '陈默即将闭口不言' },
        beats: [
          { id: 'b1', kind: 'action', shot: 'CU', sfx: '电流滋滋声', text: '桌上的带血录音笔红灯微闪。' },
          { id: 'b2', kind: 'dialogue', speakerId: 'c_lin', speaker: '林警官', emotion: '冷冽', text: '听清楚了吗？哪怕写进 </script><script>alert(1)</script> 也掩盖不了你的声音。' },
        ],
        dialogue: [],
        choices: [
          {
            id: 'ch_press',
            nodeId: 'n_start',
            text: '出示午夜通话记录逼问',
            order: 0,
            targetNodeId: 'n_return_room',
            conditions: 'clue >= 1',
            variableEffects: 'trust+1',
            lockedHint: '需先前往码头搜集通话记录',
            once: true,
          },
          {
            id: 'ch_dock',
            nodeId: 'n_start',
            text: '转赴旧码头核查基站',
            order: 1,
            targetNodeId: 'n_dock',
            conditions: '',
            variableEffects: 'clue+1',
          },
        ],
        durationSeconds: 60,
        notes: '',
      },
      {
        id: 'n_dock',
        title: '旧码头货柜',
        type: 'normal',
        actId: 'act1',
        order: 1,
        position: { x: 200, y: 0 },
        emotionFunction: { emotionIn: '焦灼', emotionOut: '震惊', playerEmotion: '搜寻', tension: 6 },
        systemFunction: { variablesRead: [], variablesWrite: ['clue'], requirements: '' },
        sceneHeader: { interior: 'EXT', location: '雾港旧码头', timeOfDay: 'NIGHT' },
        sceneDesc: '海风裹挟暴雨，集装箱内查获午夜通话记录。',
        castIds: ['c_lin'],
        beats: [
          { id: 'b3', kind: 'action', shot: 'WS', sfx: '海浪拍岸', text: '林警官撬开货柜锁扣，翻出午夜通话记录原件。' },
        ],
        dialogue: [],
        choices: [
          {
            id: 'ch_back_room',
            nodeId: 'n_dock',
            text: '带证物赶回三号审讯室',
            order: 0,
            targetNodeId: 'n_return_room',
            conditions: '',
            variableEffects: 'trust+1',
          },
        ],
        durationSeconds: 45,
        notes: '',
      },
      {
        id: 'n_return_room',
        title: '审讯室摊牌',
        type: 'normal',
        actId: 'act1',
        order: 2,
        position: { x: 400, y: 0 },
        emotionFunction: { emotionIn: '高潮', emotionOut: '破局', playerEmotion: '决断', tension: 9 },
        systemFunction: { variablesRead: ['clue'], variablesWrite: [], requirements: '' },
        // 与 n_start 完全相同的「内外景 + 场地 + 时段」，验证跨分支顺场表自动合并！
        sceneHeader: { interior: 'INT', location: '市局三号审讯室', timeOfDay: 'NIGHT' },
        sceneDesc: '林警官推门回到审讯室。',
        castIds: ['c_lin', 'c_chen'],
        beats: [
          {
            id: 'b4',
            kind: 'dialogue',
            speakerId: 'c_chen',
            speaker: '陈默',
            emotion: '苦笑',
            conditions: 'clue >= 1',
            text: '你居然真去码头翻出了午夜通话记录……我认栽。',
          },
          {
            id: 'b5',
            kind: 'dialogue',
            speakerId: 'c_lin',
            speaker: '林警官',
            emotion: '沉稳',
            text: '现在签字还不晚。',
          },
        ],
        dialogue: [],
        choices: [
          { id: 'ch_to_end', nodeId: 'n_return_room', text: '收网结案', order: 0, targetNodeId: 'n_end', conditions: '', variableEffects: '' },
        ],
        durationSeconds: 50,
        notes: '',
      },
      {
        id: 'n_end',
        title: '破晓收网',
        type: 'ending',
        actId: 'act1',
        order: 3,
        position: { x: 600, y: 0 },
        emotionFunction: { emotionIn: '释然', emotionOut: '余韵', playerEmotion: '满足', tension: 3 },
        systemFunction: { variablesRead: ['trust'], variablesWrite: [], requirements: '' },
        sceneHeader: { interior: 'EXT', location: '市局大院', timeOfDay: 'DAWN' },
        sceneDesc: '晨光刺破海雾。',
        beats: [{ id: 'b6', kind: 'action', shot: 'WS', text: '警车驶出市局大院，海雾渐散。' }],
        dialogue: [],
        choices: [],
        durationSeconds: 30,
        notes: '',
      },
    ],
    endings: [
      {
        id: 'end_true',
        nodeId: 'n_end',
        title: '真结局：铁证如山',
        type: 'secret',
        description: '成功锁定幕后黑手。',
        conditions: 'clue >= 1 && trust >= 1',
        variableConditions: [],
        requiredChoiceIds: [],
        reachPath: '',
      },
      {
        id: 'end_norm',
        nodeId: 'n_end',
        title: '普通结局：疑云未散',
        type: 'neutral',
        description: '证据链尚留缺口。',
        conditions: '',
        variableConditions: [],
        requiredChoiceIds: [],
        reachPath: '',
      },
    ],
    lastValidation: null,
    directorReview: null,
  })
}

test('1. 独立单文件 HTML5 可玩样片：零外部网络依赖，安全转义 </script> 注入，完整携带原语数据', () => {
  const project = makeSampleProject()
  const html = buildPlayableHtml(project)

  assert.ok(html.startsWith('<!DOCTYPE html>'))
  assert.ok(html.includes('雾港暗线 · 可玩互动样片'))
  // 零外部 CDN 脚本或外链样式表，确保离线双击 100% 可运行
  assert.ok(!/<script[^>]+src=/i.test(html), '严禁包含外部 script src')
  assert.ok(!/<link[^>]+rel=["']stylesheet["']/i.test(html), '严禁包含外部 CSS 外链')

  // 验证恶意台词中的 </script> 绝不会截断内联 JSON script 标签
  const scriptCloseCount = (html.match(/<\/script>/gi) ?? []).length
  assert.equal(scriptCloseCount, 2, '整份 HTML 只能有数据块与播放器引擎 2 处合法 </script> 闭合标签')
  assert.ok(safeJsonForInlineScript({ x: '</script>' }).includes('\\u003c/script\\u003e'))

  // 提取内嵌数据包反序列化校验原语完整性
  const dataMatch = html.match(/<script id="fg-project-data" type="application\/json">([\s\S]*?)<\/script>/)
  assert.ok(dataMatch, '应内嵌 fg-project-data 数据块')
  const embedded = JSON.parse(dataMatch[1])
  assert.equal(embedded.nodes.length, 4)
  assert.equal(embedded.nodes[0].choiceTimer.seconds, 8)
  assert.equal(embedded.nodes[0].choices[0].lockedHint, '需先前往码头搜集通话记录')
  assert.equal(embedded.nodes[0].choices[0].once, true)
})

test('2. Fountain 文学剧本与实拍场地顺场表：按「内外景 + 场地 + 时段」自动合并跨分支场次、演员与道具线索', () => {
  const project = makeSampleProject()
  const fountain = buildFountainScreenplay(project)
  assert.match(fountain, /^Title: 雾港暗线$/m)
  assert.ok(fountain.includes('.INT. 市局三号审讯室 - NIGHT'))
  assert.ok(fountain.includes('@林警官'))
  assert.ok(fountain.includes('(冷冽)'))
  assert.ok(fountain.includes('[[路线回响条件: clue >= 1]]'))
  assert.ok(fountain.includes('互动抉择点（限时 8 秒）'))

  const printHtml = buildPrintableScreenplayHtml(project)
  assert.ok(printHtml.includes('@page { size: A4;'))
  assert.ok(printHtml.includes('window.print()'))

  // 4 场戏里 n_start 与 n_return_room 都在「INT + 市局三号审讯室 + NIGHT」，应合并为同一实拍统筹组！
  const breakdown = buildLocationShootBreakdown(project)
  assert.equal(breakdown.length, 3, '4 场戏应合并为 3 个独立实拍景别时段组')
  const mainRoom = breakdown[0]
  assert.equal(mainRoom.location, '市局三号审讯室')
  assert.equal(mainRoom.scenes.length, 2, '三号审讯室应合并开场与摊牌 2 场戏')
  assert.equal(mainRoom.totalDurationSeconds, 110)
  assert.deepEqual(mainRoom.castNames.sort(), ['林警官', '陈默'].sort())
  assert.ok(mainRoom.propsAndClues.includes('[道具] 带血录音笔'))
  assert.ok(mainRoom.propsAndClues.includes('[线索] 午夜通话记录'))

  const csv = buildShootingScheduleCsv(project)
  assert.equal(csv.charCodeAt(0), 0xfeff, 'CSV 必须带 UTF-8 BOM 供 Excel 直开不乱码')
  assert.ok(csv.includes('市局三号审讯室'))

  const md = buildShootingScheduleMarkdown(project)
  assert.ok(md.includes('共合并 **4** 个分支场次至 **3** 个独立实拍景别时段组'))
})

test('3. AI 漫剧分镜与 TTS 配音包：逐拍拆解景别、画面提示词、角色声纹特征与限时悬停点', () => {
  const project = makeSampleProject()
  const pack = buildStoryboardTtsPack(project)

  assert.equal(pack.schema, 'filmgame.storyboard-tts-pack.v1')
  assert.equal(pack.totalScenes, 4)
  assert.equal(pack.totalShots, 6)
  assert.equal(pack.totalTtsLines, 3)
  assert.equal(pack.voiceProfiles.length, 2)
  assert.equal(pack.voiceProfiles[0].voiceStyle, '冷峻短句，压低嗓音')

  const firstScene = pack.scenes[0]
  assert.equal(firstScene.shots[0].shotScale, 'CU')
  assert.equal(firstScene.shots[0].sfx, '电流滋滋声')
  assert.ok(firstScene.shots[1].visualPrompt.includes('黑色风衣，左眉有旧伤疤'))
  assert.equal(firstScene.shots[1].tts.speaker, '林警官')
  assert.equal(firstScene.shots[1].tts.emotion, '冷冽')
  assert.equal(firstScene.interactiveHold.choiceTimerSeconds, 8)

  const echoShot = pack.scenes[2].shots[0]
  assert.equal(echoShot.routeCondition, 'clue >= 1')

  const ttsCsv = buildTtsLinesCsv(project)
  assert.equal(ttsCsv.charCodeAt(0), 0xfeff)
  assert.ok(ttsCsv.includes('TTS_S01_01'))
  assert.ok(ttsCsv.includes('冷峻短句，压低嗓音'))
})

test('4. 升级版 Ink 导出：输出完整动作音效正文、条件回响节拍、* 单次选项与同节点多结局条件块', () => {
  const project = makeSampleProject()
  const ink = buildInkSource(project)

  assert.ok(ink.includes('（CU · 桌上的带血录音笔红灯微闪。） # sfx:电流滋滋声'), '首拍动作正文与原生 Ink # sfx 标签必须完整输出')
  assert.ok(ink.includes('* [出示午夜通话记录逼问]'), 'once 选项必须导出为 * 单次语法')
  assert.ok(ink.includes('+ [转赴旧码头核查基站]'), '常规选项保持 + 语法')
  assert.ok(ink.includes('{ clue >= 1:\n  陈默: 你居然真去码头翻出了午夜通话记录……我认栽。\n}'), '节拍级路线条件应输出为 Ink 条件块')
  assert.ok(ink.includes('{ (clue >= 1 && trust >= 1):\n  [结局 · 真结局：铁证如山] 成功锁定幕后黑手。\n}') || ink.includes('{ clue >= 1 && trust >= 1:\n  [结局 · 真结局：铁证如山] 成功锁定幕后黑手。\n}'))
})
