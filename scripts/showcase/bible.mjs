// 《替罪：死刑复核十二时辰》—— v1.0 全特性旗舰样例：世界锚点、角色知识库、关系矩阵、线索辞典、变量与结局表

export const SHOWCASE_PROJECT_ID = 'tizui-v1'

export function beatAction(id, shot, text, opts = {}) {
  return {
    id,
    kind: 'action',
    shot,
    ...(opts.sfx ? { sfx: opts.sfx } : {}),
    ...(opts.conditions ? { conditions: opts.conditions } : {}),
    text,
  }
}

export function beatLine(id, speakerId, speaker, emotion, text, opts = {}) {
  return {
    id,
    kind: 'dialogue',
    speakerId,
    speaker,
    emotion,
    ...(opts.delivery ? { delivery: opts.delivery } : {}),
    ...(opts.conditions ? { conditions: opts.conditions } : {}),
    text,
  }
}

export function choice(id, nodeId, order, text, targetNodeId, opts = {}) {
  return {
    id,
    nodeId,
    order,
    text,
    targetNodeId,
    conditions: opts.conditions ?? '',
    variableEffects: opts.effects ?? '',
    consequence: opts.consequence ?? '',
    choiceWeight: opts.weight ?? 'light',
    ...(opts.lockedHint ? { lockedHint: opts.lockedHint } : {}),
    ...(opts.once ? { once: true } : {}),
  }
}

