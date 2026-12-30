// 工业交付四件套客户端下载与打印触发器（仅在浏览器端按钮点击时调用；纯文本生成逻辑均位于同目录各模块便于 node:test 测试）
import type { Project } from '../types/project.ts'
import { buildPlayableHtml } from './htmlPlayer.ts'
import {
  buildFountainScreenplay,
  buildPrintableScreenplayHtml,
  buildShootingScheduleCsv,
  buildShootingScheduleMarkdown,
} from './screenplay.ts'
import { buildStoryboardJson, buildTtsLinesCsv } from './storyboardPack.ts'
import { buildInkSource } from './ink.ts'

function safeFileStem(title: string): string {
  const cleaned = (title || 'filmgame-project').replace(/[\\/:*?"<>|]+/g, '_').trim()
  return cleaned || 'filmgame-project'
}

function triggerDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function exportPlayableHtml(project: Project): void {
  triggerDownload(
    buildPlayableHtml(project),
    `${safeFileStem(project.title)}-可玩样片.html`,
    'text/html;charset=utf-8',
  )
}

export function exportFountainScreenplay(project: Project): void {
  triggerDownload(
    buildFountainScreenplay(project),
    `${safeFileStem(project.title)}.fountain`,
    'text/plain;charset=utf-8',
  )
}

export function openPrintableScreenplay(project: Project): 'opened' | 'downloaded' {
  const html = buildPrintableScreenplayHtml(project)
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const win = window.open(url, '_blank', 'noopener')
  if (win) {
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
    return 'opened'
  }
  // 浏览器拦截弹窗时自动退回文件下载，绝不静默失败
  URL.revokeObjectURL(url)
  triggerDownload(html, `${safeFileStem(project.title)}-文学剧本A4打印版.html`, 'text/html;charset=utf-8')
  return 'downloaded'
}

export function exportShootingScheduleCsv(project: Project): void {
  triggerDownload(
    buildShootingScheduleCsv(project),
    `${safeFileStem(project.title)}-实拍场地统筹顺场表.csv`,
    'text/csv;charset=utf-8',
  )
}

export function exportShootingScheduleMarkdown(project: Project): void {
  triggerDownload(
    buildShootingScheduleMarkdown(project),
    `${safeFileStem(project.title)}-实拍场地统筹顺场表.md`,
    'text/markdown;charset=utf-8',
  )
}

export function exportStoryboardPackJson(project: Project): void {
  triggerDownload(
    buildStoryboardJson(project),
    `${safeFileStem(project.title)}-漫剧分镜与配音包.json`,
    'application/json;charset=utf-8',
  )
}

export function exportTtsLinesCsv(project: Project): void {
  triggerDownload(
    buildTtsLinesCsv(project),
    `${safeFileStem(project.title)}-TTS配音台词表.csv`,
    'text/csv;charset=utf-8',
  )
}

export function exportUpgradedInk(project: Project): void {
  triggerDownload(
    buildInkSource(project),
    `${safeFileStem(project.title)}.ink`,
    'text/plain;charset=utf-8',
  )
}
