// 美剧编剧室（Writers' Room）各岗位提示词模板：
// 模拟真实美剧编剧室协作：主编剧（Showrunner）定节拍 → 角色/事件/对白/衔接四位专职副编剧分头编写 → 主编剧统稿润色。
import type { WorldAnchor, Variable } from '../../types/project.ts'
import type {
  RoomBeatSheet,
  StaffCharacterDraft,
  StaffEventDraft,
  StaffDialogueDraft,
  StaffContinuityDraft,
} from './schemas.ts'

export interface WritersRoomPromptParams {
  worldAnchor: WorldAnchor | null
  variables: Variable[]
  briefing: string
  isEndingNode: boolean
  isMergePoint: boolean
  instruction?: string
  existingBeatsText?: string
}

function worldHeader(world: WorldAnchor | null, variables: Variable[]): string {
  const w = world ?? { storyCore: '', theme: '', genre: '', worldRules: '' }
  const varLine = variables.length > 0
    ? `\n【全局追踪变量（条件表达式仅可使用这些英文标识符）】${variables.map(v => `${v.name}(${v.type}, ${v.description || '无描述'})`).join('、')}`
    : ''
  return `【故事核】${w.storyCore}\n【核心主题】${w.theme}\n【类型/风格】${w.genre}\n【世界硬规则】${w.worldRules}${varLine}`
}

/** Step 1 · 主编剧破题会 */
export function buildShowrunnerBreakPrompt(p: WritersRoomPromptParams): string {
  const userNote = p.instruction ? `\n【总导演/人类编剧最高指示（必须优先贯彻）】${p.instruction}\n` : ''
  return `你是美剧编剧室的主编剧（Showrunner），正在主持本场互动影游戏份的破题围读会。
只输出纯 JSON，禁止 Markdown 代码块或额外解释。

${worldHeader(p.worldAnchor, p.variables)}

${p.briefing}
${userNote}${p.existingBeatsText ? `\n【当前场次旧稿（本次需在此基础上升级修订）】\n${p.existingBeatsText}\n` : ''}
【主编剧破题任务】
1. centralConflict：一句话钉死本场两股力量的正面或暗流对抗（谁想从谁身上拿走什么？阻碍是什么？）
2. powerShiftMoment：本场权力天平在哪一瞬间发生逆转？（场景结束时的权力归属必须与开场不同）
3. macguffinOrProp：本场承载张力的具体视觉物件/线索/环境细节（摄影机拍得到的东西）
4. 向四位副编剧下达互不重叠的精确指令：
   - characterDirective：给角色心理副编剧（谁在掩饰什么伤痛/谎言，严禁触碰哪条未知秘密）
   - eventDirective：给事件场面副编剧（空间站位如何体现压迫感，穿插哪 2-3 个关键镜头动作/音效）
   - dialogueDirective：给对白副编剧（各角色语言节奏反差，哪句潜台词实现权力反转）
   - continuityDirective：给衔接副编剧（开场第 1 拍如何死咬上一场末尾余震${p.isMergePoint ? '，如何为不同汇入路线设计差异化条件回响' : ''}，场末最后 1 拍如何悬停在玩家抉择点上）

输出模板：
{"centralConflict":"...","powerShiftMoment":"...","macguffinOrProp":"...","characterDirective":"...","eventDirective":"...","dialogueDirective":"...","continuityDirective":"..."}`
}

