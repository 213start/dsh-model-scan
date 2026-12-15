/**
 * Host half of the model capability probe, exposed the standard way: a Cordis
 * Service whose public methods are Remote endpoints (`@Remote`), so the browser
 * half calls them through `ctx.remote.modelCapabilityProbe.*` over the DSH API
 * gateway instead of a private HTTP route.
 *
 * The service reads the `providers` dictionary of `@deepseek-ai/dsh-llm-pi-ai`,
 * probes the models of the providers the user selected (image input, thinking
 * levels), and writes the detected `input` / `reasoningEfforts` back through the
 * config editor so the reasoning selector only offers levels the gateway accepts.
 */
import { copyFile } from 'node:fs/promises'
import { existsSync, readFileSync, readdirSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { basename, dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { probeModel, resolveCompat, SUPPORTED_APIS } from './probe.js'

/**
 * Load the Typert protocol from the running DSH installation.
 *
 * A bundle linked from a local directory has no `node_modules` of its own, so
 * the DSH packages it imports are resolved from the installation the Host runs
 * from (`DSH_INSTALL_DIR`, or the Desktop app beside the executable). An
 * installed bundle that carries the dependency falls through to the plain import.
 */
async function loadTypertProtocol() {
  const candidates = []
  if (process.env.DSH_INSTALL_DIR) candidates.push(process.env.DSH_INSTALL_DIR)
  if (process.execPath) candidates.push(join(process.execPath, '..', 'resources', 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh'))
  for (const anchor of candidates) {
    try {
      const resolved = createRequire(join(anchor, 'package.json')).resolve('@deepseek-ai/dsh-typert-protocol')
      return await import(pathToFileURL(resolved).href)
    } catch { /* try the next anchor */ }
  }
  return import('@deepseek-ai/dsh-typert-protocol')
}

const { Remote, RemoteError, TypertRemoteService } = await loadTypertProtocol()

const PI_AI_ENTRY = 'include:llm-pi-ai'
const SERVICE = 'modelCapabilityProbe'
const CONCURRENCY = 2

/**
 * Mark a public instance method as a Remote endpoint. This is the `@Remote`
 * decorator applied without a build step: the protocol's decorator is invoked
 * with the method context the ECMAScript decorator syntax would supply, and its
 * initializer then runs against the class prototype.
 * @param serviceClass - the Service class.
 * @param method - public instance method name.
 */
function expose(serviceClass, method) {
  const initializers = []
  Remote(undefined, {
    kind: 'method',
    name: method,
    static: false,
    private: false,
    access: { has: (object) => method in object, get: (object) => object[method] },
    addInitializer: (initializer) => initializers.push(initializer),
  })
  for (const initializer of initializers) initializer.call(Object.create(serviceClass.prototype))
}

/**
 * Deep equality that treats a null-valued key as absent. `off: null` means
 * "offer Off with the protocol's own default", which is what an omission
 * already expresses for a model that does not think by default; comparing the
 * two spellings as different made such a model flip between pending and
 * in-sync whenever its default thinking state was detected differently.
 * @param value - JSON value to normalize.
 * @returns a copy without null-valued object keys, recursively.
 */
function normalizeNulls(value) {
  if (Array.isArray(value)) return value.map(normalizeNulls)
  if (value !== null && typeof value === 'object') {
    const next = {}
    for (const [key, item] of Object.entries(value)) {
      if (item === null || item === undefined) continue
      next[key] = normalizeNulls(item)
    }
    return next
  }
  return value
}

const same = (a, b) => JSON.stringify(normalizeNulls(a)) === JSON.stringify(normalizeNulls(b))

/** Public, detached view of the current or last run. */
function snapshot(runs) {
  const run = runs.current
  if (!run) return null
  return {
    ...run,
    cancel: undefined,
    total: run.models.length,
    done: run.models.filter((m) => m.status !== 'pending' && m.status !== 'probing').length,
  }
}

/* ------------------------------------------------------------------ */
/* Reading the route table                                             */
/* ------------------------------------------------------------------ */

/**
 * The effective `providers` dictionary of the llm-pi-ai entry, with the
 * Loader's own semantics: a written layer that names `providers` replaces the
 * inherited dictionary outright, exactly as DSH serves it.
 */
function readProviders(ctx) {
  const row = ctx.configEditor.configuration().find((candidate) => candidate.entry.id === PI_AI_ENTRY)
  if (!row) throw new RemoteError('model-probe/entry-not-found', 'The llm-pi-ai configuration entry was not found')
  const override = row.override && typeof row.override === 'object' ? row.override : {}
  const inherited = row.inherited && typeof row.inherited === 'object' ? row.inherited : {}
  const providers = override.providers && typeof override.providers === 'object' ? override.providers : inherited.providers
  if (!providers || typeof providers !== 'object') {
    throw new RemoteError('model-probe/config-unavailable', 'llm-pi-ai has no providers dictionary')
  }
  return providers
}

function effectiveInput(model, profile) {
  if (Array.isArray(model?.input) && model.input.length) return [...model.input]
  if (Array.isArray(profile?.defaultInput) && profile.defaultInput.length) return [...profile.defaultInput]
  return ['text']
}

/**
 * List every configured provider route with whether it can be probed.
 * @param providers - the effective `providers` dictionary.
 * @returns one entry per route, in configuration order.
 */
function listProviders(providers) {
  return Object.entries(providers).map(([key, profile]) => {
    const models = Array.isArray(profile?.models)
      ? profile.models
        .filter((model) => model && typeof model.id === 'string')
        .map((model) => ({ id: model.id, name: model.name || model.id }))
      : []
    const base = { key, displayName: profile?.displayName || key, api: profile?.api ?? '', modelCount: models.length, models }
    if (profile?.apiKeyEnv === undefined) return { ...base, probeable: false, reason: 'missing-credential-ref' }
    if (profile?.baseURL === undefined) return { ...base, probeable: false, reason: 'missing-base-url' }
    if (!SUPPORTED_APIS.includes(profile.api)) return { ...base, probeable: false, reason: 'unsupported-api' }
    if (base.modelCount === 0) return { ...base, probeable: false, reason: 'no-models' }
    return { ...base, probeable: true, reason: null }
  })
}

/**
 * Normalize a route selection into `{ provider, models }` entries.
 * A plain route key (the older call shape) means every model of that route;
 * `models: null` keeps that meaning after normalization.
 */
function normalizeSelection(input) {
  const merged = new Map()
  for (const item of Array.isArray(input) ? input : []) {
    if (typeof item === 'string') {
      if (item) merged.set(item, null)
      continue
    }
    if (!item || typeof item !== 'object' || typeof item.provider !== 'string' || !item.provider) continue
    if (!Array.isArray(item.models)) { merged.set(item.provider, null); continue }
    if (merged.get(item.provider) === null) continue
    const models = new Set(merged.get(item.provider) ?? [])
    for (const id of item.models) if (typeof id === 'string' && id) models.add(id)
    if (models.size === 0) continue
    merged.set(item.provider, models)
  }
  const selection = []
  for (const [provider, models] of merged) {
    if (models === null) { selection.push({ provider, models: null }); continue }
    selection.push({ provider, models: [...models] })
  }
  return selection
}

/** Turn a normalized selection into probe targets plus skipped rows. */
function collectTargets(providers, selection) {
  const targets = []
  const skipped = []
  for (const item of selection) {
    const key = item.provider
    const profile = providers[key]
    const base = { provider: key, providerName: profile?.displayName || key, api: profile?.api ?? '' }
    const info = listProviders({ [key]: profile })[0]
    if (!info.probeable) { skipped.push({ ...base, model: '*', code: info.reason }); continue }
    const wanted = Array.isArray(item.models) ? new Set(item.models) : null
    if (wanted && wanted.size === 0) continue
    for (const model of profile.models) {
      if (!model || typeof model.id !== 'string') continue
      if (wanted && !wanted.has(model.id)) continue
      targets.push({ provider: key, providerName: base.providerName, api: profile.api, model: model.id, modelName: model.name || model.id, profile, entry: model })
    }
    if (wanted) {
      const present = new Set(profile.models.filter((model) => model && typeof model.id === 'string').map((model) => model.id))
      for (const id of wanted) {
        if (!present.has(id)) skipped.push({ ...base, model: id, modelName: id, code: 'model-not-found' })
      }
    }
  }
  return { targets, skipped }
}

/**
 * Proposed `input` and `reasoningEfforts` for one model, from its probe facts.
 * The Off ("close thinking") level is deliberately not produced: the user
 * disabled it. A pre-existing `off` entry in the configuration is not treated
 * as a difference and is left untouched, so importing never churns the config.
 */
export function propose(entry, profile, probe) {
  const currentInput = effectiveInput(entry, profile)
  const currentEfforts = entry.reasoningEfforts
  const input = probe.vision === 'supported' ? ['text', 'image']
    : probe.vision === 'unsupported' ? ['text'] : currentInput
  let efforts
  if (!probe.levelsProbed || probe.validates !== true) {
    efforts = currentEfforts
  } else {
    const supported = probe.levels.filter((level) => level.state === 'supported')
    if (supported.length === 0) efforts = false
    else {
      efforts = {}
      for (const level of supported) efforts[level.level] = level.wire
    }
  }
  const next = {}
  if (!same(input, currentInput)) next.input = input
  // Compare reasoning levels without the `off` key: the user chose not to use
  // the Off level, so a pre-existing `off` entry is not treated as a diff and
  // is left in the configuration untouched.
  const dropOff = (efforts) => {
    if (!efforts || typeof efforts !== 'object') return efforts
    const { off: _off, ...rest } = efforts
    return rest
  }
  if (!same(dropOff(efforts), dropOff(currentEfforts))) next.reasoningEfforts = efforts
  return { current: { input: currentInput, reasoningEfforts: currentEfforts ?? null }, proposed: { input, reasoningEfforts: efforts ?? null }, patch: next, changed: Object.keys(next).length > 0 }
}

/**
 * Merge proposed patches into a providers dictionary without mutating it.
 * @param providers - the current dictionary.
 * @param byProvider - rows to write, keyed by provider route.
 * @returns the next dictionary.
 */
export function mergePatches(providers, byProvider) {
  const next = { ...(providers ?? {}) }
  for (const [key, rows] of byProvider) {
    const profile = { ...(next[key] ?? {}) }
    const models = Array.isArray(profile.models) ? profile.models.map((m) => ({ ...m })) : []
    for (const row of rows) {
      const model = models.find((m) => m && m.id === row.model)
      if (!model) continue
      if (row.patch.input) model.input = row.patch.input
      if (row.patch.reasoningEfforts !== undefined) model.reasoningEfforts = row.patch.reasoningEfforts
    }
    profile.models = models
    next[key] = profile
  }
  return next
}

function pickLevels(proposed) {
  if (!proposed || typeof proposed !== 'object') return null
  return Object.keys(proposed).filter((level) => level !== 'off')
}

async function pool(items, limit, worker) {
  let index = 0
  const run = async () => {
    while (index < items.length) {
      const item = items[index++]
      await worker(item)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run))
}

/**
 * The running profile's directory.
 *
 * The Host process is started with the profile directory as an argument and
 * publishes it as the `profileContext` service; the `DSH_PROFILE_DIR`
 * environment variable is only added to model-facing shell calls, so a plugin
 * that read it here would see nothing. Fall back to the environment for a
 * source or CLI launch that sets it.
 * @param ctx - the service context.
 * @returns absolute profile directory, or null when no profile launched this Host.
 */
function profileDir(ctx) {
  try {
    const facts = ctx?.get('profileContext')
    if (typeof facts?.dir === 'string' && facts.dir) return facts.dir
  } catch { /* no profile context */ }
  return process.env.DSH_PROFILE_DIR || null
}

/**
 * The profile configuration file this plugin writes and the panel links to.
 * @param ctx - the service context.
 * @returns absolute path of `cordis.patch.yml`, or null when the profile is unknown.
 */
function configFile(ctx) {
  try {
    const facts = ctx?.get('profileContext')
    if (typeof facts?.patchPath === 'string' && facts.patchPath) return facts.patchPath
  } catch { /* no profile context */ }
  const dir = profileDir(ctx)
  return dir ? join(dir, 'cordis.patch.yml') : null
}

/** Where the last probe run is persisted, so the page shows it after a restart too. */
function runFile(ctx) {
  const dir = profileDir(ctx)
  return dir ? join(dir, '.model-probe-last-run.json') : null
}

/** Load the persisted run; a run that was interrupted mid-probe is marked cancelled. */
function loadLastRun(ctx) {
  const file = runFile(ctx)
  if (!file) return null
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'))
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.models)) return null
    if (parsed.state === 'running') {
      // The Host stopped while the probe was running: nothing can resume it.
      parsed.state = 'cancelled'
      parsed.finishedAt ??= new Date().toISOString()
      for (const row of parsed.models) {
        if (row && (row.status === 'probing' || row.status === 'pending')) {
          row.status = 'cancelled'
          row.code = 'cancelled'
        }
      }
    }
    parsed.cancelling = false
    return parsed
  } catch {
    return null
  }
}

/** Persist one run (the `cancel` handle is a live function and never stored). */
function saveLastRun(ctx, run) {
  const file = runFile(ctx)
  if (!file || !run) return
  try {
    const { cancel: _cancel, ...rest } = run
    writeFileSync(file, JSON.stringify(rest), 'utf8')
  } catch { /* best effort */ }
}

async function backupProfilePatch(ctx) {
  const dir = profileDir(ctx)
  if (!dir) return null
  const source = join(dir, 'cordis.patch.yml')
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-')
  const target = join(dir, `cordis.patch.yml.before-model-probe-${stamp}`)
  try {
    await copyFile(source, target)
    // Windows' copy keeps the source modification time; stamp the backup with
    // its own creation time so the newest backup is unambiguous.
    const now = new Date()
    utimesSync(target, now, now)
    return target
  } catch { return null }
}

/**
 * Every config backup beside the profile patch: files named
 * `cordis.patch.yml.before-*`. The live patch is never part of this list, and
 * the strict name shape keeps cleanup pinned to the profile directory.
 */
const BACKUP_NAME = /^cordis\.patch\.yml\.before-[A-Za-z0-9._-]{1,160}$/

/**
 * When a backup was taken, preferring the stamp in its name over the file time:
 * a copy can carry the source configuration's modification time, and older
 * backups were written that way.
 */
function backupCreated(name, mtime) {
  const full = /-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})$/.exec(name)
  if (full) {
    // This plugin stamps UTC (`toISOString`), so the name is an exact instant.
    const date = new Date(Date.UTC(Number(full[1]), Number(full[2]) - 1, Number(full[3]), Number(full[4]), Number(full[5]), Number(full[6])))
    if (!Number.isNaN(date.getTime())) return date.toISOString()
  }
  const day = /-(\d{4})(\d{2})(\d{2})$/.exec(name)
  if (day) {
    // Other tools stamp a local calendar day only.
    const date = new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]))
    if (!Number.isNaN(date.getTime())) return date.toISOString()
  }
  return mtime
}