export const worldAnchor = {
  storyCore:
    '死刑复核裁定下达前的最后十二小时，辩护律师顾晚发现能救死刑犯沈明平的唯一铁证，竟直指曾救过自己病父、提携自己入行的法学泰斗恩师邱建国。公开铁证意味着恩师入狱、父债黑幕曝光与自身执业资格被吊销；沉默或妥协则将让无辜者在黎明七点被执行死刑。',
  theme: '当程序正义与私人恩义正面相撞，你愿意付出多大代价去换一个陌生人的清白？',
  genre: '律政悬疑 · 犯罪心理 · 道德困境',
  worldRules:
    '1. 距离次日清晨 07:00 死刑核准执行仅剩 12 小时，每一次绕路搜证都会推进时间并惊动利益网。\n2. 邱建国的慈善信托与本市司法、医疗资助盘根错节，正面打草惊蛇会招致证据销毁与督察反制。\n3. 唯有兼具物理原件、证人交叉印证与执法/舆论护航，才能在破晓前敲开高院紧急暂缓执行的铁门。',
  durationMinutes: 60,
  endingCount: 5,
  styleAnchorNodeId: 'n01',
  endingsDesign: [
    {
      id: 'ed_true',
      title: '无瑕之秤',
      type: 'secret',
      description: '拿到五年前报案原始母带且获刑警陆峥布控护航，零道德妥协掀翻宏远黑幕，顾晚主动接受律协利益冲突审查后重获心灵自由。',
      triggerCondition: 'original_tape == 1 && police_trust >= 2 && ethic_compromise == 0',
      avoidCondition: '向邱建国妥协或遗漏暗房母带',
      keyVariable: 'original_tape',
    },
    {
      id: 'ed_good',
      title: '迟到的黎明',
      type: 'good',
      description: '集齐核心证据链在 06:58 拦下死刑执行令，沈明平启动再审；顾晚因父债避嫌违规被暂停执业一年，但守住了底线。',
      triggerCondition: 'clue >= 2',
      avoidCondition: '证据不足或临阵退缩',
      keyVariable: 'clue',
    },
    {
      id: 'ed_neutral',
      title: '带血的活路',
      type: 'neutral',
      description: '接受邱建国的阉割版替罪证明，沈明平改判死缓却终生背负过失污名，真凶继续稳坐慈善神坛。',
      triggerCondition: '在基金会顶层接受替罪交易',
      avoidCondition: '当场撕毁交易或在法院台阶前反悔',
      keyVariable: 'ethic_compromise',
    },
    {
      id: 'ed_bad_early',
      title: '冷库静音',
      type: 'bad',
      description: '第一章末孤身夜闯私人码头冷库遭反锁屏蔽信号，错过整夜申诉窗口。',
      triggerCondition: '孤身夜闯宏远码头三号冷库',
      avoidCondition: '先赴老城暗房取证',
    },
    {
      id: 'ed_bad_late',
      title: '失声的卷宗',
      type: 'bad',
      description: '核心证据链残缺或在听证室最后一问前退缩，清晨七点警笛长鸣，停执令未能签发。',
      triggerCondition: 'clue < 2 或在终审听证室退缩',
      avoidCondition: '补齐证据链并坚持提交全案原件',
      keyVariable: 'clue',
    },
  ],
  relations: [
    {
      id: 'rel_1',
      fromId: 'c_gu',
      toId: 'c_qiu',
      publicStance: '受其资助提携十年的得意门生，公开场合恭敬称呼“邱老师”',
      privateTension: '发现恩师正是五年前码头灭口真凶，恩情瞬间化作勒在脖子上的绞索',
      leverage: '邱建国握有当年违规动用信托替顾父垫付 40 万手术费的原始签批单',
    },
    {
      id: 'rel_2',
      fromId: 'c_qiu',
      toId: 'c_gu',
      publicStance: '欣赏顾晚的理想主义，常以她为法学院青年楷模',
      privateTension: '既惜才又忌惮她死磕到底，试图用合伙人席位与父债豁免将她拉入共谋',
      leverage: '可随时向律协与督察举报顾晚存在重大利益冲突与伪证嫌疑',
    },
    {
      id: 'rel_3',
      fromId: 'c_gu',
      toId: 'c_shen',
      publicStance: '为其免费代理死刑复核五年的法援辩护律师',
      privateTension: '沈明平把最后一丝生机押在顾晚身上，却不知真凶正是顾晚恩师',
      leverage: '沈明平目击了案发夜桂A·0097黑色皇冠轿车的尾灯与后座金丝眼镜侧影',
    },
    {
      id: 'rel_4',
      fromId: 'c_gu',
      toId: 'c_lu',
      publicStance: '法学院同届辩论对手，办案中互不买账的检警与辩方',
      privateTension: '陆峥师父当年在滨江案结案后郁郁而终，两人都在暗查旧卷缺页',
      leverage: '陆峥拥有跨辖区检方紧急专线与特勤警力调动权，但绝不容忍辩方藏私',
    },
    {
      id: 'rel_5',
      fromId: 'c_qiu',
      toId: 'c_zhou',
      publicStance: '慈善基金会长期资助退休司法技术人员家属海外深造',
      privateTension: '以周怀安女儿的基金会职位做软性人质，换取周怀安当年抽换 17 号切片',
      leverage: '周怀安私自留存了未被消磁的五年前电话亭报案原始模拟母带',
    },
    {
      id: 'rel_6',
      fromId: 'c_lu',
      toId: 'c_zhou',
      publicStance: '晚辈刑警对老一辈痕迹鉴定专家的礼节性尊重',
      privateTension: '陆峥早怀疑周怀安提前退休另有隐情，一直在等他开口',
    },
  ],
  loreEntries: [
    {
      id: 'lore_car',
      name: '0097号皇冠报废台账',
      category: 'clue',
      summary: '宏远慈善车队五年前的车辆维修与报废登记册。',
      secretTruth: '案发次日凌晨 04:20 由邱建国亲笔签字异地拆解报废，里程表与码头往返完全吻合。',
      revealNodeId: 'n03_exp',
    },
    {
      id: 'lore_seal',
      name: '17号石蜡切片铅封',
      category: 'item',
      summary: '滨江码头火灾现场提取的助燃剂物证原始铅封签。',
      secretTruth: '真品证明助燃剂系宏远冷库专用工业溶剂，而非沈明平工位上的机油。',
      revealNodeId: 'n10_exp',
    },
    {
      id: 'lore_tape',
      name: '五年前报案原始母带',
      category: 'item',
      summary: '案发夜码头公用电话亭匿名报警录音的未剪辑模拟磁带底本。',
      secretTruth: '前 28 秒未剪除的底噪里清晰录下了邱建国下令“把闸刀拉死”的原声与打火机脆响。',
      revealNodeId: 'n11a',
    },
    {
      id: 'lore_wire',
      name: '宏远信托80万汇款回执',
      category: 'clue',
      summary: '藏于基金会理事长室书柜暗格的境外离岸划款底单。',
      secretTruth: '纵火夜当晚向实际点火人账户汇入 80 万封口费，补齐买凶灭口资金闭环。',
      revealNodeId: 'n16_exp',
    },
    {
      id: 'lore_debt',
      name: '顾父医疗资助特批函',
      category: 'rule',
      summary: '五年前顾晚父亲脑溢血抢救时宏远信托绕过评审的 40 万垫付批件。',
      secretTruth: '资金源自被邱建国挪用的涉案信托池，一旦全案翻出，顾晚将面临律协利益冲突追责。',
      revealNodeId: 'n04a',
    },
    {
      id: 'lore_darkroom',
      name: '老城钟表行后院暗房',
      category: 'location',
      summary: '退休法医周怀安隐居修表洗相的红灯暗房，存放着旧案未入库底片。',
    },
  ],
}