/** Step 2a · 角色心理副编剧 */
export function buildStaffCharacterPrompt(p: WritersRoomPromptParams, sheet: RoomBeatSheet): string {
  return `你是编剧室的【角色与心理副编剧】。你的唯一职责是守护在场角色的心理真实性、潜台词动机与认知边界（严防角色说出上帝视角的穿帮话）。
只输出纯 JSON，禁止 Markdown 代码块。

${worldHeader(p.worldAnchor, p.variables)}

${p.briefing}

【主编剧破题指令】
核心冲突：${sheet.centralConflict}
权力逆转点：${sheet.powerShiftMoment}
你的专项任务：${sheet.characterDirective}

输出要求：
- emotionIn / emotionOut 必须有鲜明的戏剧位移（不可同义重复）
- internal_lie：本场驱动主角/核心角色防御行为的内心自欺谎言
- fear：此刻最不敢面对的心理真相
- characterTactics：每个在场角色用语言实施的战术行为（诱供/转移/施压/装傻…）与防御姿态
- epistemicGuardCheck：列出本场各角色绝对不知道、对白中严禁泄露的信息要点

输出模板：
{"emotionIn":"...","emotionOut":"...","playerEmotion":"...","tension":7,"internal_lie":"...","fear":"...","characterTactics":[{"name":"角色名","subtextGoal":"潜台词战术目标","defensePosture":"压力下的语言防御特征"}],"epistemicGuardCheck":["防穿帮红线1"]}`
}

/** Step 2b · 事件与视听调度副编剧 */
export function buildStaffEventPrompt(p: WritersRoomPromptParams, sheet: RoomBeatSheet): string {
  return `你是编剧室的【事件与视听场面副编剧】。互动影游不是广播剧，你负责用镜头语言、空间走位、道具交互与音效把戏剧张力视觉化。
只输出纯 JSON，禁止 Markdown 代码块。

${worldHeader(p.worldAnchor, p.variables)}

${p.briefing}

【主编剧破题指令】
核心冲突：${sheet.centralConflict}
权力逆转点：${sheet.powerShiftMoment}
核心物件/细节：${sheet.macguffinOrProp ?? '自选具体物件'}
你的专项任务：${sheet.eventDirective}

输出要求：
- sceneHeader：标准影视场头（interior: INT/EXT/INT/EXT, location: 具体场景地点, timeOfDay: DAY/NIGHT/DAWN/DUSK/CONTINUOUS）
- sceneDesc：2-3 句纯摄影机可见的建置画面（不少于 70 字，禁止写“气氛紧张/她很害怕”等抽象心理词，必须写光影、空间距离与身体小动作）
- actionBeats：设计 2-4 个穿插在对白之间的关键视觉/音效动作节拍（shot 取值 CU/MCU/MS/WS/POV/INSERT）

输出模板：
{"sceneHeader":{"interior":"INT","location":"具体地点","timeOfDay":"NIGHT"},"sceneDesc":"摄影机可见的画面建置...","actionBeats":[{"timing":"opening","shot":"CU","sfx":"低频电流声","text":"具体可见的动作或镜头特写"}]}`
}

/** Step 2c · 对白主笔副编剧 */
export function buildStaffDialoguePrompt(p: WritersRoomPromptParams, sheet: RoomBeatSheet): string {
  const minLines = p.isEndingNode ? 4 : 6
  return `你是编剧室的【对白主笔副编剧】（Robert McKee 级潜台词专家）。
只输出纯 JSON，禁止 Markdown 代码块。

${worldHeader(p.worldAnchor, p.variables)}

${p.briefing}

【主编剧破题指令】
核心冲突：${sheet.centralConflict}
权力逆转点：${sheet.powerShiftMoment}
你的专项任务：${sheet.dialogueDirective}

【对白铁律】
1. 只允许【本场在场角色档案】中的角色开口，speaker 必须原样使用角色名；严禁使用各角色档案中的【禁用词】！
2. 对白即战术行动，禁止直白陈述情绪或自我介绍背景（冰山定律）；至少一人言不由衷。
3. 长短句呼吸交替：情绪施压与权力翻转处必须用 ≤6 字的短句斩断，严禁全员腔调雷同。
4. 共撰写 ${minLines}-10 句核心交锋台词（delivery 可选 NORMAL / VO / OS / WHISPER，电话那头用 OS，内心独白用 VO）。

输出模板：
{"lines":[{"speaker":"角色名","emotion":"外在神态（2-4字）","delivery":"NORMAL","text":"台词正文"}],"killerLine":"全场最刺痛人心的一句核心台词"}`
}

