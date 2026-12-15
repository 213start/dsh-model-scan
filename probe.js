/**
 * Wire-level capability probes for one model route.
 *
 * Every request mirrors what pi-ai sends for the same route in DSH
 * (`@earendil-works/pi-ai` openai-completions / openai-responses /
 * anthropic-messages / google-generative-ai), so a level the gateway
 * rejects here is a level DSH would reject at run time. Each request is a
 * tiny chat turn: one short prompt, a small output cap, no tools.
 */

/** Thinking levels DSH can offer, in escalation order (pi-ai's vocabulary). */
export const LEVELS = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max']

/** An obviously invalid effort value: a gateway that accepts it does not validate efforts. */
const CONTROL_VALUE = 'zz-invalid-effort-probe'

/** Per-request timeout and output cap; reasoning models may spend the cap on reasoning, which is fine. */
const TIMEOUT_MS = 60_000
const MAX_TOKENS = 64
const VISION_MAX_TOKENS = 256

const TEXT_PROMPT = 'Reply with the single word: ok'
const VISION_PROMPT = 'What is the dominant color of this image? Answer with one word.'

/* ------------------------------------------------------------------ */
/* Tiny PNG (solid red square) generated in-process; no asset needed.  */
/* ------------------------------------------------------------------ */

import { deflateSync } from 'node:zlib'

const CRC_TABLE = new Int32Array(256).map((_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c
})

function crc32(buffer) {
  let c = -1
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ -1) >>> 0
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const typed = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(typed))
  return Buffer.concat([length, typed, crc])
}