export const characters = [
  {
    id: 'c_gu',
    name: '顾晚',
    role: 'protagonist',
    bio: '32岁，法援中心死刑复核辩护律师，黑色旧风衣口袋里常年揣着父亲病危时签字用的钢笔。',
    motivation: '在清晨七点行刑前拦下沈明平的死刑执行令，查清滨江码头纵火灭口真相。',
    relationship: '沈明平辩护人 / 邱建国门生 / 陆峥同届旧友',
    wound: '五年前为筹父亲救命钱低头接受恩师特批资助，从此背负无法言说的人情枷锁。',
    lie: '只要我只谈程序疑点、不碰幕后真凶，就能既救下无辜者又保住恩师与家庭。',
    want: '在不彻底撕裂恩情与自身职业生涯的前提下救下沈明平。',
    need: '承认半截正义仍是共谋，哪怕赌上律师袍也要把完整真相送上法庭。',
    secrets: ['父亲五年前 40 万手术费由邱建国特批垫付且尚未在律协利益冲突栏申报'],
    blindSpots: ['开场时尚不知邱建国当年垫付手术费的资金池正是码头灭口案掩盖的亏空账户'],
    voiceProfile: {
      speaking_rhythm: '冷静短促，善于用卷宗页码与时间点反诘，情绪濒临决堤时语速反而放慢',
      vocabulary: '法律程序术语、精确到分钟的时间锚点',
      defense_mechanism: '用职业化的克制掩饰内心的恐惧与负罪感',
      lie_tells: '动摇或隐瞒时会用拇指反复顶开旧钢笔笔帽',
      sample_lines: ['卷宗第142页缺了三分钟，一条人命就卡在这三分钟里。', '程序不是用来替活人体面收场的。'],
      forbidden_words: ['家人们', '绝绝子', '随便吧', '躺平'],
    },
  },
  {
    id: 'c_shen',
    name: '沈明平',
    role: 'support',
    bio: '39岁，原宏远航运夜班机修工，身着囚服，左手虎口有一道救火留下的白色烫疤。',
    motivation: '在死前让女儿知道父亲不是纵火杀人犯。',
    relationship: '顾晚代理五年的死刑复核当事人',
    wound: '五年前冲进火场救人反被指认为纵火犯，妻子在二审败诉后病逝。',
    lie: '像我这样的底层工人，本来就没人会在乎真相。',
    secrets: ['一直隐瞒案发夜看清了0097号轿车后座戴金丝眼镜老者的侧脸，怕权贵报复年幼女儿'],
    blindSpots: ['完全不知道那辆0097号黑色皇冠的主人正是顾晚最敬重的恩师邱建国'],
    voiceProfile: {
      speaking_rhythm: '低沉沙哑，句子简短实在，提及女儿时尾音发颤',
      vocabulary: '码头机修与船坞日常用语',
      sample_lines: ['顾律师，我不怕明早七点的枪声，我怕我闺女一辈子抬不起头。'],
      forbidden_words: ['法理建构', '利益攸关'],
    },
  },
  {
    id: 'c_qiu',
    name: '邱建国',
    role: 'antagonist',
    bio: '58岁，法学泰斗、宏远慈善基金会理事长，银发金丝眼镜，袖口永远扣得一丝不苟。',
    motivation: '确保明早七点沈明平案按期尘埃落定，守住慈善帝国与毕生清誉。',
    relationship: '顾晚恩师与资助人 / 滨江案真正幕后主使',
    wound: '早年寒微，极度恐惧从道德神坛跌落回一无所有的泥潭。',
    lie: '用一个人命的沉默换取基金会上千名受助者的福祉，是更高维度的功利正义。',
    secrets: ['五年前亲赴码头下令拉闸纵火销毁信托亏空账册，并在次日凌晨报废0097号座驾'],
    blindSpots: ['低估了顾晚宁可自毁执业资格也不愿做共谋的决绝，且不知周怀安私藏了未消磁母带'],
    voiceProfile: {
      speaking_rhythm: '温润儒雅、长句舒缓，压迫别人时总像在循循善诱地授课',
      vocabulary: '茶道隐喻、法哲学格言、长辈式的关怀词句',
      lie_tells: '动杀心前会慢条斯理地用茶夹扶正紫砂杯盏',
      sample_lines: ['小晚，法律是衡量代价的艺术，不是孩童手里的火柴。'],
      forbidden_words: ['老子弄死你', '赶紧滚'],
    },
  },
  {
    id: 'c_lu',
    name: '陆峥',
    role: 'support',
    bio: '36岁，市刑侦支队重案组副队长，深色夹克沾着夜雨潮气，眼神锋利。',
    motivation: '替含恨退休病逝的师父查清滨江案被抽换的17号物证去向。',
    relationship: '顾晚法学院同届对手兼暗线盟友',
    wound: '师父临终前抓着他的手说滨江案卷宗被人动过手脚，他却苦无实据。',
    secrets: ['私自保留了省高院与异地检方重大新证据紧急联席专线的呼叫权限'],
    blindSpots: ['起初怀疑顾晚会为了维护恩师邱建国而半路压下关键物证'],
    voiceProfile: {
      speaking_rhythm: '干脆利落、单刀直入，不留情面但重诺守信',
      vocabulary: '刑侦物证链、监控帧率、办案纪律',
      sample_lines: ['少跟我背法条，给我能钉死人的实锤，警车我来开道。'],
      forbidden_words: ['差不多就行'],
    },
  },
  {
    id: 'c_zhou',
    name: '周怀安',
    role: 'support',
    bio: '51岁，前物证鉴定中心副主任，现隐居老城经营修表与暗房洗印铺，指尖常年染着显影药水黄斑。',
    motivation: '保住女儿的安危，同时在良知折磨的尽头寻找一个敢接下真相的人。',
    relationship: '当年滨江案物证鉴定经手人',
    secrets: ['把未剪辑的原始报案模拟磁带藏在暗房老式座钟机芯夹层里整整五年'],
    blindSpots: ['起初以为顾晚作为邱建国门生只是来替老师试探口风的说客'],
    voiceProfile: {
      speaking_rhythm: '迟缓谨慎、欲言又止，常借钟表齿轮与显影液打比方',
      sample_lines: ['药水泡久了的底片，不是黑了，是亮处和暗处一起烂掉了。'],
      forbidden_words: ['无所谓'],
    },
  },
]

