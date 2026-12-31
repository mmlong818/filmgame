// 独立单文件 HTML5 可玩样片导出器（Phase 4 纯函数模块，零 DOM 依赖，便于 node:test 直接断言）：
// 生成无需联网、无外部 CDN、双击即可在任何桌面/移动浏览器离线游玩的互动影游可玩样片。
// 完整支持：StoryBeat 镜头动作/音效/对白混排、节拍级条件回响（beat.cond）、选项条件与置灰锁提示（lockedHint）、
// 单次搜证选项（once）、探索节点自动折返（exploreReturnNodeId）、限时抉择压迫条（choiceTimer）、
// 动态多结局判定（Ending.cond / variableConditions / requiredChoiceIds）、抉择回溯书签与导演审片变量 HUD。
import type { Project } from '../types/project.ts'
import { orderedProjectNodes } from '../continuity/topology.ts'
import { stripWorkflowTags } from '../ui/endingLabel.ts'

function escapeHtml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/** 安全嵌入 <script type="application/json">：转义 </script、<!-- 与行分隔符，彻底杜绝台词注入截断 HTML */
export function safeJsonForInlineScript(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

export function buildPlayableHtml(project: Project): string {
  const ordered = orderedProjectNodes(project)
  const chapterById = new Map((project.chapters ?? []).map(c => [c.id, c]))
  const actById = new Map((project.acts ?? []).map(a => [a.id, a]))

  // 预整理轻量运行时数据包，既保留完整引用层 AST，又附带章节/幕名方便审片 HUD 展示
  const runtimePayload = {
    id: project.id,
    title: project.title || '未命名互动影游样片',
    exportedAt: new Date().toISOString(),
    storyCore: project.worldAnchor?.storyCore ?? '',
    genre: project.worldAnchor?.genre ?? '',
    variables: (project.variables ?? []).map(v => ({
      id: v.id,
      name: v.name,
      type: v.type,
      defaultValue: v.defaultValue,
      description: v.description,
    })),
    characters: (project.characters ?? []).map(c => ({
      id: c.id,
      name: c.name,
      role: c.role,
    })),
    endings: (project.endings ?? []).map(e => ({
      id: e.id,
      nodeId: e.nodeId,
      title: stripWorkflowTags(e.title) || e.title,
      type: e.type,
      description: e.description,
      conditions: e.conditions,
      cond: e.cond ?? null,
      variableConditions: e.variableConditions ?? [],
      requiredChoiceIds: e.requiredChoiceIds ?? [],
    })),
    nodes: ordered.map(n => {
      const act = actById.get(n.actId)
      const ch = act ? chapterById.get(act.chapterId) : undefined
      return {
        id: n.id,
        title: n.title,
        type: n.type,
        chapterTitle: ch?.title ?? '',
        actTitle: act?.title ?? '',
        sceneHeader: n.sceneHeader ?? null,
        sceneDesc: n.sceneDesc ?? '',
        beats: n.beats ?? [],
        dialogue: n.dialogue ?? [],
        choiceTimer: n.choiceTimer ?? null,
        exploreReturnNodeId: n.exploreReturnNodeId ?? null,
        choices: (n.choices ?? []).map(c => ({
          id: c.id,
          text: c.text,
          order: c.order ?? 0,
          targetNodeId: c.targetNodeId,
          conditions: c.conditions ?? '',
          variableEffects: c.variableEffects ?? '',
          cond: c.cond ?? null,
          effects: c.effects ?? [],
          choiceWeight: c.choiceWeight ?? 'light',
          consequenceHint: c.consequence ?? '',
          lockedHint: c.lockedHint ?? '',
          once: !!c.once,
        })),
      }
    }),
  }

  const safeTitle = escapeHtml(runtimePayload.title)
  const safeGenre = escapeHtml(runtimePayload.genre)
  const inlineJson = safeJsonForInlineScript(runtimePayload)

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${safeTitle} · 可玩互动样片</title>
<style>
  :root {
    --bg-stage: #121110;
    --bg-card: #1c1a17;
    --bg-card-elev: #25221e;
    --paper-ink: #f2ece1;
    --paper-soft: #c7beb0;
    --paper-muted: #8a8175;
    --line: rgba(242, 236, 225, 0.14);
    --vermilion: #d94e34;
    --amber: #d49b38;
    --leaf: #4d9365;
    --inkblue: #5b88b8;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    background: radial-gradient(circle at 50% 0%, #24201b 0%, var(--bg-stage) 70%);
    color: var(--paper-ink);
    font-family: "Noto Serif SC", "Songti SC", "Source Han Serif SC", Georgia, serif;
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    line-height: 1.75;
  }
  .mono {
    font-family: "Courier Prime", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  .topbar {
    position: sticky;
    top: 0;
    z-index: 20;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 20px;
    background: rgba(18, 17, 16, 0.88);
    backdrop-filter: blur(8px);
    border-bottom: 1px solid var(--line);
  }
  .brand { display: flex; align-items: center; gap: 10px; }
  .brand-title { font-size: 15px; font-weight: 600; letter-spacing: 0.04em; }
  .badge {
    font-size: 11px;
    padding: 2px 8px;
    border: 1px solid var(--line);
    color: var(--paper-soft);
    background: rgba(255,255,255,0.03);
  }
  .toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  button.ctrl {
    cursor: pointer;
    font-size: 12px;
    color: var(--paper-soft);
    background: var(--bg-card);
    border: 1px solid var(--line);
    padding: 5px 11px;
    transition: all 0.15s ease;
  }
  button.ctrl:hover:not(:disabled) {
    color: var(--paper-ink);
    border-color: rgba(242, 236, 225, 0.4);
    background: var(--bg-card-elev);
  }
  button.ctrl:disabled { opacity: 0.4; cursor: not-allowed; }
  .layout {
    flex: 1;
    width: 100%;
    max-width: 1080px;
    margin: 0 auto;
    padding: 28px 20px 64px;
    display: flex;
    gap: 24px;
    align-items: flex-start;
  }
  .stage {
    flex: 1;
    min-width: 0;
    background: var(--bg-card);
    border: 1px solid var(--line);
    padding: 32px 28px;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
  }
  .hud {
    width: 280px;
    flex-shrink: 0;
    background: var(--bg-card);
    border: 1px solid var(--line);
    padding: 16px;
    font-size: 12px;
  }
  .hud.hidden { display: none; }
  @media (max-width: 860px) {
    .layout { flex-direction: column; }
    .hud { width: 100%; }
  }
  .scene-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding-bottom: 14px;
    margin-bottom: 22px;
    border-bottom: 1px solid var(--line);
  }
  .slugline { font-size: 12px; color: var(--amber); letter-spacing: 0.08em; text-transform: uppercase; }
  .chapter-tag { font-size: 12px; color: var(--paper-muted); }
  .scene-title { font-size: 22px; font-weight: 700; margin-bottom: 18px; letter-spacing: 0.02em; }
  .beats { display: flex; flex-direction: column; gap: 14px; margin-bottom: 28px; }
  .beat-action {
    color: var(--paper-soft);
    background: rgba(255, 255, 255, 0.025);
    border-left: 2px solid rgba(212, 155, 56, 0.5);
    padding: 10px 14px;
    font-size: 15px;
  }
  .beat-tags { display: flex; gap: 8px; margin-bottom: 4px; font-size: 11px; color: var(--amber); }
  .beat-dialogue { padding: 4px 2px; }
  .speaker-row { display: flex; align-items: baseline; gap: 8px; margin-bottom: 2px; }
  .speaker { font-weight: 700; font-size: 14px; color: #fff; letter-spacing: 0.04em; }
  .emotion { font-size: 12px; color: var(--paper-muted); }
  .echo-badge {
    font-size: 10px;
    padding: 1px 6px;
    border: 1px solid rgba(91, 136, 184, 0.45);
    color: var(--inkblue);
  }
  .utterance { font-size: 16px; color: var(--paper-ink); padding-left: 12px; border-left: 1px solid var(--line); }
  .timer-box {
    margin-bottom: 16px;
    padding: 10px 12px;
    background: rgba(217, 78, 52, 0.1);
    border: 1px solid rgba(217, 78, 52, 0.45);
  }
  .timer-head { display: flex; justify-content: space-between; font-size: 12px; color: #f4a393; margin-bottom: 6px; }
  .timer-track { height: 4px; background: rgba(255,255,255,0.1); overflow: hidden; }
  .timer-fill { height: 100%; background: var(--vermilion); transition: width 0.1s linear; }
  .choices-header {
    font-size: 11px;
    letter-spacing: 0.12em;
    color: var(--paper-muted);
    margin-bottom: 10px;
    text-transform: uppercase;
  }
  .choices { display: flex; flex-direction: column; gap: 10px; }
  button.choice-btn {
    width: 100%;
    text-align: left;
    cursor: pointer;
    padding: 13px 16px;
    background: var(--bg-card-elev);
    color: var(--paper-ink);
    border: 1px solid rgba(242, 236, 225, 0.2);
    font-family: inherit;
    font-size: 15px;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    transition: all 0.15s ease;
  }
  button.choice-btn:hover:not(:disabled) {
    border-color: var(--amber);
    transform: translateX(3px);
    background: #2e2a24;
  }
  button.choice-btn.weight-critical { border-left: 3px solid var(--vermilion); }
  button.choice-btn.weight-heavy { border-left: 3px solid var(--amber); }
  button.choice-btn.explore-btn { border-style: dashed; border-color: rgba(91, 136, 184, 0.5); }
  button.choice-btn:disabled {
    cursor: not-allowed;
    opacity: 0.52;
    background: rgba(255, 255, 255, 0.02);
  }
  .choice-key {
    font-size: 11px;
    color: var(--paper-muted);
    border: 1px solid var(--line);
    padding: 1px 6px;
    flex-shrink: 0;
  }
  .choice-hint { display: block; font-size: 12px; color: var(--paper-muted); margin-top: 4px; }
  .locked-hint { display: block; font-size: 12px; color: #e09f87; margin-top: 4px; }
  .ending-card {
    margin-top: 12px;
    padding: 24px;
    border: 1px solid var(--line);
    background: rgba(255, 255, 255, 0.03);
    text-align: center;
  }
  .ending-type { font-size: 11px; letter-spacing: 0.14em; padding: 3px 10px; display: inline-block; margin-bottom: 10px; border: 1px solid var(--line); }
  .ending-good { color: var(--leaf); border-color: var(--leaf); }
  .ending-bad { color: var(--vermilion); border-color: var(--vermilion); }
  .ending-secret { color: var(--inkblue); border-color: var(--inkblue); }
  .ending-neutral { color: var(--paper-soft); }
  .hud-title { font-size: 11px; font-weight: 600; color: var(--paper-muted); letter-spacing: 0.08em; margin-bottom: 8px; text-transform: uppercase; }
  .var-list { display: flex; flex-direction: column; gap: 5px; margin-bottom: 16px; }
  .var-item { display: flex; justify-content: space-between; padding: 4px 8px; background: rgba(255,255,255,0.03); border: 1px solid var(--line); }
  .trail-list { display: flex; flex-direction: column; gap: 4px; max-height: 240px; overflow-y: auto; color: var(--paper-soft); }
  .trail-item { font-size: 11px; padding: 3px 6px; border-left: 2px solid var(--line); }
</style>
</head>
<body>
  <header class="topbar">
    <div class="brand">
      <span class="brand-title">${safeTitle}</span>
      ${safeGenre ? `<span class="badge">${safeGenre}</span>` : ''}
      <span class="badge mono">可玩样片</span>
    </div>
    <div class="toolbar">
      <button type="button" class="ctrl" id="btn-back" disabled>↶ 回退上一抉择</button>
      <button type="button" class="ctrl" id="btn-restart">↻ 从头开始</button>
      <button type="button" class="ctrl" id="btn-hud">导演审片 HUD</button>
    </div>
  </header>

  <main class="layout">
    <section class="stage" id="stage" aria-live="polite"></section>
    <aside class="hud hidden" id="hud">
      <div class="hud-title">实时变量账本</div>
      <div class="var-list mono" id="hud-vars"></div>
      <div class="hud-title">已走路径轨迹</div>
      <div class="trail-list" id="hud-trail"></div>
    </aside>
  </main>

  <script id="fg-project-data" type="application/json">${inlineJson}</script>
  <script>
  (function () {
    const raw = document.getElementById('fg-project-data').textContent;
    const project = JSON.parse(raw);
    const nodeMap = new Map(project.nodes.map(function (n) { return [n.id, n]; }));
    const charById = new Map(project.characters.map(function (c) { return [c.id, c.name]; }));
    const varById = new Map(project.variables.map(function (v) { return [v.id, v]; }));
    const varByNorm = new Map();
    project.variables.forEach(function (v) {
      var k = String(v.name || '').trim().toLowerCase();
      if (!varByNorm.has(k)) varByNorm.set(k, v);
    });

    function refKey(ref) {
      if (ref && ref.varId && varById.has(ref.varId)) return ref.varId;
      var norm = String((ref && ref.name) || '').trim().toLowerCase();
      var hit = varByNorm.get(norm);
      return hit ? hit.id : '#' + norm;
    }

    function compareValues(actual, op, expected) {
      var aNum = Number(actual);
      var eNum = Number(expected);
      var bothNum = actual !== '' && expected !== '' && !Number.isNaN(aNum) && !Number.isNaN(eNum);
      var lhs = bothNum ? aNum : String(actual ?? 0);
      var rhs = bothNum ? eNum : String(expected);
      if (op === '>=') return bothNum && lhs >= rhs;
      if (op === '<=') return bothNum && lhs <= rhs;
      if (op === '>') return bothNum && lhs > rhs;
      if (op === '<') return bothNum && lhs < rhs;
      if (op === '==') return String(lhs) === String(rhs);
      if (op === '!=') return String(lhs) !== String(rhs);
      return true;
    }

    function parseSimpleCond(expr, state) {
      var s = String(expr || '').trim();
      if (!s) return null;
      var orParts = s.split('||');
      if (orParts.length > 1) {
        var anyKnown = false;
        for (var i = 0; i < orParts.length; i++) {
          var r = parseSimpleCond(orParts[i], state);
          if (r === true) return true;
          if (r === false) anyKnown = true;
        }
        return anyKnown ? false : null;
      }
      var andParts = s.split('&&');
      if (andParts.length > 1) {
        var hadBool = false;
        for (var j = 0; j < andParts.length; j++) {
          var ar = parseSimpleCond(andParts[j], state);
          if (ar === false) return false;
          if (ar === true) hadBool = true;
        }
        return hadBool ? true : null;
      }
      var m = s.match(/^\\(?\\s*([a-zA-Z0-9_\\u4e00-\\u9fa5]+)\\s*(>=|<=|==|!=|>|<)\\s*([^)]+?)\\s*\\)?$/);
      if (!m) return null;
      var key = refKey({ name: m[1] });
      var val = m[3].trim().replace(/^["']|["']$/g, '');
      return compareValues(state[key] ?? 0, m[2], val);
    }

    function evalAst(node, state) {
      if (!node) return null;
      if (node.k === 'raw') return null;
      if (node.k === 'cmp') {
        var k = refKey(node.ref);
        return compareValues(state[k] ?? 0, node.op, node.value);
      }
      if (node.k === 'and') {
        var seen = false;
        for (var i = 0; i < node.parts.length; i++) {
          var r = evalAst(node.parts[i], state);
          if (r === false) return false;
          if (r === true) seen = true;
        }
        return seen ? true : null;
      }
      if (node.k === 'or') {
        var seenFalse = false;
        for (var j = 0; j < node.parts.length; j++) {
          var orR = evalAst(node.parts[j], state);
          if (orR === true) return true;
          if (orR === false) seenFalse = true;
        }
        return seenFalse ? false : null;
      }
      return null;
    }

    function evalConditionOrTrue(ast, rawStr, state) {
      var res = ast ? evalAst(ast, state) : parseSimpleCond(rawStr, state);
      return res === null ? true : res;
    }

    function applyEffects(state, choice) {
      var next = Object.assign({}, state);
      var effs = Array.isArray(choice.effects) && choice.effects.length > 0 ? choice.effects : null;
      if (effs) {
        effs.forEach(function (it) {
          if (it.k !== 'eff') return;
          var k = refKey(it.ref);
          var cur = Number(next[k] ?? 0);
          if (it.kind === 'set') next[k] = it.value;
          else if (it.kind === 'inc') next[k] = (Number.isNaN(cur) ? 0 : cur) + Number(it.value);
          else if (it.kind === 'dec') next[k] = (Number.isNaN(cur) ? 0 : cur) - Number(it.value);
        });
        return next;
      }
      return next;
    }

    function makeInitialState() {
      var st = {};
      project.variables.forEach(function (v) {
        var num = Number(v.defaultValue);
        st[v.id] = String(v.defaultValue ?? '').trim() !== '' && !Number.isNaN(num) ? num : (v.defaultValue ?? 0);
      });
      return st;
    }

    var startNode = project.nodes.find(function (n) { return n.type === 'start'; }) || project.nodes[0];
    var currentNodeId = startNode ? startNode.id : null;
    var varState = makeInitialState();
    var usedChoices = new Set();
    var checkpoints = [];
    var trail = [];
    var hudVisible = false;
    var activeTimer = null;

    function clearTimer() {
      if (activeTimer) {
        clearInterval(activeTimer);
        activeTimer = null;
      }
    }

    function esc(s) {
      return String(s ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    function speakerName(item) {
      if (item.speakerId && charById.has(item.speakerId)) return charById.get(item.speakerId);
      return item.speaker || '';
    }

    function resolveEnding(nodeId) {
      var cands = project.endings.filter(function (e) { return e.nodeId === nodeId; });
      if (cands.length === 0) return null;
      var fallback = null;
      for (var i = 0; i < cands.length; i++) {
        var e = cands[i];
        var astRes = e.cond ? evalAst(e.cond, varState) : parseSimpleCond(e.conditions, varState);
        var hasAst = astRes !== null;
        var vcs = e.variableConditions || [];
        var reqs = (e.requiredChoiceIds || []).filter(Boolean);
        var hasExplicit = hasAst || vcs.length > 0 || reqs.length > 0;
        if (!hasExplicit) {
          if (!fallback) fallback = e;
          continue;
        }
        var vcOk = vcs.every(function (vc) {
          var slot = vc.variableId && varById.has(vc.variableId) ? vc.variableId : refKey({ name: vc.variableName });
          return compareValues(varState[slot] ?? 0, vc.operator, vc.value);
        });
        var reqOk = reqs.every(function (cid) { return usedChoices.has(cid); });
        if ((astRes === null || astRes === true) && vcOk && reqOk) return { ending: e, met: true };
      }
      if (fallback) return { ending: fallback, met: true };
      return { ending: cands[0], met: false };
    }

    function chooseOption(choice, nodeTitle) {
      clearTimer();
      checkpoints.push({
        nodeId: currentNodeId,
        varState: Object.assign({}, varState),
        usedChoices: Array.from(usedChoices),
        trail: trail.slice(),
      });
      if (choice.once) usedChoices.add(choice.id);
      varState = applyEffects(varState, choice);
      trail.push(nodeTitle + ' → 「' + choice.text + '」');
      currentNodeId = choice.targetNodeId;
      render();
    }

    function jumpExploreReturn(targetId, nodeTitle) {
      clearTimer();
      checkpoints.push({
        nodeId: currentNodeId,
        varState: Object.assign({}, varState),
        usedChoices: Array.from(usedChoices),
        trail: trail.slice(),
      });
      trail.push(nodeTitle + ' → （探索返回主线）');
      currentNodeId = targetId;
      render();
    }

    function renderHud() {
      var hudEl = document.getElementById('hud');
      hudEl.classList.toggle('hidden', !hudVisible);
      document.getElementById('btn-back').disabled = checkpoints.length === 0;
      if (!hudVisible) return;

      var varsHtml = project.variables.length === 0
        ? '<div style="color:var(--paper-muted)">本项目未声明变量</div>'
        : project.variables.map(function (v) {
            return '<div class="var-item"><span>' + esc(v.name) + '</span><span>' + esc(varState[v.id] ?? 0) + '</span></div>';
          }).join('');
      document.getElementById('hud-vars').innerHTML = varsHtml;

      var trailHtml = trail.length === 0
        ? '<div style="color:var(--paper-muted)">尚在开篇第一场</div>'
        : trail.map(function (t, idx) {
            return '<div class="trail-item">' + (idx + 1) + '. ' + esc(t) + '</div>';
          }).join('');
      document.getElementById('hud-trail').innerHTML = trailHtml;
    }

    function render() {
      clearTimer();
      renderHud();
      var stage = document.getElementById('stage');
      if (!currentNodeId || !nodeMap.has(currentNodeId)) {
        stage.innerHTML = '<p>未找到起始场景节点。</p>';
        return;
      }
      var node = nodeMap.get(currentNodeId);
      var sh = node.sceneHeader;
      var slug = sh && sh.location
        ? (sh.interior || 'INT') + '. ' + sh.location + ' - ' + (sh.timeOfDay || 'DAY')
        : 'SCENE';
      var chapterInfo = [node.chapterTitle, node.actTitle].filter(Boolean).join(' · ');

      var beatsHtml = '';
      if (Array.isArray(node.beats) && node.beats.length > 0) {
        node.beats.forEach(function (b) {
          if (!evalConditionOrTrue(b.cond, b.conditions, varState)) return;
          var hasEcho = String(b.conditions || '').trim() !== '';
          if (b.kind === 'action') {
            var tags = [];
            if (b.shot) tags.push('[' + esc(b.shot) + ']');
            if (b.sfx) tags.push('♪ ' + esc(b.sfx));
            if (hasEcho) tags.push('✦ 路线回响');
            beatsHtml += '<div class="beat-action">'
              + (tags.length ? '<div class="beat-tags mono">' + tags.join(' ') + '</div>' : '')
              + '<div>' + esc(b.text) + '</div></div>';
          } else {
            var who = speakerName(b);
            beatsHtml += '<div class="beat-dialogue">'
              + '<div class="speaker-row">'
              + (who ? '<span class="speaker">' + esc(who) + '</span>' : '')
              + (b.emotion ? '<span class="emotion">（' + esc(b.emotion) + '）</span>' : '')
              + (hasEcho ? '<span class="echo-badge mono">前路回响</span>' : '')
              + '</div>'
              + '<div class="utterance">' + esc(b.text) + '</div></div>';
          }
        });
      } else {
        if (node.sceneDesc) {
          beatsHtml += '<div class="beat-action">' + esc(node.sceneDesc) + '</div>';
        }
        (node.dialogue || []).forEach(function (d) {
          var who = speakerName(d);
          beatsHtml += '<div class="beat-dialogue">'
            + '<div class="speaker-row">'
            + (who ? '<span class="speaker">' + esc(who) + '</span>' : '')
            + (d.emotion ? '<span class="emotion">（' + esc(d.emotion) + '）</span>' : '')
            + '</div><div class="utterance">' + esc(d.text) + '</div></div>';
        });
      }

      var footerHtml = '';
      var unlockedMain = [];

      if (node.type === 'ending') {
        var resolved = resolveEnding(node.id);
        var endObj = resolved ? resolved.ending : null;
        var eType = endObj ? endObj.type : 'neutral';
        var typeLabel = eType === 'good' ? 'GOOD ENDING' : eType === 'bad' ? 'BAD ENDING' : eType === 'secret' ? 'TRUE / SECRET ENDING' : 'ENDING';
        footerHtml = '<div class="ending-card">'
          + '<div class="ending-type mono ending-' + esc(eType) + '">' + typeLabel + '</div>'
          + '<h2 style="font-size:20px;margin-bottom:10px">' + esc(endObj ? endObj.title : node.title) + '</h2>'
          + (endObj && endObj.description ? '<p style="color:var(--paper-soft);margin-bottom:18px">' + esc(endObj.description) + '</p>' : '')
          + '<div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap">'
          + (checkpoints.length > 0 ? '<button type="button" class="ctrl" id="end-back">↶ 回到上一抉择点</button>' : '')
          + '<button type="button" class="ctrl" id="end-restart">↻ 重新游玩全片</button>'
          + '</div></div>';
      } else if (node.type === 'explore' && (!node.choices || node.choices.length === 0) && node.exploreReturnNodeId && nodeMap.has(node.exploreReturnNodeId)) {
        footerHtml = '<div class="choices"><button type="button" class="choice-btn explore-btn" id="btn-explore-return">'
          + '<span>↩ 完成搜证，返回故事主线</span><span class="choice-key mono">Enter</span></button></div>';
      } else {
        var sortedChoices = (node.choices || []).slice().sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
        var visibleItems = [];
        sortedChoices.forEach(function (c) {
          if (!c.targetNodeId || !nodeMap.has(c.targetNodeId)) return;
          if (c.once && usedChoices.has(c.id)) return;
          var met = evalConditionOrTrue(c.cond, c.conditions, varState);
          if (met) {
            var isExp = nodeMap.get(c.targetNodeId).type === 'explore';
            if (!isExp) unlockedMain.push(c);
            visibleItems.push({ choice: c, locked: false, isExplore: isExp });
          } else if (String(c.lockedHint || '').trim() !== '') {
            visibleItems.push({ choice: c, locked: true, isExplore: false });
          }
        });

        var timerCfg = node.choiceTimer;
        if (timerCfg && timerCfg.seconds > 0 && unlockedMain.length > 0) {
          footerHtml += '<div class="timer-box">'
            + '<div class="timer-head mono"><span>⚡ ' + esc(timerCfg.timeoutLabel || '限时抉择') + '</span><span id="timer-sec">' + timerCfg.seconds.toFixed(1) + 's</span></div>'
            + '<div class="timer-track"><div class="timer-fill" id="timer-fill" style="width:100%"></div></div>'
            + '</div>';
        }

        if (visibleItems.length === 0) {
          footerHtml += '<div class="ending-card"><p style="color:#e09f87;margin-bottom:12px">当前变量状态下暂无可用出口（状态软锁）。</p>'
            + (checkpoints.length > 0 ? '<button type="button" class="ctrl" id="end-back">↶ 回退上一抉择</button>' : '')
            + '</div>';
        } else {
          footerHtml += '<div class="choices-header mono">做出你的抉择（支持数字键 1-9）</div><div class="choices">';
          var keyNum = 0;
          visibleItems.forEach(function (item, idx) {
            var c = item.choice;
            var wClass = c.choiceWeight === 'critical' ? 'weight-critical' : c.choiceWeight === 'heavy' ? 'weight-heavy' : '';
            var expClass = item.isExplore ? 'explore-btn' : '';
            var keyBadge = item.locked ? '🔒 锁定' : String(++keyNum);
            footerHtml += '<button type="button" class="choice-btn ' + wClass + ' ' + expClass + '" data-choice-idx="' + idx + '" ' + (item.locked ? 'disabled' : '') + '>'
              + '<div>'
              + '<div>' + (item.isExplore ? '🔍 ' : '') + esc(c.text) + (c.once ? ' <span class="badge mono">单次</span>' : '') + '</div>'
              + (!item.locked && c.consequenceHint ? '<span class="choice-hint">' + esc(c.consequenceHint) + '</span>' : '')
              + (item.locked ? '<span class="locked-hint">🔒 ' + esc(c.lockedHint) + '</span>' : '')
              + '</div>'
              + '<span class="choice-key mono">' + keyBadge + '</span>'
              + '</button>';
          });
          footerHtml += '</div>';
        }

        stage.innerHTML = '<div class="scene-meta"><span class="slugline mono">' + esc(slug) + '</span>'
          + (chapterInfo ? '<span class="chapter-tag">' + esc(chapterInfo) + '</span>' : '')
          + '</div>'
          + '<h1 class="scene-title">' + esc(node.title) + '</h1>'
          + '<div class="beats">' + beatsHtml + '</div>'
          + footerHtml;

        var btns = stage.querySelectorAll('button[data-choice-idx]');
        btns.forEach(function (btn) {
          btn.addEventListener('click', function () {
            var i = Number(btn.getAttribute('data-choice-idx'));
            var picked = visibleItems[i];
            if (picked && !picked.locked) chooseOption(picked.choice, node.title);
          });
        });

        if (timerCfg && timerCfg.seconds > 0 && unlockedMain.length > 0) {
          var totalMs = timerCfg.seconds * 1000;
          var startTs = Date.now();
          activeTimer = setInterval(function () {
            var elapsed = Date.now() - startTs;
            var remain = Math.max(0, totalMs - elapsed);
            var secEl = document.getElementById('timer-sec');
            var fillEl = document.getElementById('timer-fill');
            if (secEl) secEl.textContent = (remain / 1000).toFixed(1) + 's';
            if (fillEl) fillEl.style.width = ((remain / totalMs) * 100).toFixed(1) + '%';
            if (remain <= 0) {
              clearTimer();
              var def = unlockedMain.find(function (c) { return c.id === timerCfg.defaultChoiceId; }) || unlockedMain[0];
              if (def) chooseOption(def, node.title);
            }
          }, 80);
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      stage.innerHTML = '<div class="scene-meta"><span class="slugline mono">' + esc(slug) + '</span>'
        + (chapterInfo ? '<span class="chapter-tag">' + esc(chapterInfo) + '</span>' : '')
        + '</div>'
        + '<h1 class="scene-title">' + esc(node.title) + '</h1>'
        + '<div class="beats">' + beatsHtml + '</div>'
        + footerHtml;

      var expRet = document.getElementById('btn-explore-return');
      if (expRet) {
        expRet.addEventListener('click', function () {
          jumpExploreReturn(node.exploreReturnNodeId, node.title);
        });
      }
      var endBack = document.getElementById('end-back');
      if (endBack) endBack.addEventListener('click', goBack);
      var endRestart = document.getElementById('end-restart');
      if (endRestart) endRestart.addEventListener('click', restartGame);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function goBack() {
      if (checkpoints.length === 0) return;
      clearTimer();
      var snap = checkpoints.pop();
      currentNodeId = snap.nodeId;
      varState = snap.varState;
      usedChoices = new Set(snap.usedChoices);
      trail = snap.trail;
      render();
    }

    function restartGame() {
      clearTimer();
      currentNodeId = startNode ? startNode.id : null;
      varState = makeInitialState();
      usedChoices = new Set();
      checkpoints = [];
      trail = [];
      render();
    }

    document.getElementById('btn-back').addEventListener('click', goBack);
    document.getElementById('btn-restart').addEventListener('click', restartGame);
    document.getElementById('btn-hud').addEventListener('click', function () {
      hudVisible = !hudVisible;
      renderHud();
    });

    window.addEventListener('keydown', function (ev) {
      if (ev.target && (ev.target.tagName === 'INPUT' || ev.target.tagName === 'TEXTAREA')) return;
      if (ev.key >= '1' && ev.key <= '9') {
        var unlockedBtns = Array.from(document.querySelectorAll('#stage button.choice-btn:not(:disabled)'));
        var target = unlockedBtns[Number(ev.key) - 1];
        if (target) target.click();
      } else if (ev.key === 'Enter') {
        var expBtn = document.getElementById('btn-explore-return');
        if (expBtn) expBtn.click();
      }
    });

    render();
  })();
  </script>
</body>
</html>
`
}