/** List the profile's config backups, newest first. */
function backupItems(ctx) {
  const file = configFile(ctx)
  const dir = file ? dirname(file) : null
  if (!dir) return { dir: null, live: null, items: [] }
  const items = []
  try {
    for (const name of readdirSync(dir)) {
      if (!BACKUP_NAME.test(name)) continue
      try {
        const stats = statSync(join(dir, name))
        if (!stats.isFile()) continue
        const mtime = new Date(stats.mtimeMs).toISOString()
        items.push({ name, size: stats.size, mtime, created: backupCreated(name, mtime) })
      } catch { /* vanished or unreadable */ }
    }
  } catch { /* profile directory unreadable */ }
  items.sort((left, right) => right.created.localeCompare(left.created) || right.mtime.localeCompare(left.mtime) || right.name.localeCompare(left.name))
  return { dir, live: file ? basename(file) : null, items }
}

/* ------------------------------------------------------------------ */
/* The Remote service                                                  */
/* ------------------------------------------------------------------ */

/**
 * Remote endpoint namespace `modelCapabilityProbe`: `status`, `start`, `apply`.
 */
export default class ModelCapabilityProbe extends TypertRemoteService {
  static inject = ['credentials', 'configEditor']

  runs = { current: null }

  constructor(ctx) {
    super(ctx, SERVICE)
    // A previous run survives a host restart, so the page shows the same table
    // it showed before instead of randomly appearing empty.
    this.runs.current = loadLastRun(ctx)
    // Disabling, replacing or restarting the plugin stops its probe instead of
    // leaving requests in flight with nobody to report to.
    ctx.effect(() => () => { this.runs.current?.cancel?.() }, 'model-capability-probe: stop a probe on unload')
  }