export const scalePlanOptions = [
  {
    id: 'plan_flagship_26',
    label: '标准多线旗舰版（3章9幕 · 26场）',
    chapterCount: 3,
    actCountPerChapter: 3,
    totalNodes: 26,
    totalBranches: 8,
    estimatedHours: 36,
    aiRationale: '以12小时死刑复核倒计时为主轴，每章设置搜证支线回环与多路线汇合回响，兼顾文学纵深与高重玩策略密度。',
    chapters: [
      { title: '第一章：死刑倒计时', brief: '看守所血书揭出0097号车牌，慈善晚宴试探恩师并面临第一道封口费与冷库陷阱。' },
      { title: '第二章：证物暗房', brief: '老城暗房博弈法医周怀安，争夺原始母带，在刑侦楼梯间与陆峥汇合决断体制内外护航路线。' },
      { title: '第三章：破晓裁定', brief: '基金会顶层师徒终局摊牌、跨江大桥8秒限时截停突围，在06:58高院听证室迎来五重命运裁定。' },
    ],
  },
]

export const chapters = [
  { id: 'ch1', title: '第一章：死刑倒计时（19:00–23:00）', order: 0 },
  { id: 'ch2', title: '第二章：证物暗房（23:30–03:30）', order: 1 },
  { id: 'ch3', title: '第三章：破晓裁定（04:00–07:00）', order: 2 },
]

