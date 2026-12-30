import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { withAuth } from '@/lib/server/auth'
import { discoverModels } from '@/lib/ai/model-discovery'
import { getEnvApiKeyForProvider } from '@/lib/ai/server-config'

const BodySchema = z.object({
  provider: z.enum(['gemini_cli', 'claude_cli', 'gemini', 'anthropic', 'openai', 'custom']),
  apiKey: z.string().max(256).optional(),
  baseUrl: z.string().url().max(512).optional(),
})

export const POST = withAuth(async (req: NextRequest) => {
  try {
    const body = await req.json()
    const parsed = BodySchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ ok: false, error: 'invalid request' }, { status: 400 })
    }
    const apiKey = parsed.data.apiKey || getEnvApiKeyForProvider(parsed.data.provider)
    const result = await discoverModels({ ...parsed.data, apiKey })
    if (!result.ok) {
      return NextResponse.json({ ok: false, error: result.error }, { status: result.status })
    }
    return NextResponse.json({ ok: true, models: result.models })
  } catch {
    return NextResponse.json({ ok: false, error: 'internal error' }, { status: 500 })
  }
})
