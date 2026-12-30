import type { Phase } from './phase'
import type { CondNode, EffectItem } from '../refs/types'

export type AiMode = 'fast' | 'thinking'
export type NodeType = 'normal' | 'branch' | 'merge' | 'ending' | 'start' | 'explore'
export type DramaticWeight = 'setup' | 'tension' | 'payoff' | 'relief' | 'reveal' | 'dilemma'
export type VariableType = 'flag' | 'counter' | 'relationship' | 'item'
export type IssueLevel = 'error' | 'warning' | 'info'

export type ShotType = 'CU' | 'MCU' | 'MS' | 'WS' | 'POV' | 'INSERT'
export type DialogueDelivery = 'NORMAL' | 'VO' | 'OS' | 'WHISPER'
export type LoreCategory = 'rule' | 'clue' | 'item' | 'location'

export interface VoiceProfile {
  speaking_rhythm?: string
  vocabulary?: string
  defense_mechanism?: string
  lie_tells?: string
  sample_lines?: string[]
  /** 角色严禁使用的违和词汇或句式（编剧室对白与统稿硬约束） */
  forbidden_words?: string[]
}

export interface AiReview {
  consistency: string
  structure_analysis?: string
  interactive_potential?: string
  issues: Array<{ field: string; issue: string; suggestion: string }>
  duration_match: string
  overall: string
}

export interface Character {
  id: string
  name: string
  role: 'protagonist' | 'antagonist' | 'support' | 'other'
  motivation: string
  relationship: string
  wound?: string
  lie?: string
  want?: string
  need?: string
  voiceProfile?: VoiceProfile
  /** 角色设定知识库：人物前史与底色小传 */
  bio?: string
  /** 该角色刻意隐瞒的秘密或独占知情项 */
  secrets?: string[]
  /** 该角色初始不知情的认知盲区（防上帝视角台词穿帮） */
  blindSpots?: string[]
}

export interface CharacterRelation {
  id: string
  fromId: string
  toId: string
  /** 表面公开关系与态度 */
  publicStance: string
  /** 私下潜台词张力或暗流 */
  privateTension: string
  /** 筹码/把柄/亏欠 */
  leverage?: string
}

export interface LoreEntry {
  id: string
  name: string
  category: LoreCategory
  summary: string
  /** 隐藏真相或深层机制（未揭晓前受防剧透护栏保护） */
  secretTruth?: string
  /** 首次揭晓该真相的节点 id（为空表示全局公知或背景设定） */
  revealNodeId?: string
}

export interface EndingDesign {
  id: string
  title: string
  type: 'good' | 'bad' | 'neutral' | 'secret'
  description: string
  triggerCondition: string
  avoidCondition: string
  keyVariable?: string
}

export interface WorldAnchor {
  storyCore: string
  theme: string
  genre: string
  worldRules: string
  durationMinutes: number
  endingCount: number
  endingsDesign?: EndingDesign[]
  /** 角色设定知识库：人物有向关系矩阵 */
  relations?: CharacterRelation[]
  /** 世界线索、道具、关键场地与规则辞典 */
  loreEntries?: LoreEntry[]
  /** 编剧确认的全剧文风标尺节点 id（主编剧统稿 Few-shot 基准） */
  styleAnchorNodeId?: string
}

export interface ScalePlanChapter {
  title: string
  brief: string
}

export interface ScalePlan {
  id: string
  label: string
  chapterCount: number
  actCountPerChapter: number
  totalNodes: number
  totalBranches: number
  estimatedHours: number
  aiRationale: string
  chapters?: ScalePlanChapter[]
}

export interface Chapter {
  id: string
  title: string
  order: number
}

export interface Act {
  id: string
  chapterId: string
  title: string
  order: number
  nodeIds: string[]
  dramaticFunction?: 'setup' | 'conflict' | 'turn' | 'resolution'
}

export interface EmotionFunction {
  emotionIn: string
  emotionOut: string
  playerEmotion: string
  tension: number
  internal_lie?: string
  fear?: string
}

export interface SystemFunction {
  variablesRead: string[]
  variablesWrite: string[]
  requirements: string
  /** 引用层（schemaVersion 2）：variablesRead/Write 里绑上的变量 id；只经 lib/refs/bind 写入 */
  readIds?: string[]
  writeIds?: string[]
}

