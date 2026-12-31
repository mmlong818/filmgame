# `filmgame v1.0` 架构与分期实施蓝图：角色知识库 × 美剧编剧室 × 全链路互动影游升级

本方案基于已确认的四项核心设计决策制定：
1. **编剧室交互形态**：后台静默多智能体流水线（UI 保持克制，仅展示工序进度与最终统稿结果，不暴露中间讨论废话）；
2. **编剧室调度策略**：分层调度（章/幕级围读定节拍；关键场次跑完整编剧室；普通推进场走「连续性账本 + 快速出稿 + 衔接审校」）；
3. **角色设定知识库**：项目内结构化活字典（深层档案、关系矩阵、秘密/认知盲区、声纹词典、世界线索库）+ 随叙事图自动推演的动态场记账本；
4. **落地路径**：在当前仓库分四期演进，保持 `tsc` / `build` / `node:test` 全程可验证，确认蓝图后立即从 **第一期** 开始编码。

---

## 一、核心目标架构总览

```mermaid
flowchart TB
  subgraph Bible["1. 角色设定知识库 & 动态场记层 (lib/continuity/)"]
    StaticBible["结构化活字典 (角色深层档案 / 关系矩阵 / 声纹禁用词 / 世界线索道具库)"]
    StyleAnchor["文风标尺节点 (编剧在序章样片打磨定稿的标杆戏)"]
    GraphAssembler["图路径上下文装配器 (前驱末拍 / 触发选项 / Merge多来路差异 / 防剧透认知边界 / 出边目标)"]
    StaticBible --> GraphAssembler
    StyleAnchor --> GraphAssembler
  end

  subgraph Room["2. 后台静默美剧编剧室引擎 (lib/ai/lg-writers-room.ts)"]
    Router["分层路由器 (按章幕 / 关键节点 Tier-1 / 推进节点 Tier-2 分流)"]
    Showrunner1["主编剧破题 (敲定本场核心冲突、权力转移点与四岗分工单)"]
    WChar["角色副编剧 (心理弧 / 潜台词战术 / 认知边界防穿帮)"]
    WEvent["事件副编剧 (空间走位 / 镜头动作节拍 / 关键道具调度)"]
    WDial["对白副编剧 (按声纹词典写交锋台词初稿)"]
    WCont["衔接副编剧 (上场咬合 / Merge条件变体回响 / 下场悬停钩子)"]
    Showrunner2["主编剧统稿合成 (融合四岗产出 / 对齐文风标尺 / 回写本场场记增量)"]

    Router -->|"关键场次 Tier-1"| Showrunner1
    Showrunner1 --> WChar
    Showrunner1 --> WEvent
    Showrunner1 --> WDial
    Showrunner1 --> WCont
    WChar --> Showrunner2
    WEvent --> Showrunner2
    WDial --> Showrunner2
    WCont --> Showrunner2
    Router -->|"推进场次 Tier-2"| FastTrack["连续性账本快写 + 衔接自检单跳合成"]
  end

  subgraph Runtime["3. 真影游剧本模型 · 仿真校验 · 工业交付"]
    Beats["视听节拍流 StoryBeat (镜头动作与对白混排 / 条件变体回响 / 限时抉择 / 置灰锁提示)"]
    MonteCarlo["蒙特卡洛试玩仿真器 (10,000次虚拟玩家跑图测真软锁与结局达成率)"]
    Exporters["四件套交付 (单文件可玩HTML / 影视剧本+场地顺场表 / AI漫剧分镜TTS包 / 标准Ink)"]
    Beats --> MonteCarlo
    Beats --> Exporters
  end

  GraphAssembler --> Router
  Showrunner2 --> Beats
  FastTrack --> Beats
```

---

## 二、三大底层核心机制设计

### 1. 角色设定知识库 + 动态场记账本（根治「叙事脱节」与「信息穿帮」）

