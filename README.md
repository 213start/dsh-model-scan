# dsh-model-capability-probe

A local DSH bundle that detects what each configured model route can really do and
writes the answer into the model configuration.

## What it does

- Lists the provider routes of `@deepseek-ai/dsh-llm-pi-ai`; ticking a key shows
  its models in a separate pane where individual models can be unticked. Only the
  ticked models are contacted, and the result table groups rows by key.
- For every ticked model sends a few tiny requests (one short prompt,
  a small output cap, no tools) that mirror what pi-ai sends for that route:
  1. a baseline text turn, to confirm the route works and to see whether the model thinks by default;
  2. an image turn, to learn whether image input is accepted (and whether the model actually reads it);
  3. one turn per thinking level (`minimal`, `low`, `medium`, `high`, `xhigh`, `max`);
  4. an invalid effort value, to learn whether the gateway validates efforts at all;
  5. the `off` spellings, keeping only one that really stops thinking.
- Shows the result in a **Model capability probe** tab on the **Plugins** page.
- Keeps the profile's `cordis.patch.yml` path (and an **Open folder** button) at the
  top of the panel, before, during and after a probe.
- Can be stopped mid-probe: finished models keep their results, in-flight requests
  are aborted, and queued models are marked cancelled (cancelled models are never
  written).
- Lists the profile's `cordis.patch.yml.before-*` configuration backups and deletes
  the ones you tick, after a confirmation that repeats every file name. The newest
  backup stays selected-out by default as a rollback point, and the live
  `cordis.patch.yml` is never offered or touched.
- **Write configuration** stores `input` and `reasoningEfforts` on each changed model
  through the config editor, backs up `cordis.patch.yml` first, and moves the default
  model off a level that is no longer offered.

## Install

In DSH: **Plugins › Add plugin**, then choose this directory. Or install it from an
agent session with `plugin_manager` `install_bundle` and the absolute directory path.

## Files

| File | Role |
|---|---|
| `index.js` | Host half: the `modelCapabilityProbe` Remote service (`status`, `start`, `cancel`, `apply`, `reveal`, `reset`, `backups`, `cleanupBackups`) |
| `probe.js` | Wire-level probes for the four pi-ai protocol families |
| `client.js` | Browser half: mounts the Remote contribution and renders the settings panel |
| `locale/*.json`, `docs/`, `icon.svg` | Plugin Manager display metadata and detail documents |

## Host-to-browser link

The Host half is a `TypertRemoteService` whose public methods are `@Remote`
endpoints; the browser half mounts their descriptors with `ctx.remote.$mount()`
and calls them through `ctx.remote.modelCapabilityProbe.*`, the same way shipped
panels do. A bundle linked from a local directory has no `node_modules`, so the
Host half loads `@deepseek-ai/dsh-typert-protocol` from the running DSH
installation (`DSH_INSTALL_DIR`, or the Desktop app beside the executable).

The Host finds the profile directory through the `profileContext` service
(`{ dir, patchPath }`), not through `DSH_PROFILE_DIR`: that variable is only
added to model-facing shell calls, so a Host plugin reading it sees nothing.
