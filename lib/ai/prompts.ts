import type { Phase } from '../types/phase.ts'
import type { PromptContext } from './prompts/shared.ts'
import { worldPrompts } from './prompts/world.ts'
import { scalePrompts } from './prompts/scale.ts'
import { structurePrompts } from './prompts/structure.ts'
import { branchesPrompts } from './prompts/branches.ts'
import { workshopPrompts } from './prompts/workshop.ts'
import { validatePrompts } from './prompts/validate.ts'

export function buildPrompt(phase: Phase | string, action: string, context: PromptContext): string {
  const key = `${phase}:${action}`
  const ctx = context as PromptContext

  const templates: Record<string, (c: PromptContext) => string> = {
    ...worldPrompts,
    ...scalePrompts,
    ...structurePrompts,
    ...branchesPrompts,
    ...workshopPrompts,
    ...validatePrompts,
  }

  const fn = templates[key]
  if (fn) return fn(ctx)
  return `请根据以下数据给出建议：\n${JSON.stringify(ctx, null, 2)}`
}
