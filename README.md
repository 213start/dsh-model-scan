# dsh-model-scan

A DSH plugin that scans the models behind your `llm-pi-ai` provider routes and
writes their real capabilities — image input and accepted thinking levels — into
the DSH model configuration.

## What it does

- Lists every provider route and its models. Ticking a key shows that key's models
  in a separate pane, where individual models can be unticked.
- For every ticked model sends a few tiny requests (one short prompt, a small
  output cap, no tools) that mirror what pi-ai sends for that route:
  1. a baseline text turn, to confirm the route works and whether the model thinks by default;
  2. an image turn, to learn whether image input is accepted (and whether the model actually reads it);
  3. one turn per thinking level (`minimal`, `low`, `medium`, `high`, `xhigh`, `max`) on protocols that expose levels;
  4. an invalid effort value, to learn whether the gateway validates efforts at all;
  5. the `off` spellings, keeping only one that really stops thinking.
- Shows the result per key and per model, with a per-model checkbox to import only
  what you want. **Auto-import** writes the ticked models when the probe finishes.
- Can be stopped mid-probe: finished models keep their results, in-flight requests
  are aborted, and queued models are marked cancelled. Cancelled models are never
  written.
- Keeps the profile's `cordis.patch.yml` path (with **Open folder**) at the top of
  the panel, and lists its `cordis.patch.yml.before-*` backups for cleanup after a
  confirmation that repeats every file name. The newest backup stays unchecked as
  a rollback point; the live `cordis.patch.yml` is never offered or touched.
- Writes `input` and `reasoningEfforts` through the config editor, backs up
  `cordis.patch.yml` first, and moves the default model off a level that is no
  longer offered.

## Requirements

- DSH `^0.3.0-rc.1`.
- At least one `llm-pi-ai` provider route with an API-key reference, a base URL and
  a model list.
- To install from an index, a public Git repository (or one the Host's Git
  credentials can read). This package is distributed from Git; no npm publish is
  required.

## Install

- **From a plugin index:** open **Plugins › Discover** and install the listed
  version (the index entry points at a Git commit).
- **From Git directly:** **Plugins › Add plugin** with the Git spec
  `git+https://<host>/<owner>/<repo>.git#<40-hex-commit>`; append
  `&path:/<directory>` when this package lives in a subdirectory. The same spec
  works with `plugin_manager` `install_bundle`.
- **Local development:** **Plugins › Add plugin** and choose this directory, or
  install the linked directory with `plugin_manager` `install_bundle`.

## Use

1. Open **Plugins › Model capability probe**.
2. Tick the provider keys to scan; the right pane lists their models. Untick any
   model you want to skip.
3. Choose **Start probe**. Leave **Auto-import** off to review the table and import
   selected models, or turn it on to write the ticked models when the probe ends.
4. **Stop probe** ends a running scan at any time; already finished models stay
   importable.

## Requests and risks

- The plugin sends short requests to the selected models with the credentials
  already configured for their routes; requests go only to those gateways.
- It reads the `providers` dictionary of `@deepseek-ai/dsh-llm-pi-ai` and writes
  `input` / `reasoningEfforts` for the models you import.
- Each import backs up the profile's `cordis.patch.yml` first and may switch the
  default model to another offered level.
- Turning the plugin off removes the panel; written model configuration stays.

## Files

| File | Role |
|---|---|
| `index.js` | Host half: the `modelCapabilityProbe` Remote service (`status`, `start`, `cancel`, `apply`, `reveal`, `reset`, `backups`, `cleanupBackups`) |
| `probe.js` | Wire-level probes for the four pi-ai protocol families |
| `client.js` | Browser half: mounts the Remote contribution and renders the Plugins tab |
| `locale/*.json`, `docs/`, `icon.svg` | Plugin Manager display metadata, feature image and icon |

## Host-to-browser link

The Host half is a `TypertRemoteService` whose public methods are `@Remote`
endpoints; the browser half mounts their descriptors with `ctx.remote.$mount()`
and calls them through `ctx.remote.modelCapabilityProbe.*`, the same way shipped
panels do. A bundle linked from a local directory has no `node_modules`, so the
Host half loads `@deepseek-ai/dsh-typert-protocol` from the running DSH
installation, falling back to its declared peer dependency.

The Host finds the profile directory through the `profileContext` service
(`{ dir, patchPath }`), not through `DSH_PROFILE_DIR`: that variable is only
added to model-facing shell calls, so a Host plugin reading it sees nothing.

## Publish from a Git repository

No npm publish is needed. Push this repository and tag the release; the index
generator recognizes `v0.1.8`, `0.1.8` and `dsh-model-scan@0.1.8` tags, and also
lists the version on the default branch. Record the full 40-character commit SHA
(`git rev-parse HEAD`) and the commit time in Unix seconds
(`git log -1 --format=%ct`).

Serve an index JSON and a copy of `icon.svg` from any static host, then add the
index URL under **Discover › Add index source**:

```json
{
  "format": 1,
  "title": { "en": "Model tools" },
  "plugins": [
    {
      "name": "dsh-model-scan",
      "title": { "en": "Model scan", "zh": "模型能力检测" },
      "description": {
        "en": "Scan each model's image input and accepted thinking levels, then write them into the model configuration.",
        "zh": "检测每个模型是否支持图片输入、网关接受哪些思考档位，并写回模型配置。"
      },
      "icon": "icons/dsh-model-scan.svg",
      "versions": [
        {
          "version": "0.1.8",
          "publishTimestamp": 0,
          "source": {
            "type": "git",
            "url": "https://github.com/<owner>/<repo>",
            "commit": "<40-hex-commit>"
          },
          "engines": { "dsh": "^0.3.0-rc.1" }
        }
      ]
    }
  ]
}
```

Replace `publishTimestamp` with the commit time and, for a package in a
subdirectory, add `"path": "<directory>"` inside `source`. The DSH checkout also
ships a reference generator; give it a text file containing the repository URL
(`https://…`) and run
`pnpm --filter @deepseek-ai/dsh-plugin-market-generator start --input plugins.txt --output site/index.json --title "Model tools"`.

Finally, fill `repository`, `homepage` and the display `author` in
`package.json` once the public repository URL is settled. The manifest must not
set `"private": true`, or the generator skips the package.

## License

MIT
