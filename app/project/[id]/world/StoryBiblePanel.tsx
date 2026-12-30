'use client'
import { nanoid } from 'nanoid'
import { Button } from '@/app/components/ui/button'
import { IndexCard } from '@/app/components/ui/index-card'
import { ConfirmButton } from '@/app/components/ui/confirm'
import { SectionHeading } from './widgets'
import { BufferedInput } from './ai-widgets'
import type { Character, CharacterRelation, LoreEntry, LoreCategory, StoryNode } from '@/lib/types/project'

const LORE_CATEGORIES: { value: LoreCategory; label: string }[] = [
  { value: 'clue', label: '线索' },
  { value: 'item', label: '道具' },
  { value: 'rule', label: '规则' },
  { value: 'location', label: '场地' },
]

interface Props {
  characters: Character[]
  nodes: StoryNode[]
  relations: CharacterRelation[]
  loreEntries: LoreEntry[]
  onChangeRelations: (relations: CharacterRelation[]) => void
  onChangeLoreEntries: (entries: LoreEntry[]) => void
}

/** 角色设定知识库扩展面板：人物有向关系张力矩阵 + 世界线索与道具辞典（含防剧透揭晓节点绑定） */
export function StoryBiblePanel({
  characters,
  nodes,
  relations,
  loreEntries,
  onChangeRelations,
  onChangeLoreEntries,
}: Props) {
  function addRelation() {
    if (characters.length < 2) return
    const next: CharacterRelation = {
      id: nanoid(8),
      fromId: characters[0].id,
      toId: characters[1].id,
      publicStance: '',
      privateTension: '',
      leverage: '',
    }
    onChangeRelations([...relations, next])
  }

  function updateRelation(id: string, patch: Partial<CharacterRelation>) {
    onChangeRelations(relations.map(r => (r.id === id ? { ...r, ...patch } : r)))
  }

  function deleteRelation(id: string) {
    onChangeRelations(relations.filter(r => r.id !== id))
  }

  function addLore() {
    const next: LoreEntry = {
      id: nanoid(8),
      name: '新线索',
      category: 'clue',
      summary: '',
      secretTruth: '',
    }
    onChangeLoreEntries([...loreEntries, next])
  }

  function updateLore(id: string, patch: Partial<LoreEntry>) {
    onChangeLoreEntries(loreEntries.map(l => (l.id === id ? { ...l, ...patch } : l)))
  }

  function deleteLore(id: string) {
    onChangeLoreEntries(loreEntries.filter(l => l.id !== id))
  }

  return (
    <div className="space-y-6 pt-2">
      {/* ── 人物关系张力矩阵 ── */}
      <div>
        <SectionHeading
          title="人物关系张力矩阵"
          hint="编剧室写对手戏时仅提取同台角色间的关系边，区分「表面态度」与「私下暗流/把柄」"
          action={
            <Button variant="ghost" size="sm" onClick={addRelation} disabled={characters.length < 2}>
              + 添加关系
            </Button>
          }
        />
        {characters.length < 2 ? (
          <p className="text-xs text-pencil italic">至少需要 2 名角色才能建立关系矩阵</p>
        ) : relations.length === 0 ? (
          <p className="text-xs text-pencil italic">尚无关系边——点击「+ 添加关系」或使用右侧「AI 构建关系网与线索库」</p>
        ) : (
          <div className="space-y-2">
            {relations.map(rel => (
              <IndexCard key={rel.id} pinned={false} className="space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <select
                    value={rel.fromId}
                    onChange={e => updateRelation(rel.id, { fromId: e.target.value })}
                    className="bg-paper border border-line px-2 py-1 text-xs font-medium text-ink focus:border-inkblue focus:outline-none cursor-pointer"
                  >
                    {characters.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  <span className="text-xs text-pencil">对</span>
                  <select
                    value={rel.toId}
                    onChange={e => updateRelation(rel.id, { toId: e.target.value })}
                    className="bg-paper border border-line px-2 py-1 text-xs font-medium text-ink focus:border-inkblue focus:outline-none cursor-pointer"
                  >
                    {characters.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                  <ConfirmButton
                    size="sm"
                    variant="ghost"
                    confirmLabel="确认删除此关系"
                    className="ml-auto"
                    onConfirm={() => deleteRelation(rel.id)}
                  >
                    ✕
                  </ConfirmButton>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-1.5">
                  <BufferedInput
                    value={rel.publicStance}
                    onCommit={v => updateRelation(rel.id, { publicStance: v })}
                    placeholder="表面公开态度（如：关怀下属）"
                    className="text-xs"
                  />
                  <BufferedInput
                    value={rel.privateTension}
                    onCommit={v => updateRelation(rel.id, { privateTension: v })}
                    placeholder="私下暗流张力（如：怕被她拖累）"
                    className="text-xs"
                  />
                  <BufferedInput
                    value={rel.leverage ?? ''}
                    onCommit={v => updateRelation(rel.id, { leverage: v || undefined })}
                    placeholder="筹码/把柄（可选）"
                    className="text-xs"
                  />
                </div>
              </IndexCard>
            ))}
          </div>
        )}
      </div>

      {/* ── 世界线索与关键道具库 ── */}
      <div>
        <SectionHeading
          title="世界线索与道具知识库"
          hint="记录核心线索、道具与隐藏真相；绑定揭晓节点后，编剧室会在上游场次严禁角色提前说漏真相"
          action={<Button variant="ghost" size="sm" onClick={addLore}>+ 添加条目</Button>}
        />
        {loreEntries.length === 0 ? (
          <p className="text-xs text-pencil italic">尚无线索条目——可手动添加或由右侧「AI 构建关系网与线索库」自动提炼</p>
        ) : (
          <div className="space-y-2">
            {loreEntries.map(entry => (
              <IndexCard key={entry.id} pinned={false} className="space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <select
                    value={entry.category}
                    onChange={e => updateLore(entry.id, { category: e.target.value as LoreCategory })}
                    className="bg-paper border border-line px-2 py-1 text-xs text-ink focus:border-inkblue focus:outline-none cursor-pointer"
                  >
                    {LORE_CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </select>
                  <BufferedInput
                    value={entry.name}
                    onCommit={v => updateLore(entry.id, { name: v })}
                    placeholder="线索/道具/地点名"
                    className="!w-40 text-xs font-medium"
                  />
                  {nodes.length > 0 && (
                    <select
                      value={entry.revealNodeId ?? ''}
                      onChange={e => updateLore(entry.id, { revealNodeId: e.target.value || undefined })}
                      className="bg-paper border border-line px-2 py-1 text-xs text-pencil focus:border-inkblue focus:outline-none cursor-pointer max-w-[14rem]"
                      title="真相首次揭晓的节点（此前场次自动防剧透）"
                    >
                      <option value="">揭晓时机：开局公知 / 不限</option>
                      {nodes.map(n => <option key={n.id} value={n.id}>揭晓于：{n.title}</option>)}
                    </select>
                  )}
                  <ConfirmButton
                    size="sm"
                    variant="ghost"
                    confirmLabel={`确认删除「${entry.name || '条目'}」`}
                    className="ml-auto"
                    onConfirm={() => deleteLore(entry.id)}
                  >
                    ✕
                  </ConfirmButton>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
                  <BufferedInput
                    value={entry.summary}
                    onCommit={v => updateLore(entry.id, { summary: v })}
                    placeholder="表面已知描述（所有场次可见）"
                    className="text-xs"
                  />
                  <BufferedInput
                    value={entry.secretTruth ?? ''}
                    onCommit={v => updateLore(entry.id, { secretTruth: v || undefined })}
                    placeholder="隐藏真相（未到揭晓节点前严禁泄露）"
                    className="text-xs"
                  />
                </div>
              </IndexCard>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