  /**
   * The configured provider routes and the current or last run.
   * @returns `{ providers, providersError, run, configPath }`; each provider
   *   carries its models so the page can select single models.
   */
  async status() {
    // A broken llm-pi-ai entry must not hide the panel (or the configuration
    // path it always shows): report the failure beside an empty route list.
    let providers = []
    let providersError = null
    try {
      providers = listProviders(readProviders(this.ctx))
    } catch (error) {
      providersError = { code: error?.code ?? 'model-probe/config-unavailable', message: String(error?.message ?? error) }
    }
    return { providers, providersError, run: snapshot(this.runs), configPath: configFile(this.ctx) }
  }

  /**
   * Reveal the profile configuration file in the operating system's file manager.
   * @returns the file path and whether the reveal was launched.
   */
  async reveal() {
    const file = configFile(this.ctx)
    if (!file) throw new RemoteError('model-probe/no-profile', 'The profile directory is not known')
    const select = existsSync(file)
    const folder = dirname(file)
    const command = process.platform === 'win32'
      ? ['explorer.exe', select ? [`/select,${file}`] : [folder]]
      : process.platform === 'darwin'
        ? ['open', select ? ['-R', file] : [folder]]
        : ['xdg-open', [folder]]
    try {
      await new Promise((resolve, reject) => {
        const child = spawn(command[0], command[1], { detached: true, stdio: 'ignore' })
        child.once('error', reject)
        child.once('spawn', () => { child.unref(); resolve() })
      })
    } catch (error) {
      throw new RemoteError('model-probe/reveal-failed', String(error?.message ?? error))
    }
    return { path: file, opened: true }
  }