/** A `size`×`size` opaque RGB PNG filled with one color. */
export function solidPng(size, [r, g, b]) {
  const stride = size * 3 + 1
  const raw = Buffer.alloc(stride * size)
  for (let y = 0; y < size; y++) {
    const row = y * stride
    raw[row] = 0
    for (let x = 0; x < size; x++) {
      const i = row + 1 + x * 3
      raw[i] = r
      raw[i + 1] = g
      raw[i + 2] = b
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

const VISION_PNG = solidPng(96, [220, 30, 30])
const VISION_BASE64 = VISION_PNG.toString('base64')
const VISION_DATA_URL = `data:image/png;base64,${VISION_BASE64}`
/** Answer fragments that prove the model actually saw the image. */
const VISION_ANSWER = /red|红|crimson|scarlet/i

/* ------------------------------------------------------------------ */
/* Request construction                                                */
/* ------------------------------------------------------------------ */

/**
 * Resolve the pi-ai compatibility switches a probe relies on.
 * @param baseURL - route endpoint.
 * @param compat - configured `compat` (model entry first, then route).
 * @returns thinking format, effort support and output-cap field pi-ai would use.
 */
export function resolveCompat(baseURL, compat) {
  const host = String(baseURL ?? '').toLowerCase()
  let detected = 'openai'
  if (host.includes('deepseek.com')) detected = 'deepseek'
  else if (host.includes('bigmodel') || host.includes('z.ai')) detected = 'zai'
  else if (host.includes('openrouter.ai')) detected = 'openrouter'
  else if (host.includes('together.xyz')) detected = 'together'
  const thinkingFormat = compat?.thinkingFormat ?? detected
  const unsupported = ['api.x.ai', 'moonshot', 'together.xyz', 'cloudflare', 'nvidia', 'ant-ling']
    .some((mark) => host.includes(mark))
  return {
    thinkingFormat,
    supportsReasoningEffort: compat?.supportsReasoningEffort ?? !unsupported,
    maxTokensField: compat?.maxTokensField ?? 'max_completion_tokens',
  }
}

/** Protocol families the probe can drive. */
export const SUPPORTED_APIS = ['openai-completions', 'openai-responses', 'anthropic-messages', 'google-generative-ai']

/** Whether an API family can distinguish thinking levels on the wire. */
export function probesLevels(api) {
  return api !== 'anthropic-messages'
}

function joinUrl(base, path) {
  return `${String(base).replace(/\/+$/, '')}${path}`
}

function authHeaders(target) {
  const headers = { 'content-type': 'application/json', ...(target.headers ?? {}) }
  const key = target.apiKey
  if (target.api === 'anthropic-messages') {
    headers['x-api-key'] = key
    headers['anthropic-version'] ??= '2023-06-01'
  } else if (target.api === 'google-generative-ai') {
    headers['x-goog-api-key'] = key
  } else {
    headers.authorization ??= `Bearer ${key}`
  }
  return headers
}

/**
 * Build the request pi-ai would send for one probe.
 * @param target - resolved route: api, baseURL, model, credential, compat.
 * @param probe - `{ kind: 'text' | 'vision' }` plus at most one of
 *   `level` (a level and its wire spelling), `off` (the `off` wire, or null),
 *   or `control` (send an invalid effort to learn whether the gateway validates).
 * @returns url, headers and JSON body.
 */
export function buildRequest(target, probe) {
  const { api, model } = target
  const compat = target.compat
  const maxTokens = probe.kind === 'vision' ? VISION_MAX_TOKENS : MAX_TOKENS
  const format = compat.thinkingFormat
  const effort = (wire) => compat.supportsReasoningEffort ? { reasoning_effort: wire } : {}
  const enabled = (wire) => {
    switch (format) {
      case 'zai': return { thinking: { type: 'enabled', clear_thinking: false }, ...effort(wire) }
      case 'qwen': return { enable_thinking: true, ...effort(wire) }
      case 'qwen-chat-template': return { chat_template_kwargs: { enable_thinking: true, preserve_thinking: true } }
      case 'deepseek': return { thinking: { type: 'enabled' }, ...effort(wire) }
      case 'openrouter': return { reasoning: { effort: wire } }
      case 'together': return { reasoning: { enabled: true }, ...effort(wire) }
      case 'string-thinking': return { thinking: wire }
      default: return effort(wire)
    }
  }
  const disabled = (wire) => {
    switch (format) {
      case 'zai': return { thinking: { type: 'disabled' }, ...(typeof wire === 'string' ? effort(wire) : {}) }
      case 'qwen': return { enable_thinking: false }
      case 'qwen-chat-template': return { chat_template_kwargs: { enable_thinking: false, preserve_thinking: true } }
      case 'deepseek': return { thinking: { type: 'disabled' } }
      case 'openrouter': return { reasoning: { effort: wire ?? 'none' } }
      case 'together': return { reasoning: { enabled: false } }
      case 'string-thinking': return { thinking: wire ?? 'none' }
      default: return typeof wire === 'string' ? effort(wire) : {}
    }
  }
  const reasoning = probe.control !== undefined ? { ...effort(probe.control), ...(format === 'openrouter' ? { reasoning: { effort: probe.control } } : {}) }
    : probe.level ? enabled(probe.level.wire)
      : probe.off !== undefined ? disabled(probe.off) : {}

  if (api === 'openai-completions') {
    const content = probe.kind === 'vision'
      ? [{ type: 'text', text: VISION_PROMPT }, { type: 'image_url', image_url: { url: VISION_DATA_URL } }]
      : TEXT_PROMPT
    return {
      url: joinUrl(target.baseURL, '/chat/completions'),
      headers: authHeaders(target),
      body: { model, messages: [{ role: 'user', content }], stream: true, [compat.maxTokensField]: maxTokens, ...reasoning },
    }
  }
  if (api === 'openai-responses') {
    const content = probe.kind === 'vision'
      ? [{ type: 'input_text', text: VISION_PROMPT }, { type: 'input_image', image_url: VISION_DATA_URL }]
      : [{ type: 'input_text', text: TEXT_PROMPT }]
    const body = { model, input: [{ role: 'user', content }], stream: true, store: false, max_output_tokens: maxTokens }
    if (probe.control !== undefined) body.reasoning = { effort: probe.control }
    else if (probe.level) body.reasoning = { effort: probe.level.wire, summary: 'auto' }
    else if (probe.off !== undefined && probe.off !== null) body.reasoning = { effort: probe.off }
    return { url: joinUrl(target.baseURL, '/responses'), headers: authHeaders(target), body }
  }
  if (api === 'anthropic-messages') {
    const base = /\/v1\/?$/.test(String(target.baseURL)) ? String(target.baseURL).replace(/\/+$/, '') : joinUrl(target.baseURL, '/v1')
    const content = probe.kind === 'vision'
      ? [{ type: 'text', text: VISION_PROMPT }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: VISION_BASE64 } }]
      : [{ type: 'text', text: TEXT_PROMPT }]
    const thinking = probe.off !== undefined ? { type: 'disabled' }
      : probe.level ? { type: 'enabled', budget_tokens: 1024 } : undefined
    // Budget-based thinking needs headroom above the budget.
    const max = thinking?.type === 'enabled' ? 2048 : maxTokens
    return {
      url: joinUrl(base, '/messages'),
      headers: authHeaders(target),
      body: { model, max_tokens: max, messages: [{ role: 'user', content }], stream: true, ...(thinking ? { thinking } : {}) },
    }
  }
  if (api === 'google-generative-ai') {
    const parts = probe.kind === 'vision'
      ? [{ text: VISION_PROMPT }, { inlineData: { mimeType: 'image/png', data: VISION_BASE64 } }]
      : [{ text: TEXT_PROMPT }]
    const thinkingConfig = probe.control !== undefined ? { thinkingLevel: probe.control }
      : probe.level ? { thinkingLevel: probe.level.wire }
        : probe.off !== undefined ? { thinkingBudget: 0 } : undefined
    return {
      url: `${joinUrl(target.baseURL, `/models/${encodeURIComponent(model)}:streamGenerateContent`)}?alt=sse`,
      headers: authHeaders(target),
      body: { contents: [{ role: 'user', parts }], generationConfig: { maxOutputTokens: MAX_TOKENS, ...(thinkingConfig ? { thinkingConfig } : {}) } },
    }
  }
  throw new Error(`unsupported api: ${api}`)
}

/* ------------------------------------------------------------------ */
/* Response reading                                                    */
/* ------------------------------------------------------------------ */

/** Split one streaming or JSON response into provider event objects. */
export function parseEvents(contentType, text) {
  if (!/event-stream/i.test(String(contentType ?? ''))) {
    try { return [JSON.parse(text)] } catch { return [] }
  }
  const events = []
  for (const block of text.split(/\r?\n\r?\n/)) {
    const data = block.split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .join('\n')
    if (!data || data === '[DONE]') continue
    try { events.push(JSON.parse(data)) } catch { /* a non-JSON keep-alive frame */ }
  }
  return events
}

function textOf(content) {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) return content.map((part) => typeof part?.text === 'string' ? part.text : typeof part === 'string' ? part : '').join('')
  return ''
}

