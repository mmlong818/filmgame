import { ChatAnthropic } from '@langchain/anthropic'
import { ChatOpenAI } from '@langchain/openai'
import { ChatGoogleGenerativeAI } from '@langchain/google-genai'
import type { BaseChatModel } from '@langchain/core/language_models/chat_models'
import { ClaudeCLIModel, GeminiCLIModel } from './lc-cli-model.ts'
import type { AIConfig } from './config.ts'
import { DEFAULT_MODELS, FAST_MODE_MODELS, DEFAULT_TIMEOUT_MS, resolveMaxTokens } from './config.ts'
import type { AiMode } from '../types/project.ts'

export interface ProviderOptions {
  timeoutMs?: number
  /** AI 双模式：fast（快速搭骨架）/ thinking（深度精修，缺省）。仅影响模型选择/思考开关，不影响 schema。 */
  mode?: AiMode
  /** `${phase}:${action}`：按动作分配输出预算（整章生成需 16K，单字段补全 4K 足够）。
      缺省走保守默认——统一写死上限会让大章节生成被截断，见 config.ts「输出长度预算」。 */
  actionKey?: string
}

const BIGMODEL_HOST_PATTERN = /bigmodel\.cn/i

function isBigmodelEndpoint(baseUrl?: string): boolean {
  return !!baseUrl && BIGMODEL_HOST_PATTERN.test(baseUrl)
}

// glm-5 系（不含 turbo 变体）是推理模型；bigmodel 的 OpenAI 兼容端点支持 thinking:{type:'disabled'} 关闭思考。
function isReasoningGlmModel(model?: string): boolean {
  return !!model && /^glm-5(?!-turbo)/i.test(model)
}

// OpenAI GPT-6 / o 系列推理模型拒绝非默认 temperature 参数
function shouldOmitOpenAiTemperature(model: string): boolean {
  return /^(gpt-6|o[134])/i.test(model)
}

/** 按 mode 解析实际使用的模型 ID：优先 config.modelFast/modelThinking 显式覆盖，否则按 provider 给默认，都没有则沿用 config.model。 */
function resolveModel(config: AIConfig, mode?: AiMode): string | undefined {
  if (mode === 'fast' && config.modelFast) return config.modelFast
  if (mode === 'thinking' && config.modelThinking) return config.modelThinking
  if (mode === 'fast') {
    if (config.provider === 'custom' && isBigmodelEndpoint(config.baseUrl)) return FAST_MODE_MODELS.bigmodel
    if (config.provider === 'gemini') return FAST_MODE_MODELS.gemini
    if (config.provider === 'anthropic') return FAST_MODE_MODELS.anthropic
    if (config.provider === 'openai') return FAST_MODE_MODELS.openai
  }
  return config.model
}

export function createModel(config: AIConfig, opts: ProviderOptions = {}): BaseChatModel {
  const timeout = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const model = resolveModel(config, opts.mode)
  // 输出预算 = min(模型能力上限, 本动作实际需要)；思考型模型额外放大（思考与正文共用同一预算）
  const maxTokens = resolveMaxTokens(model, opts.actionKey)

  switch (config.provider) {
    case 'gemini_cli':
      if (process.env.DEPLOY_MODE === 'deploy') {
        throw new Error('no_cli: gemini_cli disabled in deploy mode')
      }
      return new GeminiCLIModel({ timeoutMs: timeout, model })

    case 'claude_cli':
      if (process.env.DEPLOY_MODE === 'deploy') {
        throw new Error('no_cli: claude_cli disabled in deploy mode')
      }
      return new ClaudeCLIModel({ timeoutMs: timeout })

    case 'anthropic':
      return new ChatAnthropic({
        model: model || DEFAULT_MODELS.anthropic,
        apiKey: config.apiKey || process.env.ANTHROPIC_API_KEY,
        maxTokens,
        clientOptions: { timeout },
      })

    case 'openai': {
      const effectiveOpenAi = model || DEFAULT_MODELS.openai
      return new ChatOpenAI({
        model: effectiveOpenAi,
        apiKey: config.apiKey || process.env.OPENAI_API_KEY,
        maxTokens,
        ...(shouldOmitOpenAiTemperature(effectiveOpenAi) ? {} : { temperature: 0.7 }),
        timeout: timeout,
      })
    }

    case 'gemini':
      // ChatGoogleGenerativeAI 构造函数不接受 timeout 字段（@langchain/google-genai 未透传该参数），
      // 调用方（lc-chains.ts/lg-structure.ts）通过 invoke(..., { timeout }) 借助
      // LangChain 通用的 RunnableConfig.timeout 机制施加超时
      return new ChatGoogleGenerativeAI({
        model: model || DEFAULT_MODELS.gemini,
        apiKey: config.apiKey || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY,
        maxOutputTokens: maxTokens,
        temperature: 0.7,
      })

    case 'custom': {
      const effectiveModel = model ?? DEFAULT_MODELS.custom
      // fast 模式下若解析出的模型仍是 glm-5 推理系（例如用户把 modelFast 显式设成 glm-5.2），
      // 透传 thinking:disabled 关闭思考以提速；glm-5-turbo 等非推理模型不需要也不发送该参数。
      const disableThinking = opts.mode === 'fast'
        && isBigmodelEndpoint(config.baseUrl)
        && isReasoningGlmModel(effectiveModel)

      return new ChatOpenAI({
        model: effectiveModel,
        apiKey: config.apiKey ?? 'none',
        configuration: { baseURL: config.baseUrl ?? 'http://localhost:11434/v1' },
        // custom 端点此前完全不设 max_tokens，取网关默认值（常远低于模型能力上限），
        // 同样会把整章 JSON 截断——必须显式给出
        maxTokens: resolveMaxTokens(effectiveModel, opts.actionKey),
        temperature: 0.7,
        timeout: timeout,
        ...(disableThinking ? { modelKwargs: { thinking: { type: 'disabled' } } } : {}),
      })
    }

    default:
      throw new Error(`Unknown provider: ${(config as AIConfig).provider}`)
  }
}
