'use client'
import Link from 'next/link'
import { Button } from '@/app/components/ui/button'
import { Tag } from '@/app/components/ui/tag'
import { stripWorkflowTags } from '@/lib/ui/endingLabel'
import type { SimulationReport, ValidationQuickFix } from '@/lib/types/project'

type TuneConditionFix = Extract<ValidationQuickFix, { kind: 'tune_condition' }>

const ENDING_BAR_STYLE: Record<string, { bar: string; badge: string; label: string }> = {
  good: { bar: 'bg-leaf', badge: 'text-leaf border-leaf/40', label: 'HE' },
  bad: { bar: 'bg-vermilion', badge: 'text-vermilion border-vermilion/40', label: 'BE' },
  neutral: { bar: 'bg-pencil', badge: 'text-pencil border-line', label: 'NE' },
  secret: { bar: 'bg-inkblue', badge: 'text-inkblue border-inkblue/40', label: 'TE' },
}

export function SimulationPanel({
  simulation,
  projectId,
  onApplyThresholdFix,
  onRerunSimulation,
}: {
  simulation: SimulationReport
  projectId: string
  onApplyThresholdFix: (fix: TuneConditionFix) => void
  onRerunSimulation: () => void
}) {
  const sortedEndings = [...simulation.endingStats].sort((a, b) => b.hits - a.hits)
  const maxEndingHits = Math.max(...sortedEndings.map(e => e.hits), 1)
  const reachedEndingCount = simulation.endingStats.filter(e => e.hits > 0).length
  const deadlockedEndingCount = simulation.endingStats.length - reachedEndingCount

  const completionTone =
    simulation.completionRate >= 0.9
      ? 'text-leaf'
      : simulation.completionRate >= 0.65
        ? 'text-amberink'
        : 'text-vermilion'
  const earlyBeTone = simulation.earlyBadEndingRate > 0.35 ? 'text-vermilion' : 'text-ink'
  const softLockTone = simulation.softLockedRuns > 0 ? 'text-vermilion' : 'text-leaf'
  const coverageTone = deadlockedEndingCount > 0 ? 'text-vermilion' : 'text-leaf'

  return (
    <div className="paper-sheet p-5 mb-4">
      {/* 顶部标题与耗时 */}
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4 pb-3 border-b border-line-soft">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-semibold text-ink">
              {simulation.totalRuns.toLocaleString('zh-CN')} 次蒙特卡洛试玩仿真
            </h3>
            <Tag tone={deadlockedEndingCount === 0 && simulation.softLockedRuns === 0 ? 'leaf' : 'vermilion'}>
              {deadlockedEndingCount === 0 && simulation.softLockedRuns === 0 ? '全路线畅通' : '检出真状态阻塞'}
            </Tag>
          </div>
          <p className="text-xs text-pencil mt-1">
            四类虚拟玩家（直觉随机 · 搜证探索 · 谨慎求生 · 激进速通）各 25% · 实测耗时{' '}
            <span className="courier">{simulation.elapsedMs}ms</span>
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={onRerunSimulation}>
          重新仿真
        </Button>
      </div>

      {/* 四项核心体验指标 */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        <div className="bg-paper-dim border border-line-soft px-3 py-2.5">
          <div className={`courier text-xl font-bold ${completionTone}`}>
            {(simulation.completionRate * 100).toFixed(1)}%
          </div>
          <div className="text-xs text-ink-soft mt-0.5">完播通关率</div>
          <div className="text-[11px] text-pencil mt-0.5">
            {simulation.completedRuns.toLocaleString('zh-CN')} 次抵达结局
          </div>
        </div>

        <div className="bg-paper-dim border border-line-soft px-3 py-2.5">
          <div className={`courier text-xl font-bold ${earlyBeTone}`}>
            {(simulation.earlyBadEndingRate * 100).toFixed(1)}%
          </div>
          <div className="text-xs text-ink-soft mt-0.5">前期即死折损</div>
          <div className="text-[11px] text-pencil mt-0.5">
            {simulation.earlyBadEndingRate > 0.35 ? '高于 35% 劝退警戒线' : '开篇容错处于健康区间'}
          </div>
        </div>

        <div className="bg-paper-dim border border-line-soft px-3 py-2.5">
          <div className={`courier text-xl font-bold ${softLockTone}`}>
            {(simulation.softLockRate * 100).toFixed(1)}%
          </div>
          <div className="text-xs text-ink-soft mt-0.5">中途状态软锁</div>
          <div className="text-[11px] text-pencil mt-0.5">
            {simulation.softLockedRuns > 0
              ? `${simulation.softLockedRuns} 次因条件落空卡死`
              : '0 次中途无出口卡死'}
          </div>
        </div>

        <div className="bg-paper-dim border border-line-soft px-3 py-2.5">
          <div className={`courier text-xl font-bold ${coverageTone}`}>
            {reachedEndingCount}/{simulation.endingStats.length}
          </div>
          <div className="text-xs text-ink-soft mt-0.5">结局有效覆盖</div>
          <div className="text-[11px] text-pencil mt-0.5">
            {deadlockedEndingCount > 0 ? `${deadlockedEndingCount} 个结局达成率为 0%` : '全部结局均可达成'}
          </div>
        </div>
      </div>

      {/* 结局达成率分布 */}
      {sortedEndings.length > 0 && (
        <div className="mb-5">
          <div className="flex items-center justify-between mb-2.5">
            <h4 className="text-xs font-semibold text-ink tracking-wide">结局达成率分布</h4>
            <span className="text-[11px] text-pencil">点击结局可跳回对应剧本节点</span>
          </div>
          <div className="space-y-2">
            {sortedEndings.map(es => {
              const style = ENDING_BAR_STYLE[es.type] ?? ENDING_BAR_STYLE.neutral
              const cleanTitle = stripWorkflowTags(es.title) || es.title
              const widthPct = es.hits > 0 ? Math.max(2, (es.hits / maxEndingHits) * 100) : 0
              return (
                <div key={es.endingId} className="flex items-center gap-2.5">
                  <span
                    className={`courier text-[10px] px-1 py-0.5 border shrink-0 ${style.badge}`}
                    title={es.type}
                  >
                    {style.label}
                  </span>
                  <Link
                    href={`/project/${projectId}/workshop?node=${es.nodeId}`}
                    className="w-32 sm:w-40 text-xs text-ink-soft hover:text-inkblue truncate shrink-0"
                    title={es.title}
                  >
                    {cleanTitle}
                  </Link>
                  <div className="flex-1 h-2.5 bg-pencil/15 overflow-hidden">
                    {es.hits > 0 && (
                      <div className={`h-full ${style.bar}`} style={{ width: `${widthPct}%` }} />
                    )}
                  </div>
                  <div className="w-32 text-right shrink-0 flex items-center justify-end gap-1.5">
                    {es.hits === 0 ? (
                      <span className="text-[11px] text-vermilion font-medium">0% 死锁</span>
                    ) : (
                      <>
                        <span className="courier text-xs text-ink">
                          {(es.rate * 100).toFixed(1)}%
                        </span>
                        <span className="courier text-[11px] text-pencil">
                          ({es.hits})
                        </span>
                      </>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* 章节存活与即死漏斗 */}
      {simulation.chapterFunnel.length >= 2 && (
        <div className="mb-5 pt-4 border-t border-line-soft">
          <h4 className="text-xs font-semibold text-ink tracking-wide mb-2.5">章节进入与即死漏斗</h4>
          <div className="space-y-2">
            {simulation.chapterFunnel.map(ch => (
              <div key={ch.chapterId} className="flex items-center gap-3 text-xs">
                <div className="w-32 sm:w-40 text-ink-soft truncate shrink-0" title={ch.title}>
                  {ch.title}
                </div>
                <div className="flex-1 h-2 bg-pencil/15 overflow-hidden">
                  <div
                    className="h-full bg-inkblue"
                    style={{ width: `${Math.min(100, ch.enterRate * 100)}%` }}
                  />
                </div>
                <div className="w-40 text-right shrink-0 text-[11px] text-pencil">
                  进入 <span className="courier text-ink">{(ch.enterRate * 100).toFixed(1)}%</span>
                  {ch.badEndingDrops > 0 && (
                    <span className={ch.dropRate > 0.35 ? 'text-vermilion ml-1.5' : 'text-pencil ml-1.5'}>
                      · 即死 {(ch.dropRate * 100).toFixed(0)}%
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 门控变量实测分位数与一键调优 */}
      {simulation.gateRecommendations.length > 0 && (
        <div className="pt-4 border-t border-line-soft">
          <div className="flex items-center justify-between mb-2.5 flex-wrap gap-2">
            <h4 className="text-xs font-semibold text-ink tracking-wide">
              门控变量实测分位数与阈值调优（{simulation.gateRecommendations.length}）
            </h4>
            <span className="text-[11px] text-pencil">基于玩家真实抵达该节点时的变量分布计算</span>
          </div>
          <div className="space-y-2.5">
            {simulation.gateRecommendations.map(rec => (
              <div
                key={`${rec.targetType}:${rec.targetId}`}
                className="bg-paper-dim border border-line-soft border-l-4 border-l-amberink px-3.5 py-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap text-xs">
                      <span className="font-medium text-ink">
                        节点「{rec.nodeTitle}」· {rec.label}
                      </span>
                      <span className="courier text-[11px] px-1.5 py-0.5 bg-paper border border-line-soft text-ink-soft">
                        当前：{rec.currentConditions}
                      </span>
                      <span className="courier text-[11px] text-pencil">
                        实测范围 {rec.minObserved}..{rec.maxObserved} · P50={rec.p50} · P90={rec.p90}
                      </span>
                    </div>
                    <p className="text-xs text-pencil mt-1 leading-relaxed">{rec.reason}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {rec.suggestedConditions && (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() =>
                          onApplyThresholdFix({
                            kind: 'tune_condition',
                            targetType: rec.targetType,
                            targetId: rec.targetId,
                            nodeId: rec.nodeId,
                            currentConditions: rec.currentConditions,
                            suggestedConditions: rec.suggestedConditions!,
                          })
                        }
                      >
                        套用 {rec.suggestedConditions}
                      </Button>
                    )}
                    <Link
                      href={`/project/${projectId}/workshop?node=${rec.nodeId}`}
                      className="text-xs text-inkblue hover:text-vermilion underline underline-offset-2"
                    >
                      去该节点 →
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
