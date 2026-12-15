# Model capability probe

Adds a "Model capability probe" tab to the Plugins page (after the Installed and Discover tabs).
The top of the panel always shows this profile's `cordis.patch.yml` path and an "Open folder" button, whether or not a probe has run.

## Use

1. Tick the providers (API keys) to probe. Only ticked providers are contacted; the others are neither read nor changed.
2. Choose "Start probe". The plugin sends a few very short requests to each model of the ticked providers and learns:
   - whether image input works. A gateway that takes the image while the model does not see it counts as unsupported;
   - which thinking levels the gateway really accepts (`minimal`, `low`, `medium`, `high`, `xhigh`, `max`);
   - whether "Off" actually stops thinking.
3. Choose "Stop probe" at any time: finished models keep their results, in-flight requests are aborted, and queued models are marked cancelled; those models are not written.
4. After the probe, store the results on the models in one of two ways:
   - with "Auto-import" off: tick the models to import in the table (all are ticked by default) and choose "Import selected";
   - with "Auto-import" on: the ticked models are imported when the probe finishes.

`cordis.patch.yml` is backed up before the import, and the default model moves off a level that is no longer offered.

The probe runs in the background, about 10–30 s per model; you may leave the page.

## Notes

- Each model costs at most 13 requests and a few tokens on the selected API key.
- A gateway that accepts any thinking-level value cannot be detected reliably; such models keep their current levels.
- Anthropic Messages routes are probed for image input and thinking on/off only.
- Turning the plugin off removes the panel and keeps the configuration already written.
