import { existsSync } from 'fs'
import { readFile } from 'fs/promises'
import { join } from 'path'
import os from 'os'
import { DEFAULT_MODELS, FAST_MODE_MODELS, type AIConfig, type AIProvider } from './config.ts'
// .ts 扩展名：lib/db/* 的既有约定（见 lib/db/projects.ts 注释），保证 Node strip-only
// 模式（临时校验脚本等直接 import 本文件）也能解析，不止 Next bundler。
import { getSettings, saveSettings } from '../db/settings.ts'

// 旧文件后端（迁移前唯一真源）。DB 落地后不再由本文件写入；仅在 DB 无 settings 行时读一次做惰性迁移。
const LEGACY_SETTINGS_FILE = join(process.cwd(), 'data', 'settings.json')

async function migrateLegacyFileToDb(): Promise<AIConfig | null> {
  let legacy: AIConfig
  try {
    const raw = await readFile(LEGACY_SETTINGS_FILE, 'utf8')
    legacy = JSON.parse(raw) as AIConfig
  } catch {
    return null
  }
  if (!legacy || !legacy.provider) return null

  await saveSettings(legacy)
  return legacy
}

function hasLocalBinary(bin: string): boolean {
  const pathDirs = (process.env.PATH ?? '').split(process.platform === 'win32' ? ';' : ':').filter(Boolean)
  const home = os.homedir()
  const extraDirs = [join(home, '.local', 'bin'), '/usr/local/bin']
  const exts = process.platform === 'win32' ? ['.cmd', '.exe', ''] : ['']
  for (const dir of [...pathDirs, ...extraDirs]) {
    for (const ext of exts) {
      if (existsSync(join(dir, `${bin}${ext}`))) return true
    }
  }
  return false
}

export function getEnvApiKeyForProvider(provider: AIProvider): string | undefined {
  if (provider === 'gemini') {
    const k = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim()
    return k || undefined
  }
  if (provider === 'anthropic') {
    const k = (process.env.ANTHROPIC_API_KEY || '').trim()
    return k || undefined
  }
  if (provider === 'openai' && process.env.FILMGAME_ALLOW_ENV_OPENAI === 'true') {
    const k = (process.env.OPENAI_API_KEY || '').trim()
    return k || undefined
  }
  return undefined
}

/** 服务端零手动填 Key 自动探测：优先 Google 环境变量 / Gemini CLI 订阅，其次 Claude CLI */
export function resolveZeroKeyDefaultConfig(): { config: AIConfig; envManaged: boolean } {
  const geminiKey = getEnvApiKeyForProvider('gemini')
  if (geminiKey) {
    return {
      config: {
        provider: 'gemini',
        apiKey: geminiKey,
        model: DEFAULT_MODELS.gemini,
        modelFast: FAST_MODE_MODELS.gemini,
      },
      envManaged: true,
    }
  }

  const openaiKey = getEnvApiKeyForProvider('openai')
  if (openaiKey) {
    return {
      config: {
        provider: 'openai',
        apiKey: openaiKey,
        model: DEFAULT_MODELS.openai,
        modelFast: FAST_MODE_MODELS.openai,
      },
      envManaged: true,
    }
  }

  if (hasLocalBinary('gemini')) {
    return { config: { provider: 'gemini_cli' }, envManaged: false }
  }
  if (hasLocalBinary('claude')) {
    return { config: { provider: 'claude_cli' }, envManaged: false }
  }

  return { config: { provider: 'gemini_cli' }, envManaged: false }
}

export async function loadServerAIConfig(): Promise<AIConfig> {
  const existing = await getSettings()
  if (existing) {
    if (!existing.apiKey) {
      const envKey = getEnvApiKeyForProvider(existing.provider)
      if (envKey) return { ...existing, apiKey: envKey }
    }
    return existing
  }

  const migrated = await migrateLegacyFileToDb()
  if (migrated) return migrated

  return resolveZeroKeyDefaultConfig().config
}

export async function saveServerAIConfig(config: AIConfig): Promise<void> {
  await saveSettings(config)
}
