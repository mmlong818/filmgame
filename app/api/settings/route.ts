import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import {
  loadServerAIConfig,
  saveServerAIConfig,
  getEnvApiKeyForProvider,
} from '@/lib/ai/server-config'
import { withAuth } from '@/lib/server/auth'
import { assertPublicHttpUrl } from '@/lib/server/url-guard'

const AIConfigSchema = z.object({
  provider: z.enum(['gemini_cli', 'claude_cli', 'gemini', 'anthropic', 'openai', 'custom']),
  apiKey: z.string().max(256).optional(),
  model: z.string().max(128).optional(),
  baseUrl: z.string().url().max(512).optional(),
  modelFast: z.string().max(128).optional(),
  modelThinking: z.string().max(128).optional(),
})

export const GET = withAuth(async () => {
  const config = await loadServerAIConfig()
  const envManaged = Boolean(getEnvApiKeyForProvider(config.provider))
  const masked = { ...config }
  if (masked.apiKey) {
    // 环境托管密钥在前端不回显任何掩码字符，避免被用户误保存进 DB
    masked.apiKey = envManaged
      ? undefined
      : masked.apiKey.length > 8
        ? masked.apiKey.slice(0, 4) + '•'.repeat(masked.apiKey.length - 8) + masked.apiKey.slice(-4)
        : '••••'
  }
  return NextResponse.json({
    ok: true,
    config: masked,
    envManaged,
    deployMode: process.env.DEPLOY_MODE ?? 'local',
  })
})

export const POST = withAuth(async (req: NextRequest) => {
  try {
    const body = await req.json()
    const parsed = AIConfigSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: 'invalid config' }, { status: 400 })
    }
    if (parsed.data.provider === 'custom' && parsed.data.baseUrl) {
      const guard = await assertPublicHttpUrl(parsed.data.baseUrl)
      if (!guard.ok) {
        return NextResponse.json({ ok: false, error: `API 地址不可用：${guard.error}` }, { status: 400 })
      }
    }
    await saveServerAIConfig(parsed.data)
    return NextResponse.json({ ok: true })
  } catch {
    return NextResponse.json({ ok: false, error: 'internal error' }, { status: 500 })
  }
})
