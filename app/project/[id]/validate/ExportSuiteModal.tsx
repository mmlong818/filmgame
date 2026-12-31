'use client'
import { useMemo } from 'react'
import { Button } from '@/app/components/ui/button'
import { Tag } from '@/app/components/ui/tag'
import { useToast } from '@/app/components/toast'
import { exportProjectJson } from '@/lib/persistence'
import { buildLocationShootBreakdown } from '@/lib/export/screenplay'
import { buildStoryboardTtsPack } from '@/lib/export/storyboardPack'
import {
  exportPlayableHtml,
  exportFountainScreenplay,
  openPrintableScreenplay,
  exportShootingScheduleCsv,
  exportShootingScheduleMarkdown,
  exportStoryboardPackJson,
  exportTtsLinesCsv,
  exportUpgradedInk,
} from '@/lib/export/downloads'
import type { Project } from '@/lib/types/project'

export function ExportSuitePanel({
  project,
  onClose,
}: {
  project: Project
  onClose?: () => void
}) {
  const { toast } = useToast()

  const summary = useMemo(() => {
    const shootGroups = buildLocationShootBreakdown(project)
    const pack = buildStoryboardTtsPack(project)
    return {
      sceneCount: project.nodes.length,
      locationGroupCount: shootGroups.length,
      shotCount: pack.totalShots,
      ttsLineCount: pack.totalTtsLines,
    }
  }, [project])

  return (
    <div className="paper-sheet p-5 mb-4 border-l-4 border-l-inkblue">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 mb-4 border-b border-line-soft">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-semibold text-ink">四件套工业交付导出中心</h3>
            <Tag tone="inkblue">制片 · 漫剧 · 审片 · 引擎</Tag>
          </div>
          <p className="text-xs text-pencil mt-1">
            当前规格：<span className="courier text-ink">{summary.sceneCount}</span> 场分支戏 ·{' '}
            合并为 <span className="courier text-ink">{summary.locationGroupCount}</span> 个实拍场地时段组 ·{' '}
            <span className="courier text-ink">{summary.shotCount}</span> 个分镜节拍 ·{' '}
            <span className="courier text-ink">{summary.ttsLineCount}</span> 行配音台词
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer text-xs text-pencil hover:text-vermilion"
          >
            收起 ×
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {/* 1. 独立可玩样片 */}
        <div className="bg-paper-dim border border-line-soft p-3.5 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-xs font-semibold text-ink">1. 独立单文件可玩样片</span>
              <span className="courier text-[11px] text-leaf">.html 离线直玩</span>
            </div>
            <p className="text-xs text-pencil leading-relaxed">
              零联网依赖，发给导演或投资人双击即玩。完整内嵌镜头节拍、条件回响、限时抉择条、置灰锁提示、抉择回溯书签与审片变量账本 HUD。
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                exportPlayableHtml(project)
                toast('独立可玩样片 (.html) 已导出，双击即可离线游玩', 'success')
              }}
            >
              导出可玩样片 (.html)
            </Button>
          </div>
        </div>

        {/* 2. 影视文学剧本与实拍场地顺场表 */}
        <div className="bg-paper-dim border border-line-soft p-3.5 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-xs font-semibold text-ink">2. 影视剧本与实拍场地顺场表</span>
              <span className="courier text-[11px] text-inkblue">.fountain / PDF / .csv</span>
            </div>
            <p className="text-xs text-pencil leading-relaxed">
              标准 Fountain 文学剧本（兼容 Final Draft / Highland 2）与 A4 打印视图；顺场表按「内外景 + 场地 + 时段」自动合并跨分支戏份、集结演员与道具线索。
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                exportFountainScreenplay(project)
                toast('标准 Fountain 剧本 (.fountain) 已导出', 'info')
              }}
            >
              Fountain 剧本
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                const mode = openPrintableScreenplay(project)
                toast(
                  mode === 'opened'
                    ? '已在新标签页打开 A4 打印剧本视图，可直接另存为 PDF'
                    : 'A4 打印版剧本 (.html) 已下载',
                  'info',
                )
              }}
            >
              打印 / PDF 视图
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                exportShootingScheduleCsv(project)
                toast('实拍场地统筹顺场表 (.csv，Excel 直开) 已导出', 'success')
              }}
            >
              实拍顺场表 (.csv)
            </Button>
            <Button
              variant="link"
              size="sm"
              onClick={() => {
                exportShootingScheduleMarkdown(project)
                toast('实拍场地统筹顺场表 (.md) 已导出', 'info')
              }}
            >
              .md 版
            </Button>
          </div>
        </div>

        {/* 3. AI 漫剧分镜与 TTS 配音包 */}
        <div className="bg-paper-dim border border-line-soft p-3.5 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-xs font-semibold text-ink">3. AI 漫剧分镜与 TTS 配音包</span>
              <span className="courier text-[11px] text-amberink">.json / .csv</span>
            </div>
            <p className="text-xs text-pencil leading-relaxed">
              逐节拍拆解景别、画面生成提示词、角色声纹母版、TTS 情绪标签、预估时长与场尾抉择悬停规格，直供动态漫与批量语音合成流水线。
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                exportStoryboardPackJson(project)
                toast('AI 漫剧分镜与配音工程包 (.json) 已导出', 'success')
              }}
            >
              分镜工程包 (.json)
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                exportTtsLinesCsv(project)
                toast('TTS 批量配音台词表 (.csv) 已导出', 'info')
              }}
            >
              TTS 台词表 (.csv)
            </Button>
          </div>
        </div>

        {/* 4. 游戏叙事引擎与项目源档 */}
        <div className="bg-paper-dim border border-line-soft p-3.5 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-xs font-semibold text-ink">4. 叙事引擎脚本与工程备份</span>
              <span className="courier text-[11px] text-pencil">.ink / .json</span>
            </div>
            <p className="text-xs text-pencil leading-relaxed">
              升级版 Inkle 叙事脚本完整输出镜头动作正文、音效标注、`&#123; cond: ... &#125;` 条件回响节拍、`*` 单次选项与同节点多结局判定。
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                exportUpgradedInk(project)
                toast('升级版 .ink 叙事脚本已导出', 'info')
              }}
            >
              导出 .ink 脚本
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                exportProjectJson(project)
                toast('项目完整 JSON 源档已导出', 'info')
              }}
            >
              项目源档 (.json)
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