export interface DialogueLine {
  id: string
  speaker: string
  text: string
  emotion: string
  /** 引用层：speaker 命中唯一角色时的角色 id；缺省 = 未绑定（名字自由文本） */
  speakerId?: string
}

export interface ActionBeat {
  id: string
  kind: 'action'
  text: string
  shot?: ShotType
  sfx?: string
  /** 可选触发条件（支持 merge 后按路线变量展现差异化镜头细节） */
  conditions?: string
  cond?: CondNode | null
}

export interface DialogueBeat {
  id: string
  kind: 'dialogue'
  speaker: string
  speakerId?: string
  emotion: string
  delivery?: DialogueDelivery
  text: string
  /** 可选触发条件（支持 merge 后按路线变量说出差异化回响台词） */
  conditions?: string
  cond?: CondNode | null
}

export type StoryBeat = ActionBeat | DialogueBeat

export interface NodeContinuity {
  /** 开场接戏状态：紧咬上一场哪一拍动作/余震切入 */
  entrySituation?: string
  /** 场末交接钩子：把冲突悬停在何处交给选项或下一场 */
  exitHook?: string
  /** 本场新暴露/确认的剧情事实（供下游知情，上游禁止剧透） */
  revealedFacts?: string[]
  /** 本场结束时在场角色的情绪/立场位移 */
  characterShifts?: Record<string, string>
}

export interface ChoiceTimer {
  /** 限时抉择倒计时秒数（> 0 时启用） */
  seconds: number
  /** 超时自动触发的默认选项 id（缺省或不可用时退回首个可用主线选项） */
  defaultChoiceId?: string
  /** 压迫条提示文案（如“迟疑不决将默认沉默”） */
  timeoutLabel?: string
}

export interface Choice {
  id: string
  nodeId: string
  text: string
  order: number
  targetNodeId: string
  conditions: string
  variableEffects: string
  consequence?: string
  choiceWeight?: 'light' | 'heavy' | 'critical'
  /** 条件未满足时若非空，则置灰锁定显示该解锁提示而非直接隐藏选项 */
  lockedHint?: string
  /** 单次消耗选项（搜证/追问选过一次后本轮不再重复出现；Ink 导出为 * [text]） */
  once?: boolean
  /** 引用层：conditions / variableEffects 的结构化真源（AST + varId）；原文串是人机/AI 通道 */
  cond?: CondNode | null
  effects?: EffectItem[]
}

export interface StoryNode {
  id: string
  actId: string
  title: string
  type: NodeType
  order: number
  position: { x: number; y: number }
  positionManual?: boolean
  emotionFunction: EmotionFunction
  systemFunction: SystemFunction
  sceneHeader?: {
    location: string
    timeOfDay: 'DAY' | 'NIGHT' | 'DAWN' | 'DUSK' | 'CONTINUOUS'
    interior: 'INT' | 'EXT' | 'INT/EXT'
  }
  sceneDesc: string
  dialogue: DialogueLine[]
  /** 视听节拍流（schemaVersion 3）：动作镜头与对白混排及路线条件回响；与 dialogue 自动同步保持向下兼容 */
  beats?: StoryBeat[]
  /** 本场显式出场角色 id 列表（替代旧版盲截前 3 个角色） */
  castIds?: string[]
  /** 动态场记账本：前后场衔接锚点、揭晓事实与角色状态位移 */
  continuity?: NodeContinuity
  /** 限时抉择配置（秒数 + 超时默认选项） */
  choiceTimer?: ChoiceTimer
  choices: Choice[]
  durationSeconds: number
  notes: string
  dramaticWeight?: DramaticWeight
  exploreReturnNodeId?: string
}

export interface Variable {
  id: string
  name: string
  type: VariableType
  defaultValue: string
  description: string
}

export interface EndingCondition {
  variableName: string
  operator: '>=' | '<=' | '==' | '>' | '<' | '!='
  value: number | string
  /** 引用层：variableName 绑上的变量 id */
  variableId?: string
}

export interface Ending {
  id: string
  nodeId: string
  title: string
  type: 'good' | 'bad' | 'neutral' | 'secret'
  description: string
  conditions: string
  variableConditions: EndingCondition[]
  requiredChoiceIds: string[]
  reachPath: string
  /** 引用层：conditions 的 AST（自然语言会落成 raw 节点） */
  cond?: CondNode | null
}