function reasoningOf(delta) {
  for (const field of ['reasoning_content', 'reasoning', 'reasoning_text']) {
    const value = delta?.[field]
    if (typeof value === 'string' && value.trim()) return true
  }
  return false
}

/** Extract visible text, whether thinking happened, and an in-stream error from provider events. */
export function summarizeEvents(api, events) {
  let text = ''
  let thinking = false
  let error = ''
  const reasoningTokens = (usage) => Number(usage?.completion_tokens_details?.reasoning_tokens ?? usage?.output_tokens_details?.reasoning_tokens ?? 0) > 0
  for (const event of events) {
    if (!event || typeof event !== 'object') continue
    if (event.error) { error ||= typeof event.error === 'string' ? event.error : event.error.message ?? JSON.stringify(event.error); continue }
    if (api === 'openai-completions') {
      const delta = event.choices?.[0]?.delta
      text += textOf(delta?.content)
      thinking ||= reasoningOf(delta) || reasoningTokens(event.usage)
    } else if (api === 'openai-responses') {
      if (event.type === 'response.output_text.delta') text += event.delta ?? ''
      if (event.type === 'response.reasoning_summary_text.delta' || event.type === 'response.reasoning_text.delta') thinking = true
      if (event.type === 'response.completed' || event.type === 'response.incomplete') {
        const response = event.response ?? {}
        thinking ||= reasoningTokens(response.usage) || (response.output ?? []).some((item) => item?.type === 'reasoning')
      }
      if (event.type === 'response.failed' || event.type === 'error') {
        error ||= event.response?.error?.message ?? event.message ?? event.code ?? 'request failed'
      }
    } else if (api === 'anthropic-messages') {
      if (event.type === 'content_block_start' && event.content_block?.type === 'thinking') thinking = true
      if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') text += event.delta.text ?? ''
      if (event.type === 'error') error ||= event.error?.message ?? 'request failed'
    } else if (api === 'google-generative-ai') {
      const parts = event.candidates?.[0]?.content?.parts ?? []
      for (const part of parts) {
        if (part?.thought) thinking = true
        if (typeof part?.text === 'string') text += part.text
      }
      const reason = event.promptFeedback?.blockReason
      if (reason) error ||= `blocked: ${reason}`
      if (event.error) error ||= event.error.message ?? JSON.stringify(event.error)
    }
  }
  return { text: text.trim(), thinking, error }
}