/** Step 2d · 衔接与连续性场记副编剧 */
export function buildStaffContinuityPrompt(p: WritersRoomPromptParams, sheet: RoomBeatSheet): string {
  return `你是编剧室的【衔接与连续性场记副编剧（Script Coordinator）】。你的使命是彻底消灭场与场之间的叙事脱节与汇合穿帮！
只输出纯 JSON，禁止 Markdown 代码块。

${worldHeader(p.worldAnchor, p.variables)}

${p.briefing}

【主编剧破题指令】
你的专项任务：${sheet.continuityDirective}

【衔接设计规范】
1. openingBridgeBeat：紧咬【前情接力账本】中上一场末尾实况与玩家刚选的选项代价，写出本场第 1 拍切入画面或台词（绝不能像失忆一样重新寒暄）。
2. conditionalEchoBeats：${p.isMergePoint
    ? '本场是多路线汇合点！必须针对不同来路写出 1-2 条带合法 conditions 表达式（仅限英文变量名 + >=/<=/>/</==/!= + 数字/字符串，如 "trust >= 1"）的专属动作或台词回响，让玩家感知自己的来路被世界记住了！'
    : '若上下文中存在可回响的变量状态，可写 0-1 条带合法 conditions 表达式的细节回响；无需回响则输出空数组 []。'}
3. closingCliffhangerBeat：${p.isEndingNode
    ? '本场是结局节点：写出留有余韵与宿命回响的终格画面或定场台词。'
    : '紧盯【场末收束靶心】的玩家选项，写出本场最后 1 拍悬停时刻（画面或逼问台词），把玩家逼到不得不立刻做出选择的悬崖边！'}
4. continuity：更新本场动态场记账本（entrySituation、exitHook、本场新揭晓事实 revealedFacts、角色状态变化 characterShifts），供下游场次无缝接棒。

输出模板：
{"openingBridgeBeat":{"kind":"action","shot":"MCU","text":"紧接上场的切入拍"},"conditionalEchoBeats":${p.isMergePoint ? '[{"conditions":"trust >= 1","kind":"dialogue","speaker":"角色名","emotion":"冷淡","text":"对应某条来路的专属回响台词"}]' : '[]'},"closingCliffhangerBeat":{"kind":"dialogue","speaker":"角色名","emotion":"紧逼","text":"顶到选项前的悬停尾拍"},"continuity":{"entrySituation":"本场切入状态","exitHook":"留给下场的未决钩子","revealedFacts":["本场新确认的事实"],"characterShifts":{"角色名":"本场后的立场或情绪位移"}}}`
}

