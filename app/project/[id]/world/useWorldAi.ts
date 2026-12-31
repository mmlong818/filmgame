'use client'
// world 页 5 个页面级 AI 动作（角色卡的声音指纹动作独立、自持于 CharacterCard 内）。
// 抽成 hook 避免 page.tsx 把 5 套 loading/error 状态机与请求逻辑全堆进主渲染函数。
import { useState } from 'react'
import { nanoid } from 'nanoid'
import { aiJson } from '@/lib/ai/client'
import { useAiAction } from '@/lib/hooks/useAiAction'
import { resolveCharacter } from '@/lib/refs/resolve'
import type { WorldAnchor, Character, CharacterRelation, LoreEntry, LoreCategory, EndingDesign, Variable, AiReview } from '@/lib/types/project'

interface Params {
  form: WorldAnchor
  characters: Character[]
  setForm: (updater: (f: WorldAnchor) => WorldAnchor) => void
  markUserEdited: () => void
  setEndingsDesign: (endings: EndingDesign[]) => void
  /** 不带 id：由 store 按名字对账分配（同名沿用旧 id），AI 覆盖不再让全项目引用悬空 */
  setCharacters: (characters: Omit<Character, 'id'>[]) => void
  setVariables: (variables: Omit<Variable, 'id'>[]) => void
  setRelations: (relations: CharacterRelation[]) => void
  setLoreEntries: (entries: LoreEntry[]) => void
}

export function useWorldAi({
  form, characters, setForm, markUserEdited,
  setEndingsDesign, setCharacters, setVariables, setRelations, setLoreEntries,
}: Params) {
  const [review, setReview] = useState<AiReview | null>(null)
  const reviewAi = useAiAction()
  const fixAi = useAiAction()
  const endingsAi = useAiAction()
  const charactersAi = useAiAction()
  const variablesAi = useAiAction()
  const bibleAi = useAiAction()

  async function handleAiReview() {
    setReview(null)
    const data = await reviewAi.run('AI 专家审查', signal =>
      aiJson<{ result: AiReview }>('world', 'review', { ...form, characters }, signal),
    )
    if (data) setReview(data.result)
  }

  async function fixIssues(issues: AiReview['issues']) {
    const data = await fixAi.run('AI 修正', signal =>
      aiJson<{ result: Partial<WorldAnchor> }>('world', 'fix_issues', { worldAnchor: form, issues }, signal),
    )
    if (data) {
      markUserEdited()
      setForm(f => ({ ...f, ...data.result }))
    }
  }

  async function generateEndings() {
    const data = await endingsAi.run('AI 设计结局线', signal =>
      aiJson<{ result?: { endings?: EndingDesign[] } }>('world', 'endings_design', { worldAnchor: form, characters }, signal),
    )
    const endings = data?.result?.endings
    if (endings) {
      setEndingsDesign(endings)
      setForm(f => ({ ...f, endingsDesign: endings }))
    }
  }

  async function generateCharacters() {
    const data = await charactersAi.run('AI 生成角色', signal =>
      aiJson<{ result?: { characters?: Array<Record<string, unknown>> } }>('world', 'suggest_characters', { worldAnchor: form }, signal),
    )
    const list = data?.result?.characters
    if (Array.isArray(list)) {
      setCharacters(list.map(c => ({
        name: String(c.name ?? '新角色'),
        role: (c.role ?? 'support') as Character['role'],
        motivation: String(c.motivation ?? ''),
        relationship: String(c.relationship ?? ''),
        wound: typeof c.wound === 'string' ? c.wound : undefined,
        lie: typeof c.lie === 'string' ? c.lie : undefined,
        want: typeof c.want === 'string' ? c.want : undefined,
        need: typeof c.need === 'string' ? c.need : undefined,
        bio: typeof c.bio === 'string' ? c.bio : undefined,
        secrets: Array.isArray(c.secrets) ? c.secrets.map(String) : undefined,
        blindSpots: Array.isArray(c.blindSpots) ? c.blindSpots.map(String) : undefined,
      })))
    }
  }

  async function suggestVariables() {
    const data = await variablesAi.run('AI 建议变量', signal =>
      aiJson<{ result?: { variables?: Array<Record<string, string>> } }>('world', 'suggest_variables', { worldAnchor: form, characters }, signal),
    )
    const list = data?.result?.variables
    if (Array.isArray(list)) {
      setVariables(list.map(v => ({
        name: v.name ?? 'var',
        type: (v.type ?? 'counter') as Variable['type'],
        defaultValue: v.defaultValue ?? '0',
        description: v.description ?? '',
      })))
    }
  }

  async function generateBible() {
    const data = await bibleAi.run('AI 构建关系网与线索库', signal =>
      aiJson<{
        result?: {
          relations?: Array<{ fromName: string; toName: string; publicStance: string; privateTension: string; leverage?: string }>
          loreEntries?: Array<{ name: string; category: LoreCategory; summary: string; secretTruth?: string }>
        }
      }>('world', 'suggest_bible', { worldAnchor: form, characters }, signal),
    )
    if (!data?.result) return

    if (Array.isArray(data.result.relations)) {
      const mapped: CharacterRelation[] = []
      for (const r of data.result.relations) {
        const from = resolveCharacter(characters, r.fromName)
        const to = resolveCharacter(characters, r.toName)
        if (from.kind === 'bound' && to.kind === 'bound' && from.item.id !== to.item.id) {
          mapped.push({
            id: nanoid(8),
            fromId: from.item.id,
            toId: to.item.id,
            publicStance: r.publicStance ?? '',
            privateTension: r.privateTension ?? '',
            ...(r.leverage ? { leverage: r.leverage } : {}),
          })
        }
      }
      if (mapped.length > 0) {
        setRelations(mapped)
        setForm(f => ({ ...f, relations: mapped }))
      }
    }

    if (Array.isArray(data.result.loreEntries) && data.result.loreEntries.length > 0) {
      const entries: LoreEntry[] = data.result.loreEntries.map(l => ({
        id: nanoid(8),
        name: l.name ?? '线索',
        category: l.category ?? 'clue',
        summary: l.summary ?? '',
        ...(l.secretTruth ? { secretTruth: l.secretTruth } : {}),
      }))
      setLoreEntries(entries)
      setForm(f => ({ ...f, loreEntries: entries }))
    }
  }

  return {
    review, reviewAi, fixAi, endingsAi, charactersAi, variablesAi, bibleAi,
    handleAiReview, fixIssues, generateEndings, generateCharacters, suggestVariables, generateBible,
  }
}