function errorTextOf(body) {
  const text = String(body ?? '').trim()
  if (!text) return ''
  try {
    const parsed = JSON.parse(text)
    const message = parsed?.error?.message ?? parsed?.error?.msg ?? parsed?.message ?? parsed?.error ?? parsed?.detail
    if (typeof message === 'string' && message) return message
  } catch { /* not JSON */ }
  return text
}

/** Translate an HTTP status or transport failure into a stable reason code. */
export function classifyFailure(status, transportError) {
  if (transportError) return transportError.name === 'AbortError' ? 'timeout' : 'network'
  if (status === 401 || status === 403) return 'auth'
  if (status === 404) return 'not-found'
  if (status === 429) return 'rate-limited'
  if (status === 408 || status === 504) return 'timeout'
  if (status >= 400 && status < 500) return 'rejected'
  if (status >= 500) return 'server'
  return 'unknown'
}

async function readText(response) {
  try { return await response.text() } catch { return '' }
}

/**
 * Send one probe request and read its outcome.
 * @param target - resolved route.
 * @param probe - probe shape accepted by {@link buildRequest}.
 * @param signal - cancellation.
 * @returns ok flag, HTTP status, reason code, provider message, text, thinking flag.
 */
export async function call(target, probe, signal) {
  const cancelled = () => ({ ok: false, status: 0, code: 'cancelled', message: 'cancelled', text: '', thinking: false })
  // A signal that fired before this request exists must not send it.
  if (signal?.aborted) return cancelled()
  const { url, headers, body } = buildRequest(target, probe)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('probe timeout')), TIMEOUT_MS)
  const abort = () => controller.abort(signal?.reason)
  signal?.addEventListener('abort', abort, { once: true })
  try {
    let response
    try {
      response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal: controller.signal })
    } catch (error) {
      // A user cancellation is not a timeout or a transport failure.
      if (signal?.aborted) return cancelled()
      return { ok: false, status: 0, code: classifyFailure(0, error), message: error?.cause?.message ?? error?.message ?? String(error), text: '', thinking: false }
    }
    const textBody = await readText(response)
    if (!response.ok) {
      return { ok: false, status: response.status, code: classifyFailure(response.status), message: errorTextOf(textBody).slice(0, 400), text: '', thinking: false }
    }
    const summary = summarizeEvents(target.api, parseEvents(response.headers.get('content-type'), textBody))
    // Some gateways stream HTTP 200 and then report the failure inside the stream.
    if (summary.error) return { ok: false, status: response.status, code: 'rejected', message: summary.error.slice(0, 400), text: '', thinking: false }
    return { ok: true, status: response.status, code: null, message: '', text: summary.text, thinking: summary.thinking }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}

