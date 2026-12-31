// 影视文学剧本（Fountain + 打印级 A4 视图）与实拍场地统筹顺场表（CSV / Markdown）导出器（Phase 4 纯函数模块）：
// 1. buildFountainScreenplay：遵循 Fountain 1.1 规范（含强制场标题、#Sxx# 场号、角色括号情绪提示与分支跳场指引）；
// 2. buildPrintableScreenplayHtml：生成自带 @media print A4 排版样式的打印级剧本视图（浏览器一键导出 PDF）；
// 3. buildLocationShootBreakdown / buildShootingScheduleCsv / buildShootingScheduleMarkdown：
//    按「内外景 + 场地 + 时段」自动合并跨分支所有戏份、集结演员阵容与涉及的道具/线索清单，直供剧组统筹排期。
import type { Project, StoryNode } from '../types/project.ts'
import { orderedProjectNodes } from '../continuity/topology.ts'
import { speakerLabel } from '../refs/access.ts'
import { stripWorkflowTags } from '../ui/endingLabel.ts'

export interface ShootSceneRef {
  sceneNo: string
  nodeId: string
  title: string
  chapterTitle: string
  nodeType: StoryNode['type']
  durationSeconds: number
}

export interface LocationShootGroup {
  key: string
  interior: 'INT' | 'EXT' | 'INT/EXT'
  interiorZh: string
  location: string
  timeOfDay: 'DAY' | 'NIGHT' | 'DAWN' | 'DUSK' | 'CONTINUOUS'
  timeOfDayZh: string
  scenes: ShootSceneRef[]
  totalDurationSeconds: number
  castNames: string[]
  propsAndClues: string[]
}

const INTERIOR_ZH: Record<string, string> = {
  INT: '内景',
  EXT: '外景',
  'INT/EXT': '内外景',
}

const TIME_ZH: Record<string, string> = {
  DAY: '日',
  NIGHT: '夜',
  DAWN: '拂晓',
  DUSK: '黄昏',
  CONTINUOUS: '连续',
}

function makeSceneNumber(index: number): string {
  return `S${String(index + 1).padStart(2, '0')}`
}

function extractNodeCastNames(node: StoryNode, project: Project): string[] {
  const characters = project.characters ?? []
  const charById = new Map(characters.map(c => [c.id, c.name]))
  const names = new Set<string>()

  for (const cid of node.castIds ?? []) {
    const mapped = charById.get(cid)
    if (mapped) names.add(mapped)
  }

  if (Array.isArray(node.beats) && node.beats.length > 0) {
    for (const b of node.beats) {
      if (b.kind !== 'dialogue') continue
      const who = speakerLabel(
        { id: b.id, speaker: b.speaker, speakerId: b.speakerId, text: b.text, emotion: b.emotion ?? '' },
        characters,
      )
      if (who.trim()) names.add(who.trim())
    }
  } else {
    for (const l of node.dialogue ?? []) {
      const who = speakerLabel(l, characters)
      if (who.trim()) names.add(who.trim())
    }
  }
  return [...names]
}

function extractNodePropsAndClues(node: StoryNode, project: Project): string[] {
  const lore = project.worldAnchor?.loreEntries ?? []
  const found = new Set<string>()
  const corpus = [
    node.title,
    node.sceneDesc,
    node.notes,
    ...(node.beats ?? []).map(b => (b.kind === 'action' ? `${b.text} ${b.sfx ?? ''}` : b.text)),
    ...(node.dialogue ?? []).map(d => d.text),
    ...(node.continuity?.revealedFacts ?? []),
  ].join('\n')

  for (const entry of lore) {
    const name = (entry.name ?? '').trim()
    if (!name) continue
    if (
      corpus.includes(name) ||
      entry.revealNodeId === node.id
    ) {
      found.add(entry.category === 'item' ? `[道具] ${name}` : `[线索] ${name}`)
    }
  }
  return [...found]
}