  /**
   * Forget the last run (in memory and on disk); the page returns to the
   * "not probed" state.
   * @returns `{ cleared: true }`.
   */
  async reset() {
    if (this.runs.current?.state === 'running') {
      throw new RemoteError('model-probe/running', 'A probe is still running', { id: this.runs.current.id })
    }
    const file = runFile(this.ctx)
    if (file) { try { unlinkSync(file) } catch { /* already absent */ } }
    this.runs.current = null
    return { cleared: true }
  }

  /**
   * The profile's configuration backups, newest first, so the page can show
   * exactly what a cleanup would remove.
   * @returns the profile directory, the live patch name, and every backup.
   */
  async backups() {
    const { dir, items } = backupItems(this.ctx)
    return {
      dir,
      configPath: configFile(this.ctx),
      items,
      total: items.length,
      totalBytes: items.reduce((sum, item) => sum + item.size, 0),
    }
  }

  /**
   * Delete named configuration backups of this profile. Only names matching
   * `cordis.patch.yml.before-*` that resolve directly inside the profile
   * directory are removed; the live patch is never touched.
   * @param names - backup file names as listed by {@link backups}.
   * @returns the deleted names and the refused ones with a reason.
   */
  async cleanupBackups(names) {
    const requested = [...new Set(Array.isArray(names) ? names.filter((name) => typeof name === 'string') : [])]
    if (requested.length === 0) {
      throw new RemoteError('model-probe/no-backup-selection', 'Select at least one backup to delete')
    }
    const file = configFile(this.ctx)
    if (!file) throw new RemoteError('model-probe/no-profile', 'The profile directory is not known')
    const dir = dirname(file)
    const live = basename(file)
    const deleted = []
    const failed = []
    for (const name of requested) {
      // Only the backup name shape reaches the file system; anything else is
      // refused instead of being resolved against the profile directory.
      if (name === live || !BACKUP_NAME.test(name)) {
        failed.push({ name, reason: 'not-a-backup' })
        continue
      }
      const target = join(dir, name)
      if (dirname(target) !== dir) {
        failed.push({ name, reason: 'not-a-backup' })
        continue
      }
      try {
        if (!statSync(target).isFile()) throw new Error('not a file')
        unlinkSync(target)
        deleted.push(name)
      } catch (error) {
        failed.push({ name, reason: String(error?.message ?? error) })
      }
    }
    return { deleted, failed }
  }

