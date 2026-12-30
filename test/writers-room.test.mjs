// Phase 1 后台静默美剧编剧室（LangGraph StateGraph）与 v3 条件节拍导出单测：
// 覆盖：1) Tier-1 主编剧破题 → 四岗并行扇出 → 主编剧统稿完整链路；
// 2) 单个副编剧异常降级容错；3) Tier-2 普通场次快速连续性通道；
// 4) 统稿 StoryBeat[] 自动绑定 speakerId 与条件 AST，并投影兼容 dialogue[] 与 .ink 条件导出。
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { runWritersRoom } from '../lib/ai/lg-writers-room.ts'
import { buildInkSource } from '../lib/export/ink.ts'
import { migrateProject } from '../lib/schema/migrations.ts'

function createWritersRoomFixture() {
  const doc = {
    id: 'proj_wr',
    title: '暗潮',
    createdAt: '2026-12-30',
    updatedAt: '2026-12-30',
    currentPhase: 'workshop',
    schemaVersion: 3,
    aiMode: 'thinking',
    worldAnchor: {
      storyCore: '在限时封锁前找出电报大楼内鬼',
      theme: '信任与背叛',
      genre: '都市谍战',
      worldRules: '1998 年暴雨中的旧电报大楼，外部通讯中断',
      durationMinutes: 30,
      endingCount: 2,
      relations: [
        { id: 'rel1', fromId: 'char_gu', toId: 'char_su', publicStance: '上下级搭档', privateTension: '互相怀疑对方截留了密电' },
      ],
      loreEntries: [
        { id: 'lore1', name: '断码密电纸带', category: 'clue', summary: '被烧毁一半的纸带', secretTruth: '末尾留有苏岚的私人校验码', revealNodeId: 'node_merge' },
      ],
    },
    characters: [
      {
        id: 'char_gu',
        name: '顾言',
        role: 'protagonist',
        motivation: '洗清冤屈',
        relationship: '行动组长',
        voiceProfile: {
          vocabulary: '简短冷硬',
          speaking_rhythm: '反问与短句',
          lie_tells: '越危险语速越慢',
          sample_lines: ['把枪放下，我们算算时间。'],
          forbidden_words: ['亲爱的', '绝对没问题'],
        },
      },
      {
        id: 'char_su',
        name: '苏岚',
        role: 'antagonist',
        motivation: '掩护真正接头人撤离',
        relationship: '译电员',
      },
    ],
    variables: [
      { id: 'var_trust', name: 'trust', type: 'counter', defaultValue: '0', description: '搭档信任度' },
    ],
    chapters: [{ id: 'ch1', title: '第一章', order: 0, summary: '' }],
    acts: [{ id: 'act1', chapterId: 'ch1', title: '第一幕', order: 0, summary: '', nodeIds: ['node_a', 'node_b', 'node_linear', 'node_merge'] }],
    nodes: [
      {
        id: 'node_a',
        title: '机房截获',
        type: 'start',
        actId: 'act1',
        order: 0,
        position: { x: 0, y: 0 },
        emotionFunction: { emotionIn: '冷静', emotionOut: '起疑', playerEmotion: '紧迫', tension: 6 },
        systemFunction: { variablesRead: [], variablesWrite: ['trust'], requirements: '' },
        sceneDesc: '老式电传打字机在暗室里哒哒作响。',
        dialogue: [{ id: 'd_a1', speaker: '顾言', speakerId: 'char_gu', emotion: '冷淡', text: '纸带少了最后三寸。' }],
        choices: [
          { id: 'ca', nodeId: 'node_a', text: '替苏岚隐瞒上报', order: 0, targetNodeId: 'node_merge', conditions: '', variableEffects: 'trust + 1' },
          { id: 'cb', nodeId: 'node_a', text: '先去档案室核对', order: 1, targetNodeId: 'node_linear', conditions: '', variableEffects: '' },
        ],
        durationSeconds: 45,
        notes: '',
      },
      {
        id: 'node_b',
        title: '走廊封锁',
        type: 'normal',
        actId: 'act1',
        order: 1,
        position: { x: 0, y: 100 },
        emotionFunction: { emotionIn: '焦灼', emotionOut: '决断', playerEmotion: '压迫', tension: 7 },
        systemFunction: { variablesRead: [], variablesWrite: ['trust'], requirements: '' },
        sceneDesc: '铁闸门缓缓落下。',
        dialogue: [{ id: 'd_b1', speaker: '苏岚', speakerId: 'char_su', emotion: '戒备', text: '你刚才不该当众搜我的抽屉。' }],
        choices: [
          { id: 'cb_merge', nodeId: 'node_b', text: '押送苏岚进审讯间', order: 0, targetNodeId: 'node_merge', conditions: '', variableEffects: 'trust - 1' },
        ],
        durationSeconds: 45,
        notes: '',
      },
      {
        id: 'node_linear',
        title: '档案室过道',
        type: 'normal',
        actId: 'act1',
        order: 2,
        position: { x: 100, y: 50 },
        emotionFunction: { emotionIn: '试探', emotionOut: '笃定', playerEmotion: '好奇', tension: 5 },
        systemFunction: { variablesRead: [], variablesWrite: [], requirements: '' },
        sceneDesc: '',
        dialogue: [],
        choices: [
          { id: 'clin_end', nodeId: 'node_linear', text: '推门进入', order: 0, targetNodeId: 'node_b', conditions: '', variableEffects: '' },
        ],
        durationSeconds: 30,
        notes: '顾言独自查看灰尘脚印',
      },
      {
        id: 'node_merge',
        title: '审讯间摊牌',
        type: 'merge',
        actId: 'act1',
        order: 3,
        position: { x: 200, y: 100 },
        castIds: ['char_gu', 'char_su'],
        emotionFunction: { emotionIn: '', emotionOut: '', playerEmotion: '', tension: 0 },
        systemFunction: { variablesRead: ['trust'], variablesWrite: [], requirements: '' },
        sceneDesc: '',
        dialogue: [],
        choices: [],
        durationSeconds: 60,
        notes: '两条路线汇合后的正面交锋',
      },
    ],
    endings: [],
    scalePlanOptions: [],
    selectedScalePlanId: null,
  }
  return migrateProject(doc)
}