export const acts = [
  { id: 'act1', chapterId: 'ch1', title: '第一幕：复核前夜', order: 0, dramaticFunction: 'setup', nodeIds: ['n01', 'n02', 'n03_exp'] },
  { id: 'act2', chapterId: 'ch1', title: '第二幕：恩师的试探', order: 1, dramaticFunction: 'conflict', nodeIds: ['n04a', 'n04b', 'n05_merge'] },
  { id: 'act3', chapterId: 'ch1', title: '第三幕：第一道深渊', order: 2, dramaticFunction: 'turn', nodeIds: ['n06_branch', 'n07_be1'] },
  { id: 'act4', chapterId: 'ch2', title: '第四幕：沉默的法医', order: 0, dramaticFunction: 'setup', nodeIds: ['n08', 'n09_branch', 'n10_exp'] },
  { id: 'act5', chapterId: 'ch2', title: '第五幕：双线截击', order: 1, dramaticFunction: 'conflict', nodeIds: ['n11a', 'n11b', 'n12_merge'] },
  { id: 'act6', chapterId: 'ch2', title: '第六幕：体制内外的赌注', order: 2, dramaticFunction: 'turn', nodeIds: ['n13_branch', 'n14a', 'n14b'] },
  { id: 'act7', chapterId: 'ch3', title: '第七幕：师徒终局摊牌', order: 0, dramaticFunction: 'conflict', nodeIds: ['n15_branch', 'n16_exp'] },
  { id: 'act8', chapterId: 'ch3', title: '第八幕：生死时速', order: 1, dramaticFunction: 'turn', nodeIds: ['n17', 'n18_compromise', 'n19_timer_branch', 'n21_risk', 'n20_merge'] },
  { id: 'act9', chapterId: 'ch3', title: '第九幕：破晓终审', order: 2, dramaticFunction: 'resolution', nodeIds: ['n22_gate', 'n23_end_verdict', 'n24_end_neutral', 'n25_end_bad_late'] },
]

export const variables = [
  { id: 'v_clue', name: 'clue', type: 'counter', defaultValue: '0', description: '核心铁证链完整度（0–5）' },
  { id: 'v_alert', name: 'mentor_alert', type: 'counter', defaultValue: '0', description: '恩师邱建国的警觉与反扑强度' },
  { id: 'v_ally', name: 'police_trust', type: 'counter', defaultValue: '0', description: '刑警陆峥的协同信任度' },
  { id: 'v_debt', name: 'ethic_compromise', type: 'counter', defaultValue: '0', description: '顾晚在恩情与程序间的道德妥协度' },
  { id: 'v_tape', name: 'original_tape', type: 'flag', defaultValue: '0', description: '是否持有五年前电话亭报案原始母带（1=持有）' },
  { id: 'v_press', name: 'press_ready', type: 'flag', defaultValue: '0', description: '是否已预设省报06:30全网定时调查稿（1=就绪）' },
]