  /**
   * Probe the selected models of the selected provider routes; the response
   * returns at once and the panel follows progress through `status`.
   * @param selection - `{ provider, models }` entries (a plain route key means
   *   every model of that route); only the named models are contacted.
   * @returns the run as it started.
   */
  async start(selection) {
    if (this.runs.current?.state === 'running') {
      throw new RemoteError('model-probe/running', 'A probe is already running', { id: this.runs.current.id })
    }
    const normalized = normalizeSelection(selection)
    if (normalized.length === 0) throw new RemoteError('model-probe/no-provider', 'Select at least one model to probe')
    const dictionary = readProviders(this.ctx)
    const { targets, skipped } = collectTargets(dictionary, normalized)
    const run = {
      id: Date.now(), state: 'running', cancelling: false, startedAt: new Date().toISOString(), finishedAt: null, notice: null,
      providers: [...new Set(normalized.map((item) => item.provider))],
      selection: normalized,
      models: [],
    }
    for (const item of skipped) run.models.push({ ...item, status: 'skipped', note: null, detail: '' })
    for (const target of targets) {
      run.models.push({
        provider: target.provider, providerName: target.providerName, api: target.api,
        model: target.model, modelName: target.modelName, status: 'pending', code: null, detail: '',
        probe: null, ...propose(target.entry, target.profile, { vision: 'unknown', levelsProbed: false, validates: null }),
      })
    }
    this.runs.current = run
    if (targets.length === 0) run.state = 'done'
    else void this.execute(run, targets)
    return snapshot(this.runs)
  }