test('Tier-1 完整编剧室：主编剧破题 → 四岗并行扇出（含单岗容错）→ 统稿合成并完成变量/角色引用绑定', async () => {
  const project = createWritersRoomFixture()
  const callOrder = []

  const mockRunner = async ({ actionKey, prompt }) => {
    if (actionKey === 'writers_room:break') {
      callOrder.push('break')
      assert.match(prompt, /多路线汇合回响指令（MERGE 节点强制要求）/)
      return {
        centralConflict: '顾言试图用残存纸带逼出苏岚的私人校验码，苏岚反指发报时间差',
        powerShiftMoment: '苏岚点出顾言刚才替她隐瞒纸带本身就是违规',
        macguffinOrProp: '烧焦一半的电报纸带与墙角红色内线电话',
        characterDirective: '顾言保持冷硬试探，严禁使用禁用词',
        eventDirective: '顶灯冷光压迫，突出纸带特写与电话铃炸响',
        dialogueDirective: '短句交锋，在校验码一句完成反转',
        continuityDirective: '区分机房隐瞒与走廊搜查两条来路的开场回响',
      }
    }

    if (actionKey === 'writers_room:staff') {
      if (prompt.includes('【角色与心理副编剧】')) {
        callOrder.push('staff:character')
        return {
          emotionIn: '戒备试探',
          emotionOut: '惊疑骤起',
          playerEmotion: '屏息凝神',
          tension: 8,
          internal_lie: '只要守住口风就能拖到天亮',
          fear: '真正接头人已被包围',
          characterTactics: [
            { name: '顾言', subtextGoal: '用半截纸带诈出校验码', defensePosture: '公事公办短句施压' },
          ],
          epistemicGuardCheck: ['不得泄露封锁线外的接应地点'],
        }
      }
      if (prompt.includes('【事件与视听场面副编剧】')) {
        callOrder.push('staff:event')
        // 模拟单岗偶发超时/解析失败，验证编剧室图具备单岗降级容错，不中断整场生成
        throw new Error('simulated transient staffEvent failure')
      }
      if (prompt.includes('【对白主笔副编剧】')) {
        callOrder.push('staff:dialogue')
        return {
          lines: [
            { speaker: '苏岚', emotion: '低声试探', delivery: 'WHISPER', text: '刚才在机房，你明明看见那截灰烬了，为什么替我瞒下来？' },
            { speaker: '顾言', emotion: '克制压迫', delivery: 'NORMAL', text: '最后三寸纸带上的校验码，只有你的指法打得出来。' },
          ],
          killerLine: '最后三寸纸带上的校验码，只有你的指法打得出来。',
        }
      }
      if (prompt.includes('【衔接与连续性场记副编剧')) {
        callOrder.push('staff:continuity')
        return {
          openingBridgeBeat: { kind: 'action', shot: 'MCU', text: '审讯间铁门刚落锁，两人衣角还带着走廊的潮气。' },
          conditionalEchoBeats: [
            { conditions: 'trust >= 1', kind: 'dialogue', speaker: '苏岚', emotion: '低声试探', text: '你刚才替我瞒下纸带，想要什么交换？' },
          ],
          closingCliffhangerBeat: { kind: 'action', shot: 'INSERT', text: '话音未落，红色内线电话骤然刺耳响起。' },
          continuity: {
            entrySituation: '顾言与苏岚在封锁后的审讯间单独对峙',
            exitHook: '红色内线电话突然响起打断摊牌',
            revealedFacts: ['纸带末尾带有苏岚指法特征'],
            characterShifts: { 苏岚: '从防备转为试探顾言底线' },
          },
        }
      }
    }

    if (actionKey === 'writers_room:synthesize') {
      callOrder.push('synthesize')
      return {
        sceneHeader: { interior: 'INT', location: '电报大楼审讯间', timeOfDay: 'NIGHT' },
        sceneDesc: '惨白顶灯悬在铁桌正上方，雨声隔着水泥墙闷响。',
        emotionFunction: {
          emotionIn: '戒备试探',
          emotionOut: '惊疑骤起',
          playerEmotion: '屏息凝神',
          tension: 8,
          internal_lie: '只要守住口风就能拖到天亮',
          fear: '真正接头人已被包围',
        },
        beats: [
          { kind: 'action', shot: 'CU', sfx: '金属锁舌弹入', text: '顾言把烧焦一半的电报纸带按在铁桌正中。' },
          { kind: 'dialogue', speaker: '苏岚', emotion: '低语试探', delivery: 'WHISPER', text: '刚才在机房替我瞒下来，现在才关起门算账？', conditions: 'trust >= 1' },
          { kind: 'dialogue', speaker: '苏岚', emotion: '冷笑', delivery: 'NORMAL', text: '当众翻完我的抽屉，现在终于肯单独审我了？', conditions: 'trust < 1' },
          { kind: 'dialogue', speaker: '顾言', emotion: '冷硬', delivery: 'NORMAL', text: '最后三寸纸带的校验码，全楼只有你的指法打得出来。' },
          { kind: 'action', shot: 'INSERT', sfx: '内线电话铃炸响', text: '墙角红色内线电话毫无征兆地刺耳响起。' },
        ],
        continuity: {
          entrySituation: '封锁令下达后两人在审讯间首次正面对质',
          exitHook: '神秘内线电话打断审讯',
          revealedFacts: ['纸带残片指向苏岚的私人指法'],
          characterShifts: { 苏岚: '防线松动' },
        },
      }
    }

    throw new Error(`unexpected actionKey: ${actionKey}`)
  }

  const res = await runWritersRoom(project, 'node_merge', { runner: mockRunner })

  assert.equal(res.tier, 'full_room')
  assert.equal(callOrder[0], 'break', '必须先由主编剧破题')
  assert.equal(callOrder[callOrder.length - 1], 'synthesize', '必须最后由主编剧统稿')
  assert.equal(callOrder.filter(s => s.startsWith('staff:')).length, 4, '四岗副编剧必须全部扇出执行')
  assert.equal(res.warnings.length, 1, '事件副编剧降级应记录 1 条静默告警而不中断统稿')

  // 验证引用绑定与兼容投影
  assert.equal(res.patch.beats.length, 5)
  assert.equal(res.patch.dialogue.length, 3, '3 条对白拍应无损投影至兼容 dialogue[]')
  const echoBeat = res.patch.beats[1]
  assert.equal(echoBeat.kind, 'dialogue')
  assert.equal(echoBeat.speakerId, 'char_su', '说话人应自动绑定到角色 ID char_su')
  assert.ok(echoBeat.cond, '条件回响节拍应自动解析绑定 cond AST')
  assert.deepEqual(res.patch.castIds, ['char_gu', 'char_su'])

  // 验证写入节点后导出 Ink 脚本包含条件分支块与镜头动作行
  const updatedProject = {
    ...project,
    nodes: project.nodes.map(n => (n.id === 'node_merge' ? { ...n, ...res.patch } : n)),
  }
  const ink = buildInkSource(updatedProject)
  assert.match(ink, /\{ trust >= 1:\n  苏岚: 刚才在机房替我瞒下来，现在才关起门算账？\n\}/)
  assert.match(ink, /（CU · 顾言把烧焦一半的电报纸带按在铁桌正中。）/)
})