function csvCell(val: string | number): string {
  const s = String(val ?? '')
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

// ─── 1. 标准 Fountain (.fountain) 文学剧本 ─────────────────────────────────

export function buildFountainScreenplay(project: Project): string {
  const ordered = orderedProjectNodes(project)
  const characters = project.characters ?? []
  const chapterById = new Map((project.chapters ?? []).map(c => [c.id, c]))
  const actById = new Map((project.acts ?? []).map(a => [a.id, a]))
  const sceneNoById = new Map(ordered.map((n, idx) => [n.id, makeSceneNumber(idx)]))

  const lines: string[] = [
    `Title: ${project.title || '未命名互动影游项目'}`,
    'Credit: 互动影游多分支文学剧本',
    'Author: Filmgame Writers\' Room',
    `Draft date: ${new Date().toISOString().slice(0, 10)}`,
  ]
  if (project.worldAnchor?.genre) lines.push(`Genre: ${project.worldAnchor.genre}`)
  if (project.worldAnchor?.storyCore) {
    lines.push(`Notes: 故事核 —— ${project.worldAnchor.storyCore.replace(/\r?\n/g, ' ')}`)
  }
  lines.push('', '===', '')

  if (characters.length > 0) {
    lines.push('/* 登场人物表')
    for (const c of characters) {
      lines.push(` - ${c.name}（${c.role}）：${c.bio || c.motivation || '暂无简介'}`)
    }
    lines.push('*/', '')
  }

  let lastChapterId = ''
  let lastActId = ''

  for (let idx = 0; idx < ordered.length; idx++) {
    const node = ordered[idx]
    const sceneNo = sceneNoById.get(node.id)!
    const act = actById.get(node.actId)
    const ch = act ? chapterById.get(act.chapterId) : undefined

    if (ch && ch.id !== lastChapterId) {
      lines.push(`# ${ch.title}`, '')
      lastChapterId = ch.id
    }
    if (act && act.id !== lastActId) {
      lines.push(`## ${act.title}`, '')
      lastActId = act.id
    }

    const interior = node.sceneHeader?.interior ?? 'INT'
    const location = (node.sceneHeader?.location ?? '').trim() || node.title || '未标注场地'
    const timeOfDay = node.sceneHeader?.timeOfDay ?? 'DAY'
    // 前置句点 '.' 为 Fountain 强制场标题语法，兼容中英混排场名与末尾 #场号#
    lines.push(
      `.${interior}. ${location} - ${timeOfDay}（${INTERIOR_ZH[interior] ?? '内景'} · ${TIME_ZH[timeOfDay] ?? '日'}） — ${node.title} #${sceneNo}#`,
      '',
    )

    const cast = extractNodeCastNames(node, project)
    if (cast.length > 0) {
      lines.push(`[[本场人物：${cast.join('、')}]]`)
    }
    if (node.continuity?.entrySituation) {
      lines.push(`[[承接上场：${node.continuity.entrySituation}]]`)
    }
    if (cast.length > 0 || node.continuity?.entrySituation) lines.push('')

    if (Array.isArray(node.beats) && node.beats.length > 0) {
      for (const beat of node.beats) {
        const cond = (beat.conditions ?? '').trim()
        if (cond) lines.push(`[[路线回响条件: ${cond}]]`)

        if (beat.kind === 'action') {
          const prefixParts: string[] = []
          if (beat.shot) prefixParts.push(`[${beat.shot}]`)
          if (beat.sfx) prefixParts.push(`[音效: ${beat.sfx}]`)
          const prefix = prefixParts.length > 0 ? `${prefixParts.join(' ')} ` : ''
          lines.push(`${prefix}${beat.text}`, '')
        } else {
          const who =
            speakerLabel(
              { id: beat.id, speaker: beat.speaker, speakerId: beat.speakerId, text: beat.text, emotion: beat.emotion ?? '' },
              characters,
            ) || '画外音'
          // Fountain 角色名若含小写或中文，前置 '@' 强制识别为 Character Cue
          lines.push(`@${who}`)
          if ((beat.emotion ?? '').trim()) lines.push(`(${beat.emotion!.trim()})`)
          lines.push(beat.text, '')
        }
      }
    } else {
      if (node.sceneDesc) lines.push(node.sceneDesc, '')
      for (const line of node.dialogue ?? []) {
        const who = speakerLabel(line, characters) || '画外音'
        lines.push(`@${who}`)
        if ((line.emotion ?? '').trim()) lines.push(`(${line.emotion.trim()})`)
        lines.push(line.text, '')
      }
    }

    // 场尾分支跳转或结局落幕标注
    if (node.type === 'ending') {
      const endings = (project.endings ?? []).filter(e => e.nodeId === node.id)
      if (endings.length > 0) {
        for (const e of endings) {
          const condSuffix = (e.conditions ?? '').trim() ? ` [条件: ${e.conditions}]` : ''
          lines.push(`> === 结局 [${e.type.toUpperCase()}]：${stripWorkflowTags(e.title) || e.title}${condSuffix} ===`)
          if (e.description) lines.push(e.description)
          lines.push('')
        }
      } else {
        lines.push(`> === 结局落幕：${node.title} ===`, '')
      }
    } else if (node.type === 'explore' && node.choices.length === 0 && node.exploreReturnNodeId) {
      const retNo = sceneNoById.get(node.exploreReturnNodeId) ?? node.exploreReturnNodeId
      lines.push(`> 搜证完毕，自动折返主线场次 #${retNo}#`, '')
    } else if (node.choices.length > 0) {
      const timerNote = node.choiceTimer?.seconds ? `（限时 ${node.choiceTimer.seconds} 秒）` : ''
      lines.push(`> 互动抉择点${timerNote}：`)
      for (const c of node.choices) {
        const targetNo = c.targetNodeId ? (sceneNoById.get(c.targetNodeId) ?? c.targetNodeId) : '未连线'
        const meta: string[] = []
        if ((c.conditions ?? '').trim()) meta.push(`条件: ${c.conditions}`)
        if ((c.variableEffects ?? '').trim()) meta.push(`效果: ${c.variableEffects}`)
        if (c.once) meta.push('单次')
        if ((c.lockedHint ?? '').trim()) meta.push(`锁提示: ${c.lockedHint}`)
        const metaStr = meta.length > 0 ? ` （${meta.join(' | ')}）` : ''
        lines.push(`- 「${c.text}」${metaStr} → 跳往 #${targetNo}#`)
      }
      lines.push('')
    }
  }

  return lines.join('\n')
}

// ─── 2. 打印级 A4 文学剧本 HTML（供一键打印 / 另存为 PDF） ──────────────────

function escHtml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function buildPrintableScreenplayHtml(project: Project): string {
  const ordered = orderedProjectNodes(project)
  const characters = project.characters ?? []
  const sceneNoById = new Map(ordered.map((n, idx) => [n.id, makeSceneNumber(idx)]))

  const scenesHtml = ordered
    .map((node, idx) => {
      const sceneNo = makeSceneNumber(idx)
      const interior = node.sceneHeader?.interior ?? 'INT'
      const location = (node.sceneHeader?.location ?? '').trim() || node.title || '未标注场地'
      const timeOfDay = node.sceneHeader?.timeOfDay ?? 'DAY'
      const cast = extractNodeCastNames(node, project)

      const bodyParts: string[] = []
      if (Array.isArray(node.beats) && node.beats.length > 0) {
        for (const b of node.beats) {
          const condTag = (b.conditions ?? '').trim()
            ? `<span class="cond-tag">[回响条件: ${escHtml(b.conditions!)}]</span> `
            : ''
          if (b.kind === 'action') {
            const shot = b.shot ? `<strong>[${escHtml(b.shot)}]</strong> ` : ''
            const sfx = b.sfx ? `<em>（音效：${escHtml(b.sfx)}）</em> ` : ''
            bodyParts.push(`<p class="action">${condTag}${shot}${sfx}${escHtml(b.text)}</p>`)
          } else {
            const who =
              speakerLabel(
                { id: b.id, speaker: b.speaker, speakerId: b.speakerId, text: b.text, emotion: b.emotion ?? '' },
                characters,
              ) || '画外音'
            bodyParts.push(
              `<div class="dialogue-block">` +
                `<div class="character">${escHtml(who)} ${condTag}</div>` +
                (b.emotion ? `<div class="parenthetical">（${escHtml(b.emotion)}）</div>` : '') +
                `<div class="dialogue">${escHtml(b.text)}</div>` +
                `</div>`,
            )
          }
        }
      } else {
        if (node.sceneDesc) bodyParts.push(`<p class="action">${escHtml(node.sceneDesc)}</p>`)
        for (const l of node.dialogue ?? []) {
          const who = speakerLabel(l, characters) || '画外音'
          bodyParts.push(
            `<div class="dialogue-block">` +
              `<div class="character">${escHtml(who)}</div>` +
              (l.emotion ? `<div class="parenthetical">（${escHtml(l.emotion)}）</div>` : '') +
              `<div class="dialogue">${escHtml(l.text)}</div>` +
              `</div>`,
          )
        }
      }

      let branchHtml = ''
      if (node.type === 'ending') {
        branchHtml = `<div class="transition">—— 结局场落幕（${escHtml(node.title)}） ——</div>`
      } else if (node.choices.length > 0) {
        const items = node.choices
          .map(c => {
            const tNo = c.targetNodeId ? (sceneNoById.get(c.targetNodeId) ?? c.targetNodeId) : 'END'
            const cond = (c.conditions ?? '').trim() ? ` [${escHtml(c.conditions)}]` : ''
            return `<li>「${escHtml(c.text)}」${cond} → <strong>#${escHtml(tNo)}</strong></li>`
          })
          .join('')
        branchHtml = `<div class="branch-box"><div class="branch-title">互动分支点${node.choiceTimer?.seconds ? `（限时 ${node.choiceTimer.seconds}s）` : ''}</div><ul>${items}</ul></div>`
      }

      return `<section class="scene">
        <div class="slugline"><span>#${sceneNo} · ${INTERIOR_ZH[interior] ?? '内景'} · ${escHtml(location)} · ${TIME_ZH[timeOfDay] ?? '日'}</span><span>${escHtml(node.title)}</span></div>
        ${cast.length > 0 ? `<div class="cast-line">出场人物：${escHtml(cast.join('、'))}</div>` : ''}
        ${bodyParts.join('\n')}
        ${branchHtml}
      </section>`
    })
    .join('\n')

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<title>${escHtml(project.title)} · 影视文学剧本（A4 打印版）</title>
<style>
  @page { size: A4; margin: 20mm 22mm; }
  body { font-family: "Noto Serif SC", "Songti SC", serif; color: #111; background: #f6f4ef; margin: 0; padding: 24px; line-height: 1.7; }
  .toolbar { max-width: 780px; margin: 0 auto 16px; display: flex; justify-content: space-between; align-items: center; font-size: 13px; }
  .toolbar button { cursor: pointer; padding: 6px 14px; background: #111; color: #fff; border: none; }
  .sheet { max-width: 780px; margin: 0 auto; background: #fff; padding: 48px 56px; box-shadow: 0 4px 20px rgba(0,0,0,0.08); }
  @media print {
    body { background: #fff; padding: 0; }
    .toolbar { display: none; }
    .sheet { box-shadow: none; padding: 0; max-width: none; }
  }
  .cover { text-align: center; padding: 36px 0 28px; border-bottom: 2px solid #111; margin-bottom: 32px; }
  .cover h1 { font-size: 28px; margin: 0 0 8px; letter-spacing: 0.06em; }
  .scene { margin-bottom: 28px; page-break-inside: avoid; }
  .slugline { display: flex; justify-content: space-between; font-weight: 700; font-size: 14px; background: #f0eee8; padding: 5px 10px; border-left: 4px solid #111; margin-bottom: 8px; }
  .cast-line { font-size: 12px; color: #555; margin-bottom: 10px; }
  .action { font-size: 14px; margin: 8px 0; }
  .dialogue-block { width: 78%; margin: 10px auto; }
  .character { text-align: center; font-weight: 700; font-size: 13.5px; letter-spacing: 0.05em; }
  .parenthetical { text-align: center; font-size: 12px; color: #555; }
  .dialogue { font-size: 14px; margin-top: 2px; }
  .cond-tag { font-family: monospace; font-size: 11px; color: #2b5c8f; }
  .branch-box { margin-top: 12px; padding: 8px 12px; border: 1px dashed #888; font-size: 12.5px; background: #faf9f6; }
  .branch-title { font-weight: 700; margin-bottom: 4px; }
  .branch-box ul { margin: 0; padding-left: 18px; }
  .transition { text-align: right; font-weight: 700; font-size: 13px; margin-top: 12px; }
</style>
</head>
<body>
  <div class="toolbar">
    <span>《${escHtml(project.title)}》标准 A4 影视文学剧本预览（共 ${ordered.length} 场）</span>
    <button type="button" onclick="window.print()">打印 / 导出 PDF</button>
  </div>
  <div class="sheet">
    <header class="cover">
      <h1>${escHtml(project.title)}</h1>
      <p style="font-size:13px;color:#555">${escHtml(project.worldAnchor?.genre ?? '互动影游文学剧本')} · 共 ${ordered.length} 场</p>
      ${project.worldAnchor?.storyCore ? `<p style="font-size:13px;max-width:560px;margin:12px auto 0;color:#333">${escHtml(project.worldAnchor.storyCore)}</p>` : ''}
    </header>
    ${scenesHtml}
  </div>
</body>
</html>`
}

// ─── 3. 实拍场地统筹顺场表（按「内外景 + 场地 + 时段」跨分支合并） ──────────

export function buildLocationShootBreakdown(project: Project): LocationShootGroup[] {
  const ordered = orderedProjectNodes(project)
  const chapterById = new Map((project.chapters ?? []).map(c => [c.id, c]))
  const actById = new Map((project.acts ?? []).map(a => [a.id, a]))

  const groups = new Map<string, {
    interior: 'INT' | 'EXT' | 'INT/EXT'
    location: string
    timeOfDay: 'DAY' | 'NIGHT' | 'DAWN' | 'DUSK' | 'CONTINUOUS'
    scenes: ShootSceneRef[]
    totalDurationSeconds: number
    castSet: Set<string>
    propsSet: Set<string>
  }>()

  ordered.forEach((node, idx) => {
    const interior = node.sceneHeader?.interior ?? 'INT'
    const rawLoc = (node.sceneHeader?.location ?? '').trim()
    const location = rawLoc || '待定主景（未标注场地）'
    const timeOfDay = node.sceneHeader?.timeOfDay ?? 'DAY'
    const normLoc = location.replace(/\s+/g, ' ').toLowerCase()
    const key = `${interior}|${normLoc}|${timeOfDay}`

    let g = groups.get(key)
    if (!g) {
      g = {
        interior,
        location,
        timeOfDay,
        scenes: [],
        totalDurationSeconds: 0,
        castSet: new Set<string>(),
        propsSet: new Set<string>(),
      }
      groups.set(key, g)
    }

    const act = actById.get(node.actId)
    const ch = act ? chapterById.get(act.chapterId) : undefined
    const dur = Math.max(10, node.durationSeconds || (node.dialogue?.length ?? 1) * 15)

    g.scenes.push({
      sceneNo: makeSceneNumber(idx),
      nodeId: node.id,
      title: node.title || '未命名场次',
      chapterTitle: ch?.title ?? '',
      nodeType: node.type,
      durationSeconds: dur,
    })
    g.totalDurationSeconds += dur
    for (const actor of extractNodeCastNames(node, project)) g.castSet.add(actor)
    for (const prop of extractNodePropsAndClues(node, project)) g.propsSet.add(prop)
  })

  return [...groups.entries()]
    .map(([key, g]) => ({
      key,
      interior: g.interior,
      interiorZh: INTERIOR_ZH[g.interior] ?? '内景',
      location: g.location,
      timeOfDay: g.timeOfDay,
      timeOfDayZh: TIME_ZH[g.timeOfDay] ?? '日',
      scenes: g.scenes,
      totalDurationSeconds: g.totalDurationSeconds,
      castNames: [...g.castSet],
      propsAndClues: [...g.propsSet],
    }))
    .sort((a, b) => b.scenes.length - a.scenes.length || b.totalDurationSeconds - a.totalDurationSeconds)
}

export function buildShootingScheduleCsv(project: Project): string {
  const groups = buildLocationShootBreakdown(project)
  const header = [
    '统筹组号',
    '内外景',
    '实拍场地',
    '时段',
    '合并场次数',
    '预估总时长(分)',
    '包含跨分支场号与标题',
    '集结演员名单',
    '涉及道具与关键线索',
  ]
  const rows = [header.map(csvCell).join(',')]

  groups.forEach((g, idx) => {
    const sceneList = g.scenes.map(s => `${s.sceneNo}《${s.title}》`).join(' / ')
    rows.push(
      [
        `L${String(idx + 1).padStart(2, '0')}`,
        `${g.interiorZh} (${g.interior})`,
        g.location,
        `${g.timeOfDayZh} (${g.timeOfDay})`,
        g.scenes.length,
        (g.totalDurationSeconds / 60).toFixed(1),
        sceneList,
        g.castNames.join('、') || '（群演/空镜）',
        g.propsAndClues.join('、') || '—',
      ]
        .map(csvCell)
        .join(','),
    )
  })

  // 前置 UTF-8 BOM 确保 Windows Excel 双击直开中文不乱码
  return '\uFEFF' + rows.join('\r\n')
}

export function buildShootingScheduleMarkdown(project: Project): string {
  const groups = buildLocationShootBreakdown(project)
  const totalScenes = groups.reduce((acc, g) => acc + g.scenes.length, 0)
  const lines: string[] = [
    `# 《${project.title}》实拍场地统筹顺场表（跨分支合并）`,
    '',
    `> 共合并 **${totalScenes}** 个分支场次至 **${groups.length}** 个独立实拍景别时段组（同一场地跨主线/支线/结局戏份集中排期拍摄）。`,
    '',
    '| 组号 | 内外景·时段 | 实拍场地 | 场数 | 预估成片 | 跨分支合并场次清单 | 集结演员 | 道具与关键线索 |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ]

  groups.forEach((g, idx) => {
    const code = `L${String(idx + 1).padStart(2, '0')}`
    const sceneText = g.scenes.map(s => `\`${s.sceneNo}\` ${s.title}`).join('；')
    const mins = (g.totalDurationSeconds / 60).toFixed(1)
    lines.push(
      `| ${code} | ${g.interiorZh}·${g.timeOfDayZh} | **${g.location}** | ${g.scenes.length} | ${mins} 分钟 | ${sceneText} | ${g.castNames.join('、') || '—'} | ${g.propsAndClues.join('、') || '—'} |`,
    )
  })

  return lines.join('\n')
}