  /** Probe every target of one run with bounded concurrency. */
  async execute(run, targets) {
    const controller = new AbortController()
    run.cancel = () => controller.abort()
    const aborted = () => controller.signal.aborted
    // A cancelled target keeps no partial probe facts: importing a half-detected
    // model would write capabilities the probe could not establish.
    const cancelRow = (row) => {
      row.status = 'cancelled'
      row.code = 'cancelled'
      row.detail = ''
      row.probe = null
    }
    // Keys are resolved once per provider per run and never stored on the run.
    const keys = new Map()
    await pool(targets, CONCURRENCY, async (target) => {
      const row = run.models.find((m) => m.provider === target.provider && m.model === target.model)
      if (!row) return
      if (aborted()) { cancelRow(row); return }
      row.status = 'probing'
      try {
        if (!keys.has(target.provider)) keys.set(target.provider, (await this.ctx.credentials.resolve(target.profile.apiKeyEnv))?.value)
        const apiKey = keys.get(target.provider)
        if (!apiKey) {
          row.status = 'skipped'; row.code = 'missing-credential'
          return
        }
        const compat = resolveCompat(target.profile.baseURL, { ...target.profile.compat, ...target.entry.compat })
        const probe = await probeModel({ api: target.api, baseURL: target.profile.baseURL, model: target.model, apiKey, headers: target.profile.headers, compat }, target.entry.reasoningEfforts, controller.signal)
        // A probe cut short by the stop carries no complete facts; one that
        // finished just before the stop does, and stays importable.
        if (probe.cancelled) { cancelRow(row); return }
        const { cancelled: _cancelled, ...facts } = probe
        row.probe = facts
        Object.assign(row, propose(target.entry, target.profile, facts))
        if (!facts.baseline.ok) {
          row.status = 'failed'; row.code = `baseline-${facts.baseline.code}`; row.detail = facts.baseline.message
        } else row.status = 'done'
      } catch (error) {
        if (aborted()) cancelRow(row)
        else {
          row.status = 'failed'; row.code = 'internal'; row.detail = String(error?.message ?? error)
        }
      }
    })
    const cancelled = aborted() || run.cancelling === true
    if (cancelled) {
      for (const row of run.models) if (row.status === 'pending' || row.status === 'probing') cancelRow(row)
    }
    if (run.models.some((m) => m.probe?.validates === false)) run.notice = 'gateway-does-not-validate-effort'
    run.state = cancelled ? 'cancelled' : 'done'
    run.cancelling = false
    run.finishedAt = new Date().toISOString()
    run.cancel = undefined
    saveLastRun(this.ctx, run)
  }