export type ValidationQuickFix =
  | { kind: 'register_variables'; names: string[] }
  | {
      kind: 'tune_condition'
      targetType: 'choice' | 'ending'
      targetId: string
      nodeId: string
      currentConditions: string
      suggestedConditions: string
    }

export interface ValidationIssue {
  id: string
  level: IssueLevel
  code: string
  message: string
  relatedIds: string[]
  /** 无具体节点可跳时的兜底去处（相对项目根，如 'structure#endings'）；
      悬空结局定义这类问题没有有效节点，仍需把人送到能改的页面 */
  fixHref?: string
  /** 校验页可直接执行的一键修复（登记缺失变量 / 一键套用仿真推荐的门控阈值） */
  fix?: ValidationQuickFix
}

export interface EndingSimStat {
  endingId: string
  nodeId: string
  title: string
  type: 'good' | 'bad' | 'neutral' | 'secret'
  hits: number
  rate: number
  /** 抵达了该结局节点但未满足任何已声明结局条件的次数 */
  unmetConditionHits?: number
}

export interface ChapterSimStat {
  chapterId: string
  title: string
  enteredRuns: number
  enterRate: number
  badEndingDrops: number
  dropRate: number
}

export interface GateRecommendation {
  targetType: 'choice' | 'ending'
  targetId: string
  nodeId: string
  nodeTitle: string
  label: string
  variableName: string
  operator: string
  requiredValue: number
  arrivalCount: number
  unlockCount: number
  unlockRate: number
  p50: number
  p90: number
  maxObserved: number
  minObserved: number
  currentConditions: string
  suggestedConditions?: string
  reason: string
}

export interface SoftLockNodeStat {
  nodeId: string
  title: string
  hits: number
  rate: number
}

export interface SimulationReport {
  totalRuns: number
  elapsedMs: number
  completedRuns: number
  completionRate: number
  earlyBadEndingRuns: number
  earlyBadEndingRate: number
  softLockedRuns: number
  softLockRate: number
  loopTimeoutRuns: number
  endingStats: EndingSimStat[]
  chapterFunnel: ChapterSimStat[]
  softLockNodes: SoftLockNodeStat[]
  gateRecommendations: GateRecommendation[]
  /** choiceId -> 触发率 (0..1)，供流程图或校验看板高亮冷门/死锁分支 */
  choiceTriggerRates: Record<string, number>
}

export interface ValidationReport {
  generatedAt: string
  totalNodes: number
  totalBranches: number
  issues: ValidationIssue[]
  passRate: number
  simulation?: SimulationReport
}

export interface DirectorVerdict {
  lens: string
  score: number
  observation: string
  note: string
}

export interface DirectorReview {
  generatedAt: string
  verdicts: DirectorVerdict[]
  overallScore: number
  greenlit: boolean
  executiveSummary: string
  mustFix: string[]
  standout_moment?: string
}

export interface Project {
  id: string
  title: string
  createdAt: string
  updatedAt: string
  currentPhase: Phase
  phaseProgress: Record<Phase, 'locked' | 'in_progress' | 'done'>
  worldAnchor: WorldAnchor | null
  characters: Character[]
  selectedScalePlanId: string | null
  scalePlanOptions: ScalePlan[]
  chapters: Chapter[]
  acts: Act[]
  nodes: StoryNode[]
  variables: Variable[]
  endings: Ending[]
  lastValidation: ValidationReport | null
  directorReview: DirectorReview | null
  downstreamStale?: boolean
  schemaVersion?: number
  /** AI 双模式：fast（快速搭骨架）/ thinking（深度精修）。缺省按 thinking 处理（保持迁移前行为）。 */
  aiMode?: AiMode
}

/** Project 上元素带 id 的数组字段——对账合并（projectStore）与精确撤销（history）都按 id 逐条处理它们 */
export const PROJECT_ID_ARRAY_KEYS = ['nodes', 'characters', 'variables', 'endings', 'acts', 'chapters', 'scalePlanOptions'] as const satisfies readonly (keyof Project)[]

export interface ProjectSummary {
  id: string
  title: string
  updatedAt: string
  currentPhase: Phase
  nodeCount: number
  archived?: boolean
  archivedAt?: string
}