/** Step 3 · 主编剧统稿合成 */
export function buildShowrunnerSynthesizePrompt(
  p: WritersRoomPromptParams,
  sheet: RoomBeatSheet,
  drafts: {
    character?: StaffCharacterDraft | null
    event?: StaffEventDraft | null
    dialogue?: StaffDialogueDraft | null
    continuity?: StaffContinuityDraft | null
  },
): string {
  const minDialogue = p.isEndingNode ? 4 : 6
  const userNote = p.instruction ? `\n【人类编剧最高修订指令（终稿必须100%兑现）】${p.instruction}\n` : ''
  return `你是美剧编剧室的主编剧（Showrunner），四位专职副编剧已交回分岗草稿。现在由你亲自统稿（Rewrite & Polish），合成一场浑然一体、可直接交付拍摄与互动试玩的视听节拍剧本！
只输出纯 JSON，禁止 Markdown 代码块。

${worldHeader(p.worldAnchor, p.variables)}

${p.briefing}
${userNote}
【破题大纲】${JSON.stringify(sheet)}
【角色心理岗交稿】${JSON.stringify(drafts.character ?? {})}
【事件场面岗交稿】${JSON.stringify(drafts.event ?? {})}
【对白主笔岗交稿】${JSON.stringify(drafts.dialogue ?? {})}
【衔接场记岗交稿】${JSON.stringify(drafts.continuity ?? {})}

【主编剧统稿铁律】
1. 严禁机械拼接！将开场切入拍、条件回响拍、镜头动作拍（kind="action"）与角色交锋对白拍（kind="dialogue"）按真实影视剪辑节奏有机交织成 beats 数组（总计 8-15 拍，其中 kind="dialogue" 不少于 ${minDialogue} 拍）。
2. 若提供了【全剧文风标尺】，终稿的镜头冷峻度、句子长短节奏必须与标尺高度统一；彻底删掉任何 AI 腔、填充寒暄或重复解释。
3. 严查防穿帮：核对角色心理岗与连续性护栏列出的红线，删改任何超出角色当前知情范围的台词，严禁出现禁用词。
4. 节拍的 conditions 字段：常规必播节拍留空或不填；路线差异回响节拍保留合法条件式（如 "trust >= 1"，仅用已声明英文变量名，禁止写中文变量名或自然语言）。
5. 最后一拍必须精准停在【场末收束靶心】的抉择压力最高点（结局场则停在余韵定格）。

输出格式（严格匹配字段名）：
{"sceneHeader":{"interior":"INT","location":"地点","timeOfDay":"NIGHT"},"sceneDesc":"70字以上纯摄影机画面建置","emotionFunction":{"emotionIn":"...","emotionOut":"...","playerEmotion":"...","tension":7,"internal_lie":"...","fear":"..."},"beats":[{"kind":"action","shot":"CU","sfx":"可选音效","text":"镜头动作描写"},{"kind":"dialogue","speaker":"角色名","emotion":"神态","delivery":"NORMAL","conditions":"","text":"台词"}],"continuity":{"entrySituation":"...","exitHook":"...","revealedFacts":[],"characterShifts":{}}}`
}

/** Tier-2 普通推进场：带完整连续性账本与角色知识库的单跳快速统稿 */
export function buildFastTrackScenePrompt(p: WritersRoomPromptParams): string {
  const minDialogue = p.isEndingNode ? 4 : 6
  const userNote = p.instruction ? `\n【人类编剧修改指令（最高优先级）】${p.instruction}\n` : ''
  return `你是美剧编剧室的执行主编剧，正在为一场推进场次快速统稿，在保持极高戏剧张力的同时确保与前后场无缝咬合。
只输出纯 JSON，禁止 Markdown 代码块。

${worldHeader(p.worldAnchor, p.variables)}

${p.briefing}
${userNote}${p.existingBeatsText ? `\n【当前场次旧稿（需按指令修订）】\n${p.existingBeatsText}\n` : ''}
【编剧室合成规范】
1. 紧咬前情：开场第 1 拍必须直接承接【前情接力账本】中上一场的末尾动作/台词与选项后果，禁止断片或空洞寒暄。
2. 视听混排：beats 数组由 2-3 个摄影机可见的动作镜头拍（kind="action"，带 shot 如 CU/MCU/MS/WS）与 ${minDialogue}-9 个潜台词交锋对白拍（kind="dialogue"）交替组成。
3. 严守人设与认知护栏：仅限在场角色发言，严格遵守各角色声纹与禁用词，绝不触碰防穿帮红线中的未知真相。
4. 场末顶压：最后 1 拍把冲突精准推向【场末收束靶心】的玩家选项，不提前闭合情绪；同步输出 continuity 场记供下一场接力。

输出格式（严格匹配字段名）：
{"sceneHeader":{"interior":"INT","location":"地点","timeOfDay":"NIGHT"},"sceneDesc":"70字以上纯摄影机画面建置","emotionFunction":{"emotionIn":"...","emotionOut":"...","playerEmotion":"...","tension":6,"internal_lie":"...","fear":"..."},"beats":[{"kind":"action","shot":"MCU","text":"镜头动作描写"},{"kind":"dialogue","speaker":"角色名","emotion":"神态","delivery":"NORMAL","text":"台词"}],"continuity":{"entrySituation":"...","exitHook":"...","revealedFacts":[],"characterShifts":{}}}`
}