  /**
   * Stop the running probe. Targets that already finished keep their results;
   * the in-flight and queued targets become "cancelled". The run settles as
   * `cancelled` once every worker has stopped, which `status` reports.
   * @returns whether a running probe was asked to stop, and its identity.
   */
  async cancel() {
    const run = this.runs.current
    if (!run || run.state !== 'running' || typeof run.cancel !== 'function') {
      return { cancelled: false, state: run?.state ?? null }
    }
    run.cancelling = true
    run.cancel()
    saveLastRun(this.ctx, run)
    return {
      cancelled: true,
      id: run.id,
      done: run.models.filter((m) => m.status !== 'pending' && m.status !== 'probing').length,
      total: run.models.length,
    }
  }

  /**
   * Write the detected capabilities of the run's changed models into the
   * llm-pi-ai providers dictionary through the normal config-edit path.
   * @param providers - route keys whose changed models are written.
   * @param models - when non-empty, only these model ids.
   * @returns the written models, the backup path and the default-model adjustment, if any.
   */
  async apply(providers, models) {
    const run = this.runs.current
    if (!run) throw new RemoteError('model-probe/no-run', 'Start a probe first')
    if (run.state === 'running') throw new RemoteError('model-probe/running', 'The probe is still running', { id: run.id })
    const routes = Array.isArray(providers) ? providers : []
    const only = Array.isArray(models) ? models : []
    const selected = run.models.filter((m) => m.status === 'done' && m.changed && routes.includes(m.provider) && (only.length === 0 || only.includes(m.model)))
    if (selected.length === 0) throw new RemoteError('model-probe/nothing-to-apply', 'There is nothing to write')
    const entry = this.ctx.configEditor.entries().find((candidate) => candidate.id === PI_AI_ENTRY)
    if (!entry) throw new RemoteError('model-probe/entry-not-found', 'The llm-pi-ai configuration entry was not found')
    const backup = await backupProfilePatch(this.ctx)
    const byProvider = new Map()
    for (const row of selected) {
      if (!byProvider.has(row.provider)) byProvider.set(row.provider, [])
      byProvider.get(row.provider).push(row)
    }
    await this.ctx.configEditor.edit(entry, (current, inherited) => {
      const layer = current && typeof current === 'object' && current.providers && typeof current.providers === 'object' ? current : inherited
      return { ...(current ?? {}), providers: mergePatches(layer?.providers, byProvider) }
    })
    const applied = selected.map((m) => ({ provider: m.provider, model: m.model }))

    // The default model may have pointed at a level that is no longer offered.
    let defaultModelAdjusted = null
    const selector = this.ctx.get('agentDefaultModel')
    if (selector) {
      const selection = selector.currentSelection()
      const row = run.models.find((m) => m.provider === selection.provider && m.model === selection.model)
      const offered = row && typeof row.proposed?.reasoningEfforts === 'object' ? Object.keys(row.proposed.reasoningEfforts) : null
      if (offered && selection.reasoningEffort && !offered.includes(selection.reasoningEffort)) {
        const levels = pickLevels(row.proposed.reasoningEfforts)
        const next = { ...selection, reasoningEffort: levels.length ? levels[levels.length - 1] : undefined }
        await selector.saveSelection(next)
        defaultModelAdjusted = { provider: selection.provider, model: selection.model, from: selection.reasoningEffort, to: next.reasoningEffort ?? null }
      }
    }
    for (const row of selected) { row.changed = false; row.current = row.proposed }
    saveLastRun(this.ctx, run)
    return { applied, backup, defaultModelAdjusted }
  }
}

for (const method of ['status', 'start', 'cancel', 'apply', 'reveal', 'reset', 'backups', 'cleanupBackups']) expose(ModelCapabilityProbe, method)