/* ------------------------------------------------------------------ */
/* One model's probe sequence                                          */
/* ------------------------------------------------------------------ */

/**
 * Probe one model: a baseline turn, an image turn, every thinking level, an
 * invalid-effort control, and the `off` spellings.
 * @param target - resolved route (`compat` from {@link resolveCompat}).
 * @param current - the model's configured `reasoningEfforts`, whose wire spellings are reused.
 * @param signal - cancellation.
 * @returns capability facts; `index.js` turns them into a proposed config.
 */
export async function probeModel(target, current, signal) {
  const result = {
    baseline: null, vision: 'unknown', visionDetail: '', visionVerified: false,
    levelsProbed: probesLevels(target.api), levels: [], validates: null, off: { state: 'unknown', wire: undefined, detail: '' },
    cancelled: false,
  }
  const baseline = await call(target, { kind: 'text' }, signal)
  result.baseline = { ok: baseline.ok, status: baseline.status, code: baseline.code, message: baseline.message, thinking: baseline.thinking }
  if (signal?.aborted) { result.cancelled = true; return result }
  if (!baseline.ok) return result

  const vision = await call(target, { kind: 'vision' }, signal)
  if (vision.ok) {
    if (VISION_ANSWER.test(vision.text)) {
      result.vision = 'supported'
      result.visionVerified = true
    } else if (vision.text) {
      // The gateway took the image but the model did not see it: a wrong colour
      // answer is evidence of image input being silently dropped.
      result.vision = 'unsupported'
      result.visionCode = 'unread'
      result.visionDetail = vision.text.slice(0, 60)
    } else {
      // Accepted, but the output cap went to reasoning, so the answer is missing.
      result.vision = 'supported'
      result.visionCode = 'no-answer'
    }
  } else if (vision.code === 'rejected') {
    result.vision = 'unsupported'
    result.visionDetail = vision.message
  } else {
    result.vision = 'unknown'
    result.visionDetail = vision.message || vision.code
  }

  if (signal?.aborted) { result.cancelled = true; return result }
  if (!result.levelsProbed) return result

  const configured = current && typeof current === 'object' ? current : {}
  for (const level of LEVELS) {
    if (signal?.aborted) { result.cancelled = true; return result }
    const wire = typeof configured[level] === 'string' ? configured[level] : level
    const attempt = await call(target, { kind: 'text', level: { level, wire } }, signal)
    result.levels.push({
      level, wire,
      state: attempt.ok ? 'supported' : attempt.code === 'rejected' ? 'unsupported' : 'unknown',
      detail: attempt.ok ? '' : attempt.message || attempt.code,
    })
  }

  if (signal?.aborted) { result.cancelled = true; return result }
  const control = await call(target, { kind: 'text', control: CONTROL_VALUE }, signal)
  result.validates = !control.ok && control.code === 'rejected'
  if (control.code !== 'rejected' && !control.ok) result.validates = null

  // `off`: a configured spelling first, then the common ones. A spelling is only
  // useful when thinking actually stops; a model that never thinks needs no wire.
  const candidates = [...new Set([configured.off, 'none', 'off', 'disabled'].filter((value) => typeof value === 'string' && value))]
  for (const wire of candidates) {
    if (signal?.aborted) { result.cancelled = true; return result }
    const attempt = await call(target, { kind: 'text', off: wire }, signal)
    if (attempt.ok && !attempt.thinking) {
      result.off = { state: 'supported', wire, detail: '' }
      break
    }
    result.off.detail ||= attempt.ok ? 'thinking still occurred' : attempt.message || attempt.code
    result.off.code ||= attempt.ok ? 'thinking-continued' : 'rejected'
  }
  if (result.off.state !== 'supported' && !baseline.thinking) {
    // pi-ai sends nothing for a valueless `off`; a model that does not think by default is off already.
    result.off = { state: 'supported', wire: null, detail: '' }
  }
  return result
}