在现有 [`Project`](file:///home/antigravity/filmgame/lib/types/project.ts#L226-L248)（`schemaVersion: 2`）基础上做**纯附加无损升级（`schemaVersion: 3`）**：

- **静态活字典（世界锚点页可编辑 + AI 一键补全）**：
  - **角色档案扩展（[`Character`](file:///home/antigravity/filmgame/lib/types/project.ts#L27-L38)）**：新增 `bio?: string`（前史底色）、`secrets?: string[]`（隐瞒的秘密）、`blindSpots?: string[]`（初始不知情的盲区）、`voiceProfile.forbidden_words?: string[]`（严禁出现的违和词汇/句式）。
  - **人物关系矩阵（`Project.relations?: CharacterRelation[]`）**：记录 `{ id, fromId, toId, publicRelation, privateTension, leverage? }`。写戏时**仅提取本场同台角色之间的双向关系边**，拒绝无关上下文干扰。
  - **世界线索与道具库（`Project.loreEntries?: LoreEntry[]`）**：记录关键道具/规则/秘密（`rule | clue | item | location`）及其 `revealNodeId`（首次揭晓节点）。
  - **文风标尺（`Project.styleAnchorNodeId?: string`）**：指向编剧在序章样片亲自改定稿的标杆场次。
- **动态场记账本与图路径装配器（新建 `lib/continuity/assembler.ts`）**：
  - **显式在场阵容（`StoryNode.castIds?: string[]`）**：结构生成时直接绑定每场戏的在场角色 ID，工坊可随时增删；**彻底废除** [workshop.ts](file:///home/antigravity/filmgame/lib/ai/prompts/workshop.ts#L38-L42) 中 `allCharacters.slice(0, 3)` 导致第 4 号角色永远失踪或强行塞入无关角色的缺陷。
  - **节点交接场记（`StoryNode.continuity?: NodeContinuity`）**：记录 `entrySituation`（开场接戏状态）、`exitHook`（场末悬停切点）、`revealedFacts`（本场新暴露的信息）、`characterShifts`（角色情绪/关系位移）。
  - **自动图回溯装配 `assembleNodeContext(project, nodeId)`**：每次为节点 `u` 动笔前，自动沿入边提取：
    1. **上场余震**：所有前驱节点的末尾 3 个节拍（动作+台词）与触发进入 `u` 的具体 `Choice`（文本 + 变量效果 + 后果）；
    2. **`merge` 多来路差异表**：当 `u` 存在 ≥2 条不同入边路线时，显式列出各来路携带的变量条件与剧情差异，驱动生成 `{ cond }` 条件回响节拍；
    3. **防剧透认知护栏**：利用有向图祖先集判断哪些线索/秘密在到达 `u` 前**绝不可能揭晓**，列入本场角色禁言清单；
    4. **出边靶心**：本场结尾紧接的玩家选项与下游去向，保证场末最后一句台词精准把压力顶到抉择点上。

### 2. 美剧「编剧室」后台静默分层引擎（复用现有 LangGraph + NDJSON 流式基建）

直接复用仓库已成熟的 `@langchain/langgraph` `StateGraph` 与流式路由模式（参照 [route.ts](file:///home/antigravity/filmgame/app/api/ai/structure/stream/route.ts)），不引入臃肿新框架，兼容全部 5 种 Provider（对 `claude_cli` 本地子进程加并发信号量限流，防止四岗并发占满本机 CLI 槽位）：

- **章/幕围读模式（`structure` 升级）**：
  - 主编剧先开章间统筹会，生成带**跨章交接场契约（Handoff Scene Contract）**与每幕核心出场阵容的叙事骨干；分章骨架生成时直接产出每节点的 `castNames`、`entrySituation` 与 `exitHook`，并生成明确的跨章衔接目标，告别机械硬缝「继续」。
- **场次完整编剧室（Tier-1：覆盖 `start / branch / merge / ending` 及 `critical` 抉择场，或编剧手动点「编剧室深加工」）**：
  1. **Step 1 · 主编剧破题（`showrunner_break`）**：确立本场核心冲突、权力转移时刻（哪一拍谁反客为主），向四岗下发节拍单；
  2. **Step 2 · 四岗副编剧并行拆写（`Send` 扇出，墙钟时间不叠加）**：
     - **角色岗（`staff_character`）**：基于知识库产出 `EmotionFunction` + 在场角色战术意图与认知禁区；
     - **事件岗（`staff_event`）**：产出标准 `sceneHeader`、`sceneDesc` 与穿插在戏中的镜头动作/道具/音效节拍；
     - **对白岗（`staff_dialogue`）**：紧扣声纹卡与战术意图撰写核心交锋台词；
     - **衔接岗（`staff_continuity`）**：撰写咬合上场的开场切入拍、`merge` 多来路条件变体节拍（带 `conditions` 表达式）、顶向下场抉择的收尾钩子及本场 `NodeContinuity` 更新；
  3. **Step 3 · 主编剧统稿合成（`showrunner_synthesize`）**：将四岗素材无缝熔铸为统一的 `StoryBeat[]` 剧本流，对照 `styleAnchorNode` 统一台词质感与长短句呼吸，消弭拼贴痕迹。
  - **前端静默反馈**：仅在辅助区/进度条安静显示 `① 主编剧定节拍 → ② 四岗分写中 (k/4) → ③ 主编剧统稿中`，完成后直接落入剧本草稿供编剧审阅采纳。
- **推进场快速通道（Tier-2：普通 `normal / explore` 节点）**：
  - 同样消费完整的 `assembleNodeContext`（角色知识库 + 前后戏场记 + 文风标尺），采用单跳高密度合成 + 本地衔接规则校验，速度与成本降低 65%，同时确保全剧零断片。
- **拓扑波次批量生成（Topological Wave Batching）**：
  - 改造 [useBulkAi.ts](file:///home/antigravity/filmgame/app/project/%5Bid%5D/workshop/hooks/useBulkAi.ts)：从「按数组顺序盲跑 + `fill_emotion` 与 `write_dialogue` 脱节并发」改为**按叙事图拓扑层级从上游往下游推进**——上游节点一合成完，其真实末尾台词与 `NodeContinuity` 立即成为下游前驱上下文！

### 3. 视听节拍流模型（`StoryBeat[]`）与向下兼容策略

为 [`StoryNode`](file:///home/antigravity/filmgame/lib/types/project.ts#L134-L156) 引入 `beats?: StoryBeat[]` 作为主剧本载体：
- 支持 **`action`（镜头/动作/音效节拍）** 与 **`dialogue`（角色对白/画外音节拍）** 自由交替混排；
- 任意节拍均可挂载 `conditions?: string` + `cond?: CondNode | null`（走既有 [`lib/refs/bind.ts`](file:///home/antigravity/filmgame/lib/refs/bind.ts) 唯一绑定闸口！），在预览、仿真与导出中按玩家当前变量状态动态显隐——**真正兑现路线汇合后的差异化台词与细节回响**；
- **零破坏兼容**：store 写入 `beats` 时自动同步投影扁平 `dialogue[]`（供旧版统计与既有单测平滑过渡）；旧项目读取时由 `MIGRATIONS[2]` 自动将 `sceneDesc + dialogue[]` 升格为初始 `beats`。

---

## 三、四期分步实施路线图

> [!TIP]
> 每一期均独立闭环，严格遵守仓库「单文件 < 800 行、纯函数单测进 `test/*.test.mjs`、`tsc` 与 `next build` 零错误」的工程规范。

### 第一期（P1 · 立即开干）：防叙事脱节 + 角色设定知识库 + 编剧室引擎 + 样片先行
1. **数据模型与迁移（`schemaVersion 2 → 3`）**：
   - 更新 [project.ts](file:///home/antigravity/filmgame/lib/types/project.ts)、[project.ts](file:///home/antigravity/filmgame/lib/schema/project.ts) 与 [migrations.ts](file:///home/antigravity/filmgame/lib/schema/migrations.ts)：新增角色秘密/盲区、关系矩阵 `relations`、世界线索库 `loreEntries`、节点 `castIds` / `continuity` / `beats`（含节拍级 `cond` 引用绑定）、项目 `styleAnchorNodeId`。
2. **世界锚点「角色与设定知识库」面板升级**：
   - 在 [world/](file:///home/antigravity/filmgame/app/project/%5Bid%5D/world/page.tsx) 角色卡补齐前史/秘密/认知盲区/禁用词；新增「人物关系矩阵」与「关键线索/道具库」轻量管理面板及对应 AI 一键推演动作。
3. **连续性图上下文装配器（`lib/continuity/`）**：
   - 实现 `assembleNodeContext`（精准在场阵容 + 关系子图 + 前驱末拍与触发选项 + `merge` 多来路差异对照表 + 祖先集防剧透护栏 + 出边目标 + 文风标尺提取）及完备单测。
4. **后台静默编剧室引擎（`lib/ai/lg-writers-room.ts` + `/api/ai/writers-room/stream`）**：
   - 实现 Tier-1（破题 → 四岗并行拆写 → 主编剧统稿）与 Tier-2（带账本快速通道）LangGraph 状态图、`claude_cli` 并发限流器、NDJSON 静默工序流式接口；
   - 升级结构/分支生成 Prompt，产出节点 `castIds` 与跨章交接锚点。
5. **「样片先行定调（Pilot Slice）」与拓扑序批量引擎**：
   - 结构确认后与工坊顶部新增 **「🎬 先生成序章可玩样片（前 5 场）」** 引导流 + 节点 **「设为全剧文风标尺」** 开关；
   - 改造工坊单节点与批量 AI 接入编剧室流式接口，批量按**拓扑波次序**推进，前场真实台词与场记实时喂给后场。

### 第二期（P2）：真影游交互原语 + 顺手键盘流工坊 + 画布直编
1. **影游专属交互原语落地**：
   - `Choice` 新增 `lockedHint`（置灰显示解锁条件提示）与 `once`（单次搜证不重复）；`StoryNode` 新增 `choiceTimer`（限时秒数 + 超时默认选项）；激活 `Ending.cond` 运行时判定。
   - 升级预览播放器 [page.tsx](file:///home/antigravity/filmgame/app/project/%5Bid%5D/preview/page.tsx)：完整渲染动作/镜头/对白混排 `beats`、按变量过滤条件回响台词、渲染倒计时压迫条与置灰锁提示。
2. **工坊「剧本稿纸键盘流」与「从台词分叉」**：
   - 重构工坊中央稿纸 [page.tsx](file:///home/antigravity/filmgame/app/project/%5Bid%5D/workshop/page.tsx) 编辑区：`Enter` 连续新增节拍、`Tab` 秒切「镜头动作 ↔ 角色对白」、`@` 选绑角色、单拍可挂路线条件标签；
   - 任意节拍旁一键 **「⑂ 从此处分叉」**（自动截断后半段拆成新分支节点并建好连线）；顶部/侧栏显式管理本场在场角色 `castIds`。
3. **流程图画布直编**：
   - 升级 [FlowView.tsx](file:///home/antigravity/filmgame/app/project/%5Bid%5D/structure/FlowView.tsx)：支持手柄拖拽连线（`onConnect` 新建选项）、双击连线弹窗改文案/条件/变量效果、右键画布快速建节点或即死 BE。

### 第三期（P3）：10,000 次蒙特卡洛试玩仿真器与真软锁校验
1. **本地极速试玩仿真引擎（`lib/validation/simulator.ts`）**：
   - 实现 10,000 次多策略虚拟玩家跑图（完整执行 `Choice.cond`、`Choice.effects`、`Choice.once`、`Ending.cond`），50ms 内算出每条边触发率、每章即死折损率、每个结局真实达成率与到达各门控时的真实变量分位数。
2. **校验引擎与校验页升级**：
   - 在 [engine.ts](file:///home/antigravity/filmgame/lib/validation/engine.ts) 用路径精确可达替换互斥累加误判，新增 `UNREACHABLE_ENDING_BY_STATE`（真状态死锁）与 `EARLY_BE_SPIKE`（前期即死劝退告警）；
   - 在 [validate/page.tsx](file:///home/antigravity/filmgame/app/project/%5Bid%5D/validate/page.tsx) 展示结局达成率分布图与门控阈值调优建议，并同步喂给 `structure:targeted_fix` 一键修复数值死锁。

### 第四期（P4）：四件套制片/漫剧工业交付 + PGlite 零 Docker 启动
1. **四件套工业导出器（`lib/export/`）**：
   - **独立单文件 `.html` 可玩样片**（发给导演/投资人双击即玩，含完整节拍、倒计时、置灰提示与变量回溯）；
   - **标准影视文学剧本（Fountain + 打印级 PDF 视图）与实拍场地统筹顺场表（CSV / Markdown）**（按 `内外景 + 场地 + 时段` 自动合并跨分支所有戏份、出场演员与道具清单）；
   - **AI 漫剧分镜与 TTS 配音包（JSON / CSV）**（逐节拍输出景别、画面描述、角色声纹特征、TTS 情绪标签与抉择悬停点）；
   - **升级版 `.ink` 导出**（输出完整场景动作正文、条件节拍 `{ cond: ... }` 与 `*` 单次选项）。
2. **PGlite 零门槛本地持久化**：
   - 改造 [lib/db/index.ts](file:///home/antigravity/filmgame/lib/db/index.ts) 支持 `@electric-sql/pglite` 本地嵌入式 Postgres 自动落盘与迁移：无 Docker 环境下 `pnpm dev` 开箱即用，配置 `DATABASE_URL=postgres://...` 时原样直连云端/容器 Postgres。

---

## 四、第一期（P1）交付验收标准

点击下方 **Proceed**（或回复确认）后，我将首先把本蓝图归档至仓库 `docs/plans/`，并立即动手执行 **第一期（P1）** 编码，直至满足以下全部硬指标：
- [ ] `schemaVersion 2 → 3` 迁移幂等无损，既有 7 个 `test/*.test.mjs` 测试集与真实项目 fixture 100% 通过；
- [ ] 新增 `test/continuity.test.mjs` 与 `test/writers-room.test.mjs`，覆盖：在场角色精确提取（不再盲截前 3）、前驱末拍与触发选项注入、`merge` 多来路差异识别、防剧透黑名单过滤、节拍级条件引用绑定；
- [ ] 世界锚点页可编辑/AI 生成角色深层秘密、人物关系矩阵与世界线索道具库；
- [ ] 工坊单节点、序章样片一键生成、拓扑序批量生成全部跑通后台静默编剧室流式管道（UI 展示清晰的三段式静默工序进度，产出动作与对白混排且带路线条件回响的 `beats`）；
- [ ] `npx tsc --noEmit` 零错误、`npm run build` 构建通过。