export const endings = [
  {
    id: 'e_secret_true',
    nodeId: 'n23_end_verdict',
    title: '真结局：无瑕之秤',
    type: 'secret',
    description: '06:58 最高院紧急停止执行裁定送达看守所，沈明平五年沉冤得雪；邱建国在机场贵宾通道被陆峥依法刑拘；顾晚主动向律协递交利益冲突自查书，卸下五年枷锁步入破晓晨光。',
    conditions: 'original_tape == 1 && police_trust >= 2 && ethic_compromise == 0',
    variableConditions: [],
    requiredChoiceIds: [],
    reachPath: '晚宴/暗房取齐车牌与原始母带 → 楼梯间联合陆峥打通检方专线 → 顶层拒签替罪书 → 大桥警力合围 → 听证室零妥协呈堂',
  },
  {
    id: 'e_good_rescue',
    nodeId: 'n23_end_verdict',
    title: '正义结局：迟到的黎明',
    type: 'good',
    description: '停止执行令在最后一刻敲下红章，沈明平保住性命并启动异地再审；顾晚因当年父亲医疗资助避嫌瑕疵被暂停执业一年，但她走出法院台阶时脊背笔直。',
    conditions: '',
    variableConditions: [],
    requiredChoiceIds: [],
    reachPath: '集齐至少两项核心物证（clue >= 2）冲入省高院紧急复核听证室并坚持提交全案原件',
  },
  {
    id: 'e_neutral_deal',
    nodeId: 'n24_end_neutral',
    title: '灰色结局：带血的活路',
    type: 'neutral',
    description: '沈明平凭阉割版证明改判死缓捡回性命，却终生背负“违规操作致火”的罪名；电视大屏上邱建国蝉联年度慈善楷模，顾晚升任律所合伙人却再不敢走进任何一间暗房。',
    conditions: '',
    variableConditions: [],
    requiredChoiceIds: [],
    reachPath: '在基金会顶层接受邱建国的替罪折中方案并按约递交阉割版材料',
  },
  {
    id: 'e_be_early',
    nodeId: 'n07_be1',
    title: '即死结局：冷库静音',
    type: 'bad',
    description: '顾晚在毫无警方与后援接应下孤身潜入宏远私人码头三号冷库，沉重防爆门自外反锁、信号全断；待次日正午冷库开启，清晨七点的死刑核准令早已执行完毕。',
    conditions: '',
    variableConditions: [],
    requiredChoiceIds: [],
    reachPath: '第一章末在电梯口拒绝周怀安暗房线索，盲目独闯宏远码头三号冷库',
  },
  {
    id: 'e_bad_late',
    nodeId: 'n25_end_bad_late',
    title: '悲剧结局：失声的卷宗',
    type: 'bad',
    description: '因前期关键物证不足或在终审听证室惩戒追问前退缩，合议庭未能签发停止执行裁定；07:01 看守所高墙内警笛长鸣，顾晚怀抱散落卷宗跪坐在暴雨积水中。',
    conditions: '',
    variableConditions: [],
    requiredChoiceIds: [],
    reachPath: '证据完整度不足（clue < 2）或在听证室最后一问选择退缩求情',
  },
]

export const directorReview = {
  generatedAt: '2026-12-30T15:20:00.000Z',
  overallScore: 9.2,
  greenlit: true,
  executiveSummary:
    '《替罪：死刑复核十二时辰》精准兑现了互动影游“道德两难驱动机制”的最高标准：12小时行刑倒计时与父债恩情构成双向挤压，26场视听节拍密度饱满，3处多路线汇合回响与同节点双结局动态分流让玩家的每一次妥协或坚守都有切肤回音，具备直接投入真人实拍或精品动态漫制作的绿灯品质。',
  mustFix: [],
  standout_moment:
    '第12场《刑侦支队楼梯间的对峙》与第22场《死刑复核听证室的最后一问》——当玩家亲手按下随身听播放恩师原声、并在“脱下律师袍”与“无辜者性命”之间按下抉择键时，戏剧张力达到满分。',
  verdicts: [
    { lens: '希区柯克 · 悬念与倒计时压迫', score: 9.4, observation: '19:00至07:00的时间锚点贯穿每一场戏头，晚宴走廊10秒与跨江大桥8秒限时抉择极具生理压迫感。', note: '冷库即死分支可保留作为开篇风险警示，强化真实危机感。' },
    { lens: '麦基 · 人物弧光与潜台词', score: 9.3, observation: '顾晚从“企图只谈程序不碰恩师”的内心谎言到“赌上执业资格掀翻黑幕”的觉醒弧线完整，五名角色声纹差异鲜明。', note: '邱建国茶道隐喻台词极具伪善压迫力。' },
    { lens: '互动叙事总监 · 分支与状态回响', score: 9.2, observation: '8处分支、3处单次搜证回环与3处汇合点条件回响严丝合缝，万次蒙特卡洛仿真五结局100%可达且零软锁。', note: '同节点按母带与零妥协分流真结局的设计大幅提升二周目重玩价值。' },
    { lens: '制片统筹 · 实拍可落地性', score: 9.0, observation: '26个分支场次高度收敛于看守所、酒店、暗房、楼梯间、基金会与高院等核心实景，跨分支顺场拍表集约高效。', note: '跨江大桥追尾场次实拍可采用车拍LED虚拟棚降低封路成本。' },
    { lens: '发行总监 · 商业传播与话题度', score: 9.1, observation: '“救命恩人是灭口真凶”的高概念开局3分钟即抓人，灰色结局与真结局的伦理分歧天然适合社媒二创讨论。', note: '建议将《无瑕之秤》结局金句作为定档预告片收尾。' },
  ],
}