test('Tier-2 快速连续性通道：普通推进场单跳统稿，同样继承角色档案与前驱末尾台词', async () => {
  const project = createWritersRoomFixture()
  const calls = []

  const mockRunner = async ({ actionKey, prompt }) => {
    calls.push(actionKey)
    assert.equal(actionKey, 'writers_room:fast_track')
    assert.match(prompt, /纸带少了最后三寸/, '快写通道也必须携带前驱场次的真实末尾对白')
    assert.match(prompt, /绝对没问题/, '快写通道也必须携带角色的禁用词声纹护栏')
    return {
      sceneDesc: '昏黄应急灯照亮积灰的档案架过道。',
      emotionFunction: { emotionIn: '警觉', emotionOut: '锁定目标', playerEmotion: '追踪感', tension: 6 },
      beats: [
        { kind: 'action', shot: 'POV', text: '顾言俯身查看地板上一串尚未干透的湿脚印。' },
        { kind: 'dialogue', speaker: '顾言', emotion: '低沉自语', delivery: 'WHISPER', text: '五分钟前刚有人来翻过底档。' },
      ],
      continuity: {
        entrySituation: '从机房追查至此',
        exitHook: '湿脚印径直通往走廊封锁门',
      },
    }
  }

  const res = await runWritersRoom(project, 'node_linear', { runner: mockRunner })
  assert.equal(res.tier, 'fast_track')
  assert.deepEqual(calls, ['writers_room:fast_track'], '普通过渡场只应触发 1 次快写统稿调用')
  assert.equal(res.patch.beats.length, 2)
  assert.equal(res.patch.dialogue.length, 1)
  assert.equal(res.patch.dialogue[0].speakerId, 'char_gu')
})
