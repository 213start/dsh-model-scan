/**
 * Browser half: a "Model capability probe" tab on the Plugins page.
 *
 * The Host half is a Remote service; this module mounts its contribution on the
 * DSH API gateway and calls `ctx.remote.modelCapabilityProbe.*` like every
 * shipped panel. Plain React from the module table; styles are a
 * component-local <style> element using only host theme tokens.
 */
window.__ModuleLoader__.load({
  id: 'dsh-model-scan',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useRef, useCallback } = React;

    const NS = 'model-capability-probe';
    const PACKAGE = 'dsh-model-scan';
    const NAMESPACE = 'modelCapabilityProbe';
    /** Shown beside the title so a stale page is obvious after an upgrade. */
    const BUILD = 'v0.1.9';
    /** pi-ai level names, as the host's reasoning selector spells them. */
    const LEVEL_ORDER = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
    const POLL_MS = 1500;

    /**
     * The Remote contribution: one descriptor per Host method. Inputs carry the
     * strict marker the gateway requires (the Host validates the values); results
     * are JSON passed through unchanged.
     */
    function descriptor(method, parameters) {
      return {
        id: `${PACKAGE}#${NAMESPACE}/${method}`,
        service: NAMESPACE,
        namespace: NAMESPACE,
        method,
        invocation: { kind: 'direct' },
        parameters: parameters.map((name) => ({
          name,
          wire: name,
          source: 'json',
          codec: { mode: 'strict', typeSymbol: `${PACKAGE}#${NAMESPACE}/${method}:${name}`, create: () => { throw new Error('inputs are validated on the Host'); } },
        })),
        result: { mode: 'src-json' },
      };
    }
    const CONTRIBUTION = {
      package: PACKAGE,
      descriptors: [descriptor('status', []), descriptor('start', ['selection']), descriptor('cancel', []), descriptor('apply', ['providers', 'models']), descriptor('backups', []), descriptor('cleanupBackups', ['names']), descriptor('reveal', []), descriptor('reset', [])],
    };

    const zh = {
      title: '模型能力检测',
      description: '向每个模型发送几条极短的请求，识别它是否支持图片输入、网关实际接受哪些思考档位，以及“关闭”是否真的停止思考。每个模型约 10–30 秒，期间可以离开本页，检测会在后台继续。检测完成后，可在表格中勾选要写入的模型（默认全部勾选）。',
      pick: '选择要检测的提供方与模型',
      pickCount: '已选 {count} 个模型',
      pickCountDetail: '已选 {count} 个模型（{detail}）',
      pickPartial: '已选 {count}',
      pickKeysTitle: '提供方（API Key）',
      pickModelsTitle: '检测模型',
      pickModelsHint: '勾选左侧的提供方后，这里会列出它的模型；取消勾选某个模型即可跳过它。',
      pickNone: '请至少勾选一个要检测的模型。',
      pickAll: '全选',
      pickClear: '清空',
      pickReason: {
        'missing-credential-ref': '未配置 API Key 引用',
        'missing-base-url': '未配置接口地址',
        'unsupported-api': '协议暂不支持检测',
        'no-models': '没有模型列表',
      },
      start: '开始检测',
      startCount: '开始检测（{count} 个模型）',
      restart: '重新检测',
      stop: '停止检测',
      stopping: '正在停止…',
      cancelledRow: '已取消',
      cancelledSummary: '检测已取消：已处理 {done}/{total}，已完成检测的模型仍可导入。',
      restartConfirm: '重新检测会丢弃尚未写入的结果，继续吗？',
      probing: '检测中 {done}/{total}',
      applyOne: '导入',
      applyCount: '导入所选（{count}）',
      applyTitle: '把检测结果写入勾选的模型（自动导入开启时不可用）',
      applyConfirm: '将修改 {count} 个模型的配置。写入前会自动备份 cordis.patch.yml；默认模型若指向不再提供的档位，会自动改到可用档位。继续吗？',
      autoApply: '自动导入',
      autoApplyTitle: '检测完成后自动导入勾选的模型',
      idle: '尚未检测。先勾选要检测的提供方与模型，再点击「开始检测」。',
      noProviders: '没有可检测的提供方：请先添加带 API Key、接口地址和模型列表的提供方。',
      allGood: '检测结果与当前配置一致，无需写入。',
      noneSucceeded: '没有模型检测成功，请查看各行原因。',
      someFailed: '{count} 个模型未能完成检测，其余结果可写入。',
      gatewayNoValidate: '部分网关不校验思考档位参数（任意值都会被接受），这些模型无法可靠识别档位，将保留现有配置。',
      gatewayNoValidateShort: '网关不校验档位参数，无法可靠识别，保持现有配置',
      applied: '已导入 {count} 个模型的配置。',
      appliedDetail: '已导入 {count} 个模型（{detail}）。',
      startConfirmMulti: '将检测 {count} 个模型（{detail}），完成后自动写入配置。继续吗？',
      defaultAdjusted: '默认模型 {model} 原来的档位 {from} 不再提供，已改为 {to}。',
      backup: '写入前的配置已备份到 {path}',
      backupMissing: '未能自动备份配置文件，请手动备份。',
      configPathLabel: '配置文件：{path}',
      configPathLoading: '配置文件：读取中…',
      configPathUnknown: '配置文件路径不可用：Host 端未提供用户配置目录。',
      openFolder: '打开所在目录',
      clearResults: '清空结果',
      clearConfirm: '清空后页面回到「尚未检测」，已导入的模型配置不受影响。继续吗？',
      backupTitle: '配置备份：{count} 个 · 共 {size}',
      backupLoading: '配置备份：读取中…',
      backupUnavailable: '配置备份：不可用',
      backupNone: '没有可清理的备份。',
      backupNewest: '最新（回滚点）',
      backupManage: '清理备份…',
      backupHide: '收起',
      backupPickOne: '请先勾选要删除的备份。',
      backupDelete: '删除所选（{count}）',
      backupConfirmTitle: '确认删除以下 {count} 个备份？删除后无法恢复。',
      backupConfirmHint: '当前生效的 cordis.patch.yml 不在列表中，不会被删除。',
      backupConfirmDelete: '确认删除',
      backupCancel: '取消',
      backupDeleted: '已删除 {count} 个备份。',
      backupFailed: '{count} 个备份未能删除：{detail}',
      backupKeepHint: '最新的备份默认保留，可作为回滚点；勾选它也会出现在确认列表中。',
      applyFailed: '写入失败：{reason}',
      loadFailed: '检测服务出错：{reason}',
      vision: '图片输入',
      levels: '思考档位',
      capacityContext: '上下文窗口',
      capacityOutput: '最大输出',
      capacityContextTitle: '提供商模型列表声明的上下文窗口；? 表示未读取或未提供',
      capacityOutputTitle: '提供商模型列表声明的最大输出；? 表示未读取或未提供',
      capacityNotListed: '提供商未列出该模型',
      capacityNoValue: '提供商未提供容量信息',
      capacityFailed: '读取失败：{reason}',
      model: '模型',
      modelsUnit: '个模型',
      import: '导入',
      current: '当前',
      suggested: '建议',
      yes: '支持',
      no: '不支持',
      unknown: '未能确定',
      unverified: '支持（未验证：网关未报错，但未读到回答）',
      unread: '不支持（网关接受了图片，但模型没有读到，回答：{answer}）',
      notProbed: '未检测',
      levelsNotProbed: '该协议不检测思考档位',
      changed: '待写入',
      unchanged: '与配置一致',
      failed: '请求失败',
      skipped: '已跳过',
      pending: '排队中',
      probingOne: '检测中',
      wholeProvider: '（整个提供方）',
      noLevels: '无可用档位',
      unset: '未设置（使用默认）',
      nonReasoning: '非推理模型',
      textOnly: '仅文本',
      textAndImage: '文本 + 图片',
      modelReasoning: '该模型会思考，但不接受档位参数，将不提供档位选择。',
      legend: '图例：实心 = 可用；删除线 = 网关拒绝；虚线 = 未能确定或保持现有配置。',
      legendAccepted: '网关接受该档位',
      legendRejected: '网关拒绝该档位',
      legendUnknown: '无法确认（虚线 + ?）：网关不校验该档位',
      codes: {
        'missing-credential-ref': '提供方未配置 API Key 引用（apiKeyEnv）',
        'missing-base-url': '提供方未配置接口地址（baseURL）',
        'unsupported-api': '该协议暂不支持检测',
        'no-models': '提供方未声明模型列表',
        'model-not-found': '配置里没有这个模型',
        'missing-credential': '无法读取 API Key，请先在提供方卡片中填写',
        'baseline-auth': 'API Key 无效或没有权限',
        'baseline-not-found': '模型不存在或当前 Key 无权访问',
        'baseline-rate-limited': '请求过于频繁，稍后重试',
        'baseline-timeout': '请求超时',
        'baseline-network': '无法连接接口地址',
        'baseline-rejected': '请求被网关拒绝',
        'baseline-server': '网关服务错误',
        'baseline-unknown': '请求失败',
        cancelled: '已取消',
        internal: '检测过程出错',
      },
      reasons: {
        'model-probe/no-run': '请先开始检测',
        'model-probe/running': '检测尚未完成',
        'model-probe/no-provider': '请至少勾选一个要检测的模型',
        'model-probe/nothing-to-apply': '没有需要写入的变更',
        'model-probe/entry-not-found': '找不到模型配置条目',
        'model-probe/config-unavailable': '无法读取模型配置',
        'model-probe/no-profile': '找不到配置文件',
        'model-probe/reveal-failed': '无法打开所在目录',
        'model-probe/no-backup-selection': '请至少选择一个要删除的备份',
      },
    };
    const en = {
      title: 'Model capability probe',
      description: 'Sends a few very short requests to each model to learn whether it accepts image input, which thinking levels its gateway really accepts, and whether "off" actually stops thinking. About 10–30 s per model; you may leave this page, the probe continues in the background. After the probe, tick the models to write (all are ticked by default).',
      pick: 'Providers and models to probe',
      pickCount: '{count} models selected',
      pickCountDetail: '{count} models selected ({detail})',
      pickPartial: '{count} selected',
      pickKeysTitle: 'Providers (API keys)',
      pickModelsTitle: 'Models to probe',
      pickModelsHint: 'Tick a provider on the left; its models appear here. Untick a model to skip it.',
      pickNone: 'Select at least one model to probe.',
      pickAll: 'Select all',
      pickClear: 'Clear',
      pickReason: {
        'missing-credential-ref': 'no API key reference',
        'missing-base-url': 'no base URL',
        'unsupported-api': 'protocol not probed yet',
        'no-models': 'no model list',
      },
      start: 'Start probe',
      startCount: 'Start probe ({count} models)',
      restart: 'Probe again',
      stop: 'Stop probe',
      stopping: 'Stopping…',
      cancelledRow: 'Cancelled',
      cancelledSummary: 'Probe cancelled: {done}/{total} processed; the models probed before the stop can still be imported.',
      restartConfirm: 'Probing again discards results that were not written yet. Continue?',
      probing: 'Probing {done}/{total}',
      applyOne: 'Import',
      applyCount: 'Import selected ({count})',
      applyTitle: 'Store the detected capabilities on the ticked models (unavailable while auto-import is on)',
      applyConfirm: 'This changes the configuration of {count} models. cordis.patch.yml is backed up first, and the default model moves off a level that is no longer offered. Continue?',
      autoApply: 'Auto-import',
      autoApplyTitle: 'Import the ticked models automatically when the probe finishes',
      idle: 'Not probed yet. Tick the providers to probe, then choose "Start probe".',
      noProviders: 'Nothing to probe: add a provider with an API key, a base URL and a model list first.',
      allGood: 'The detected capabilities already match the configuration.',
      noneSucceeded: 'No model could be probed; see the reason on each row.',
      someFailed: '{count} models could not be probed; the remaining results can be written.',
      gatewayNoValidate: 'Some gateway accepts any thinking-level value, so its levels cannot be detected reliably; those models keep their current configuration.',
      gatewayNoValidateShort: 'The gateway does not validate level values; the current configuration is kept',
      applied: 'Imported the configuration of {count} models.',
      appliedDetail: 'Imported {count} models ({detail}).',
      startConfirmMulti: 'Probe {count} models ({detail}) and import them automatically. Continue?',
      defaultAdjusted: 'The default model {model} no longer offers {from}; switched to {to}.',
      backup: 'The previous configuration was backed up to {path}',
      backupMissing: 'The configuration file could not be backed up automatically; back it up yourself.',
      configPathLabel: 'Config file: {path}',
      configPathLoading: 'Config file: loading…',
      configPathUnknown: 'Config file path unavailable: the Host did not provide the user profile directory.',
      openFolder: 'Open folder',
      clearResults: 'Clear results',
      clearConfirm: 'Clearing returns the page to "not probed"; imported model configuration is not affected. Continue?',
      backupTitle: 'Config backups: {count} · {size} total',
      backupLoading: 'Config backups: loading…',
      backupUnavailable: 'Config backups: unavailable',
      backupNone: 'No backups to clean up.',
      backupNewest: 'Newest (rollback point)',
      backupManage: 'Clean up…',
      backupHide: 'Hide',
      backupPickOne: 'Select at least one backup first.',
      backupDelete: 'Delete selected ({count})',
      backupConfirmTitle: 'Delete these {count} backups? This cannot be undone.',
      backupConfirmHint: 'The live cordis.patch.yml is not in this list and is never deleted.',
      backupConfirmDelete: 'Delete',
      backupCancel: 'Cancel',
      backupDeleted: 'Deleted {count} backups.',
      backupFailed: '{count} backups could not be deleted: {detail}',
      backupKeepHint: 'The newest backup is kept by default as a rollback point; ticking it also lists it in the confirmation.',
      applyFailed: 'Writing failed: {reason}',
      loadFailed: 'The probe service failed: {reason}',
      vision: 'Image input',
      levels: 'Thinking levels',
      capacityContext: 'Context',
      capacityOutput: 'Max output',
      capacityContextTitle: 'The context window the provider\'s model listing declares; ? means it was not read or not disclosed',
      capacityOutputTitle: 'The max output the provider\'s model listing declares; ? means it was not read or not disclosed',
      capacityNotListed: 'The provider did not list this model',
      capacityNoValue: 'The provider disclosed no capacity',
      capacityFailed: 'Could not read it: {reason}',
      model: 'Model',
      modelsUnit: 'models',
      import: 'Import',
      current: 'Current',
      suggested: 'Suggested',
      yes: 'Supported',
      no: 'Not supported',
      unknown: 'Undetermined',
      unverified: 'Supported (unverified: no error, but no answer was read)',
      unread: 'Not supported (the gateway took the image but the model did not see it; answer: {answer})',
      notProbed: 'Not probed',
      levelsNotProbed: 'Levels are not probed on this protocol',
      changed: 'Pending write',
      unchanged: 'In sync',
      failed: 'Request failed',
      skipped: 'Skipped',
      pending: 'Queued',
      probingOne: 'Probing',
      wholeProvider: '(whole provider)',
      noLevels: 'No usable level',
      unset: 'Not set (provider default)',
      nonReasoning: 'Non-reasoning model',
      textOnly: 'Text only',
      textAndImage: 'Text + image',
      modelReasoning: 'This model thinks but accepts no level parameter; no level selector will be offered.',
      legend: 'Legend: solid = usable; struck through = rejected by the gateway; dashed = undetermined or kept as configured.',
      legendAccepted: 'The gateway accepts this level',
      legendRejected: 'The gateway rejects this level',
      legendUnknown: 'Undetermined (dashed + ?): the gateway does not validate the level',
      codes: {
        'missing-credential-ref': 'The provider has no API key reference (apiKeyEnv)',
        'missing-base-url': 'The provider has no base URL',
        'unsupported-api': 'This protocol is not probed yet',
        'no-models': 'The provider declares no model list',
        'model-not-found': 'This model is not in the provider configuration',
        'missing-credential': 'The API key cannot be read; enter it on the provider card first',
        'baseline-auth': 'The API key is invalid or lacks permission',
        'baseline-not-found': 'The model does not exist or the key cannot access it',
        'baseline-rate-limited': 'Rate limited; try again later',
        'baseline-timeout': 'The request timed out',
        'baseline-network': 'The endpoint cannot be reached',
        'baseline-rejected': 'The gateway rejected the request',
        'baseline-server': 'The gateway reported a server error',
        'baseline-unknown': 'The request failed',
        cancelled: 'Cancelled',
        internal: 'The probe failed',
      },
      reasons: {
        'model-probe/no-run': 'Start a probe first',
        'model-probe/running': 'The probe is still running',
        'model-probe/no-provider': 'Select at least one model',
        'model-probe/nothing-to-apply': 'There is nothing to write',
        'model-probe/entry-not-found': 'The model configuration entry was not found',
        'model-probe/config-unavailable': 'The model configuration cannot be read',
        'model-probe/no-profile': 'The configuration file was not found',
        'model-probe/reveal-failed': 'Could not open the folder',
        'model-probe/no-backup-selection': 'Select at least one backup to delete',
      },
    };

    const css = `
.mcp-root{margin-top:16px;padding:16px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.5}
.mcp-head{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:flex-start;justify-content:space-between}
.mcp-title{font-size:14px;font-weight:600}
.mcp-build{margin-left:8px;font-size:11px;font-weight:400;color:var(--dsw-alias-label-secondary)}
.mcp-desc{margin-top:4px;max-width:72ch;color:var(--dsw-alias-label-secondary)}
.mcp-pick{margin-top:12px;padding:10px 12px;border-radius:8px;background:var(--dsw-alias-bg-layer-2)}
.mcp-pick-head{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:space-between;color:var(--dsw-alias-label-secondary);font-size:12px}
.mcp-pick-count{margin-left:8px;color:var(--dsw-alias-label-secondary)}
.mcp-pick-partial{margin-left:6px;color:var(--dsw-alias-state-warn-primary);font-size:12px}
.mcp-pick-body{display:grid;grid-template-columns:minmax(150px,34%) minmax(0,1fr);gap:12px;margin-top:8px;align-items:start}
.mcp-pick-keys{display:flex;flex-direction:column;gap:6px;min-width:0}
.mcp-pick-panel{min-width:0;border-left:1px solid var(--dsw-alias-border-l1);padding-left:12px}
.mcp-pick-panel-title{font-size:12px;font-weight:500;color:var(--dsw-alias-label-secondary);margin-bottom:6px}
.mcp-pick-hint{font-size:12px;color:var(--dsw-alias-label-secondary);line-height:1.5}
.mcp-provider-head{display:inline-flex;gap:6px;align-items:center;font-size:12px;color:var(--dsw-alias-label-primary);cursor:pointer}
.mcp-provider-head input{margin:0}
.mcp-pick-models{display:flex;flex-direction:column;gap:10px}
.mcp-pick-group{display:flex;flex-direction:column;gap:4px}
.mcp-pick-group-title{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary)}
.mcp-pick-model-list{display:flex;flex-direction:column;gap:4px}
.mcp-pick-model{display:inline-flex;gap:5px;align-items:flex-start;font-size:12px;color:var(--dsw-alias-label-secondary);cursor:pointer;word-break:break-word}
.mcp-pick-model input{margin:0}
@media (max-width:640px){.mcp-pick-body{grid-template-columns:1fr}.mcp-pick-panel{border-left:0;padding-left:0;border-top:1px solid var(--dsw-alias-border-l1);padding-top:8px}}
.mcp-pick-dim{color:var(--dsw-alias-label-secondary)}
.mcp-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:12px}
.mcp-btn{padding:5px 12px;border-radius:6px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;cursor:pointer}
.mcp-btn:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary)}
.mcp-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.mcp-btn:disabled{opacity:.5;cursor:default}
.mcp-btn-link{border:0;background:none;padding:0;color:var(--dsw-alias-brand-primary);font:inherit;font-size:12px;cursor:pointer}
.mcp-btn-link:disabled{opacity:.5;cursor:default}
.mcp-btn-primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base)}
.mcp-btn-stop{border-color:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary)}
.mcp-btn-stop:hover:not(:disabled){border-color:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 12%,transparent)}
.mcp-check{display:inline-flex;gap:6px;align-items:center;color:var(--dsw-alias-label-secondary)}
.mcp-progress{flex:1;min-width:120px;height:4px;border-radius:2px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.mcp-progress>i{display:block;height:100%;background:var(--dsw-alias-brand-primary);transition:width .3s}
.mcp-notice{margin-top:10px;padding:8px 10px;border-radius:6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);word-break:break-word}
.mcp-notice-warn{color:var(--dsw-alias-state-warn-primary)}
.mcp-notice-ok{color:var(--dsw-alias-state-success-primary)}
.mcp-notice-error{color:var(--dsw-alias-state-error-primary)}
.mcp-path{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:6px}
.mcp-path-text{word-break:break-all;font-family:inherit;font-size:12px;color:var(--dsw-alias-label-secondary)}
.mcp-path-open{padding:2px 10px;font-size:12px}
.mcp-backups{margin-top:10px;padding:8px 10px;border-radius:8px;background:var(--dsw-alias-bg-layer-2)}
.mcp-backup-head{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;justify-content:space-between;font-size:12px;color:var(--dsw-alias-label-secondary)}
.mcp-backup-list{display:flex;flex-direction:column;gap:6px;margin-top:8px;max-height:220px;overflow:auto}
.mcp-backup-item{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:12px;cursor:pointer}
.mcp-backup-item input{margin:0}
.mcp-backup-name{word-break:break-all;font-size:12px;font-family:inherit}
.mcp-backup-confirm-list{margin:8px 0 0;padding-left:18px;display:flex;flex-direction:column;gap:4px;max-height:220px;overflow:auto}
.mcp-backup-confirm-list li{font-size:12px;word-break:break-all}
.mcp-legend{display:flex;flex-wrap:wrap;gap:6px 18px;margin-top:10px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.mcp-legend-item{display:inline-flex;align-items:center;gap:6px}
.mcp-scroll{overflow-x:auto}
.mcp-table{width:100%;margin-top:8px;border-collapse:collapse}
.mcp-table th,.mcp-table td{padding:8px 8px;border-top:1px solid var(--dsw-alias-border-l1);text-align:left;vertical-align:top}
.mcp-table th{font-weight:500;color:var(--dsw-alias-label-secondary);font-size:12px}
.mcp-check-cell{width:1%;white-space:nowrap;vertical-align:middle}
.mcp-check-cell input{margin:0 0 0 10px;vertical-align:middle}
.mcp-check-cell .mcp-btn{margin-left:8px}
.mcp-group-cell{padding:6px 8px;font-weight:600;font-size:12px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2)}
.mcp-model{font-weight:600}
.mcp-sub{color:var(--dsw-alias-label-secondary);font-size:12px;word-break:break-all}
.mcp-chips{display:flex;flex-wrap:wrap;gap:6px;align-items:flex-start}
.mcp-levels{display:grid;grid-template-columns:repeat(3,max-content);gap:4px 6px}
.mcp-chip{padding:1px 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2);font-size:12px;white-space:nowrap;line-height:1.5;background:var(--dsw-alias-bg-layer-2)}
.mcp-on{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base)}
.mcp-off{color:var(--dsw-alias-label-secondary);text-decoration:line-through;text-decoration-color:var(--dsw-alias-state-error-primary);text-decoration-thickness:1.5px;opacity:.8}
.mcp-maybe{border-style:dashed;border-color:var(--dsw-alias-state-warn-primary);color:var(--dsw-alias-label-secondary)}
.mcp-yes{color:var(--dsw-alias-state-success-primary)}
.mcp-no{color:var(--dsw-alias-state-error-primary)}
.mcp-dim{color:var(--dsw-alias-label-secondary)}
.mcp-capacity-cell{white-space:nowrap;font-variant-numeric:tabular-nums}
.mcp-capacity-unknown{margin-left:4px;font-size:11px;color:var(--dsw-alias-state-warn-primary);cursor:help}
.mcp-detail{margin-top:4px;font-size:12px;color:var(--dsw-alias-label-secondary);word-break:break-word}
.mcp-diff{margin-top:4px;font-size:12px;color:var(--dsw-alias-label-secondary)}
.mcp-diff b{font-weight:500;color:var(--dsw-alias-label-primary)}
.mcp-tag{margin-left:6px;padding:0 6px;border-radius:4px;font-size:11px;font-weight:500;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}
.mcp-tag-changed{background:var(--dsw-alias-state-warn-primary);color:var(--dsw-alias-bg-base)}
.mcp-tag-ok{background:var(--dsw-alias-state-success-primary);color:var(--dsw-alias-bg-base)}
.mcp-tag-failed{background:var(--dsw-alias-state-error-primary);color:var(--dsw-alias-bg-base)}
`;

    function interpolate(text, params) {
      return String(text).replace(/\{(\w+)\}/g, (_, key) => (params && params[key] !== undefined ? String(params[key]) : `{${key}}`));
    }

    function formatBytes(size) {
      if (typeof size !== 'number' || !Number.isFinite(size) || size < 0) return '—';
      if (size < 1024) return `${size} B`;
      if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
      return `${(size / (1024 * 1024)).toFixed(1)} MB`;
    }

    function formatTime(iso) {
      const date = new Date(iso);
      return Number.isNaN(date.getTime()) ? String(iso) : date.toLocaleString();
    }

    /** The exact token count, for tooltips. */
    function formatExact(value) {
      return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value.toLocaleString() : '—';
    }

    /**
     * A capacity as the table shows it: `1M`, `384K`. An exact binary or decimal
     * multiple keeps its own unit, so 1048576 and 1000000 both read as 1M while
     * 262144 reads as 256K. The exact count stays in the cell's title.
     */
    function formatCapacity(value) {
      if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return '—';
      const units = [[1e9, 'B'], [1e6, 'M'], [1e3, 'K'], [1 << 30, 'B'], [1 << 20, 'M'], [1 << 10, 'K']];
      for (const [size, suffix] of units) {
        if (value >= size && Number.isInteger(value / size)) return `${value / size}${suffix}`;
      }
      for (const [size, suffix] of [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) {
        if (value < size) continue;
        const scaled = value / size;
        const rounded = scaled >= 10 ? Math.round(scaled) : Math.round(scaled * 10) / 10;
        return `${rounded}${suffix}`;
      }
      return String(value);
    }

    function describeInput(t, input) {
      const parts = Array.isArray(input) ? input : ['text'];
      return parts.includes('image') ? t('textAndImage') : t('textOnly');
    }

    function describeEfforts(t, efforts) {
      if (efforts === false) return t('nonReasoning');
      if (!efforts || typeof efforts !== 'object') return t('unset');
      // The Off level is not offered by this plugin; leave it out of the summary.
      return Object.keys(efforts).filter((level) => level !== 'off').sort((a, b) => LEVEL_ORDER.indexOf(a) - LEVEL_ORDER.indexOf(b)).join(' / ');
    }

    function codeText(t, code, fallback) {
      const text = t(`codes.${code}`);
      return text && text !== `codes.${code}` ? text : fallback || code;
    }

    function reasonText(t, code, fallback) {
      const text = t(`reasons.${code}`);
      return text && text !== `reasons.${code}` ? text : fallback || code;
    }

    const modelKey = (m) => `${m.provider}/${m.model}`;
    /** Selection key for one model of one provider route (model ids may contain slashes). */
    const modelKeyOf = (provider, model) => `${provider}\u0000${model}`;
    const splitModelKey = (key) => {
      const index = key.indexOf('\u0000');
      return index < 0 ? [key, ''] : [key.slice(0, index), key.slice(index + 1)];
    };

    /** Preselect the models of the last run, falling back to route-wide selection for older runs. */
    function selectionFromRun(run, providers) {
      const keys = new Set();
      if (Array.isArray(run.selection)) {
        const byKey = new Map((providers || []).map((provider) => [provider.key, provider]));
        for (const item of run.selection) {
          const provider = byKey.get(item.provider);
          if (!provider || !provider.probeable) continue;
          // Only models the current configuration still offers, so a removed or
          // renamed model cannot come back through a saved selection.
          const allowed = new Set((provider.models || []).map((model) => model.id));
          const models = Array.isArray(item.models) ? item.models : [...allowed];
          for (const model of models) if (allowed.has(model)) keys.add(modelKeyOf(item.provider, model));
        }
        return keys;
      }
      const routes = Array.isArray(run.providers) ? run.providers : [];
      for (const provider of providers || []) {
        if (!provider.probeable || !routes.includes(provider.key)) continue;
        for (const model of provider.models || []) keys.add(modelKeyOf(provider.key, model.id));
      }
      return keys;
    }

    /** Group result rows by their provider route, keeping the run's order. */
    function groupByProvider(rows) {
      const groups = new Map();
      for (const row of rows) {
        if (!groups.has(row.provider)) groups.set(row.provider, []);
        groups.get(row.provider).push(row);
      }
      return Object.fromEntries(groups);
    }

    function levelChips(t, row) {
      const probe = row.probe;
      // Before a probe there is no information at all: show "not probed".
      if (!probe) return h('span', { className: 'mcp-dim' }, t('notProbed'));
      // This protocol was probed but does not offer per-level control.
      if (!probe.levelsProbed) return h('span', { className: 'mcp-dim' }, t('levelsNotProbed'));
      // A gateway that accepts any value cannot tell levels apart: show what is configured, dashed.
      const dashed = probe.validates !== true;
      const states = {};
      for (const level of probe.levels) states[level.level] = level.state;
      const chipOf = (level, state, label, reason) => {
        const className = state === 'supported' ? 'mcp-chip mcp-on'
          : state === 'unsupported' ? 'mcp-chip mcp-off'
            : 'mcp-chip mcp-maybe';
        // A trailing "?" makes an undetermined level unmistakable.
        const text = state === 'supported' || state === 'unsupported' ? label : `${label}?`;
        return h('span', { key: level, className, title: reason }, text);
      };
      // The Off ("close thinking") level is not offered; the six levels form a neat 3-by-2 block.
      const levels = LEVEL_ORDER.filter((level) => level !== 'off').map((level) => {
        const state = states[level];
        return chipOf(level, state, level, dashed ? t('gatewayNoValidateShort') : t('unknown'));
      });
      return h('div', { className: 'mcp-levels' }, levels);
    }

    function statusTag(t, row) {
      switch (row.status) {
        case 'done': return row.changed ? h('span', { className: 'mcp-tag mcp-tag-changed' }, t('changed')) : h('span', { className: 'mcp-tag mcp-tag-ok' }, t('unchanged'));
        case 'failed': return h('span', { className: 'mcp-tag mcp-tag-failed' }, t('failed'));
        case 'cancelled': return h('span', { className: 'mcp-tag' }, t('cancelledRow'));
        case 'skipped': return h('span', { className: 'mcp-tag' }, t('skipped'));
        case 'probing': return h('span', { className: 'mcp-tag' }, t('probingOne'));
        default: return h('span', { className: 'mcp-tag' }, t('pending'));
      }
    }

    function visionCell(t, row) {
      if (row.status !== 'done') return h('span', { className: 'mcp-dim' }, '—');
      const probe = row.probe;
      if (probe.vision === 'supported') {
        const label = probe.visionVerified ? t('yes') : t('unverified');
        return h('span', { className: probe.visionVerified ? 'mcp-yes' : 'mcp-dim' }, label);
      }
      if (probe.vision === 'unsupported') {
        const detail = probe.visionCode === 'unread' ? interpolate(t('unread'), { answer: probe.visionDetail }) : probe.visionDetail;
        return h('span', { className: 'mcp-no' }, t('no'), detail ? h('div', { className: 'mcp-detail' }, detail) : null);
      }
      return h('span', { className: 'mcp-dim' }, t('unknown'), probe.visionDetail ? h('div', { className: 'mcp-detail' }, probe.visionDetail) : null);
    }

    /**
     * One capacity cell: the configured value, or `current → detected` when the
     * provider listing declared a different one. A value the listing did not
     * disclose keeps its configured number and carries a small `?`; the reason
     * lives in the cell's title so the table stays quiet.
     */
    function capacityCell(t, row, field) {
      if (!row || !row.current) return h('span', { className: 'mcp-dim' }, '—');
      const current = typeof row.current[field] === 'number' ? row.current[field] : null;
      if (current === null) return h('span', { className: 'mcp-dim' }, '—');
      const capacity = row.capacity || null;
      const patched = row.status === 'done' && row.changed && row.patch && typeof row.patch[field] === 'number'
        ? row.patch[field]
        : null;
      const unknown = row.status === 'done' && capacity
        && (capacity.state === 'missing' || capacity.state === 'failed');
      const label = field === 'contextWindow' ? t('capacityContext') : t('capacityOutput');
      let title = `${label}: ${formatExact(current)} tokens`;
      if (patched !== null) title = `${label}: ${formatExact(current)} → ${formatExact(patched)} tokens`;
      else if (unknown) {
        title = `${label}: ${capacity.state === 'failed'
          ? interpolate(t('capacityFailed'), { reason: capacity.detail || capacity.code || '—' })
          : t(capacity.code === 'not-listed' ? 'capacityNotListed' : 'capacityNoValue')}`;
      }
      if (patched !== null) {
        return h('div', { title },
          h('span', { className: 'mcp-dim' }, formatCapacity(current)),
          ' → ',
          h('span', { className: 'mcp-yes' }, formatCapacity(patched)));
      }
      return h('div', { title },
        h('span', { className: row.status === 'done' ? '' : 'mcp-dim' }, formatCapacity(current)),
        unknown ? h('span', { className: 'mcp-capacity-unknown' }, '?') : null);
    }

    function ModelRow({ t, row, checked, onToggle, onApply, busy, running, autoApply }) {
      let detail = null;
      if (row.status === 'failed' || row.status === 'skipped') {
        detail = h('div', { className: 'mcp-detail' }, [row.code ? codeText(t, row.code, row.code) : '', row.detail].filter(Boolean).join(' — '));
      } else if (row.status === 'done' && row.changed && row.proposed.reasoningEfforts === false) {
        detail = h('div', { className: 'mcp-detail' }, row.probe.baseline && row.probe.baseline.thinking ? t('modelReasoning') : t('nonReasoning'));
      }
      let diff = null;
      if (row.status === 'done' && row.changed) {
        const lines = [];
        const currentInput = describeInput(t, row.current && row.current.input);
        const proposedInput = describeInput(t, row.proposed && row.proposed.input);
        if (currentInput !== proposedInput) lines.push([t('vision'), currentInput, proposedInput]);
        const currentEfforts = describeEfforts(t, row.current && row.current.reasoningEfforts);
        const proposedEfforts = describeEfforts(t, row.proposed && row.proposed.reasoningEfforts);
        if (currentEfforts !== proposedEfforts) lines.push([t('levels'), currentEfforts, proposedEfforts]);
        diff = lines.length
          ? h('div', { className: 'mcp-diff' }, lines.map(([label, from, to]) => h('div', { key: label },
            h('b', null, `${label}: `), `${from} → ${to}`)))
          : null;
      }
      const whole = row.model === '*';
      const canImport = row.status === 'done' && row.changed;
      return h('tr', null,
        h('td', null,
          h('div', { className: 'mcp-model' }, whole ? row.providerName || row.provider : row.modelName || row.model, statusTag(t, row)),
          h('div', { className: 'mcp-sub' }, whole ? t('wholeProvider') : `${row.providerName || row.provider} · ${row.model}`),
          detail, diff),
        h('td', null, visionCell(t, row)),
        h('td', null, whole ? null : levelChips(t, row)),
        h('td', { className: 'mcp-capacity-cell' }, whole ? null : capacityCell(t, row, 'contextWindow')),
        h('td', { className: 'mcp-capacity-cell' }, whole ? null : capacityCell(t, row, 'maxTokens')),
        h('td', { className: 'mcp-check-cell' },
          canImport ? h('button', { type: 'button', className: 'mcp-btn', disabled: busy || running || autoApply, onClick: () => onApply(row) }, t('applyOne')) : null,
          h('input', {
            type: 'checkbox',
            checked: canImport ? checked : false,
            disabled: busy || running || autoApply || !canImport,
            title: canImport ? t('applyOne') : t('unchanged'),
            'aria-label': `${t('applyOne')} ${row.modelName || row.model}`,
            onChange: (event) => onToggle(event.target.checked),
          })));
    }

    function ProviderPicker({ t, providers, selected, onChange, disabled }) {
      const probeable = providers.filter((provider) => provider.probeable);
      const allKeys = probeable.flatMap((provider) => (provider.models || []).map((model) => modelKeyOf(provider.key, model.id)));
      // Only providers with at least one selected model keep a group in the model list.
      const active = providers.filter((provider) => provider.probeable
        && (provider.models || []).some((model) => selected.has(modelKeyOf(provider.key, model.id))));
      const toggleProvider = (provider, checked) => {
        const next = new Set(selected);
        for (const model of provider.models || []) {
          const key = modelKeyOf(provider.key, model.id);
          if (checked) next.add(key); else next.delete(key);
        }
        onChange(next);
      };
      const toggleModel = (provider, model, checked) => {
        const next = new Set(selected);
        const key = modelKeyOf(provider.key, model.id);
        if (checked) next.add(key); else next.delete(key);
        onChange(next);
      };
      const chosenByProvider = providers
        .map((provider) => ({
          name: provider.displayName || provider.key,
          count: (provider.models || []).filter((model) => selected.has(modelKeyOf(provider.key, model.id))).length,
        }))
        .filter((entry) => entry.count > 0);
      const detail = chosenByProvider.map((entry) => entry.name + ' ' + entry.count).join(' · ');
      return h('div', { className: 'mcp-pick', role: 'group', 'aria-label': t('pick') },
        h('div', { className: 'mcp-pick-head' },
          h('span', null, t('pick'), h('span', { className: 'mcp-pick-count' },
            detail
              ? interpolate(t('pickCountDetail'), { count: selected.size, detail })
              : interpolate(t('pickCount'), { count: selected.size }))),
          h('span', null,
            h('button', { type: 'button', className: 'mcp-btn-link', disabled: disabled || !allKeys.length, onClick: () => onChange(new Set(allKeys)) }, t('pickAll')),
            ' · ',
            h('button', { type: 'button', className: 'mcp-btn-link', disabled: disabled || !selected.size, onClick: () => onChange(new Set()) }, t('pickClear')))),
        h('div', { className: 'mcp-pick-body' },
          h('div', { className: 'mcp-pick-keys', role: 'group', 'aria-label': t('pickKeysTitle') },
            h('div', { className: 'mcp-pick-panel-title' }, t('pickKeysTitle')),
            providers.map((provider) => {
              const keys = (provider.models || []).map((model) => modelKeyOf(provider.key, model.id));
              const chosen = keys.filter((key) => selected.has(key)).length;
              const all = keys.length > 0 && chosen === keys.length;
              const some = chosen > 0 && !all;
              return h('label', { key: provider.key, className: 'mcp-provider-head' + (provider.probeable ? '' : ' mcp-pick-dim') },
                h('input', {
                  type: 'checkbox',
                  checked: all,
                  disabled: disabled || !provider.probeable || keys.length === 0,
                  ref: (node) => { if (node) node.indeterminate = some; },
                  onChange: (event) => toggleProvider(provider, event.target.checked),
                }),
                provider.displayName || provider.key,
                ` (${provider.modelCount})`,
                provider.probeable
                  ? (some ? h('span', { className: 'mcp-pick-partial' }, interpolate(t('pickPartial'), { count: chosen })) : null)
                  : h('span', { className: 'mcp-pick-dim' }, ' — ' + codeText(t, provider.reason, provider.reason)));
            })),
          h('div', { className: 'mcp-pick-panel', role: 'group', 'aria-label': t('pickModelsTitle') },
            h('div', { className: 'mcp-pick-panel-title' }, t('pickModelsTitle')),
            active.length
              ? h('div', { className: 'mcp-pick-models' }, active.map((provider) => h('div', { key: provider.key, className: 'mcp-pick-group' },
                h('div', { className: 'mcp-pick-group-title' }, (provider.displayName || provider.key) + ' · ' + provider.modelCount + ' ' + t('modelsUnit')),
                h('div', { className: 'mcp-pick-model-list' }, (provider.models || []).map((model) => h('label', { key: model.id, className: 'mcp-pick-model' },
                  h('input', {
                    type: 'checkbox',
                    checked: selected.has(modelKeyOf(provider.key, model.id)),
                    disabled,
                    onChange: (event) => toggleModel(provider, model, event.target.checked),
                  }),
                  model.name || model.id,
                  typeof model.contextWindow === 'number'
                    ? h('span', { className: 'mcp-pick-dim' }, ` · ${formatCapacity(model.contextWindow)}`)
                    : null))))) )
              : h('div', { className: 'mcp-pick-hint' }, probeable.length ? t('pickModelsHint') : t('noProviders')))));
    }
    function Panel({ t, call }) {
      const [providers, setProviders] = useState([]);
      const [selected, setSelected] = useState(new Set());
      const [run, setRun] = useState(null);
      const [busy, setBusy] = useState(false);
      const [autoApply, setAutoApply] = useState(false);
      const [message, setMessage] = useState(null);
      const [checked, setChecked] = useState({});
      const [configPath, setConfigPath] = useState(null);
      const [configChecked, setConfigChecked] = useState(false);
      const [stopRequested, setStopRequested] = useState(false);
      const [providersError, setProvidersError] = useState(null);
      const [backups, setBackups] = useState(null);
      const [backupError, setBackupError] = useState(false);
      const [backupOpen, setBackupOpen] = useState(false);
      const [backupSelection, setBackupSelection] = useState(new Set());
      const [backupConfirm, setBackupConfirm] = useState(null);
      const [backupBusy, setBackupBusy] = useState(false);
      const autoApplied = useRef(null);
      const touched = useRef(false);
      const prevRunId = useRef(null);
      const running = !!(run && run.state === 'running');
      const stopping = running && (stopRequested || run.cancelling === true);
      const models = run ? run.models : [];
      const changed = models.filter((m) => m.status === 'done' && m.changed);
      const selectedModels = changed.filter((m) => checked[modelKey(m)] !== false);

      const report = useCallback((kind, text, path) => setMessage({ kind, text, path }), []);
      const refresh = useCallback(async () => {
        let response;
        try {
          response = await call('status');
        } catch (error) {
          // Even a failed status keeps the path row honest instead of "loading".
          setConfigChecked(true);
          throw error;
        }
        if (!response.ok) {
          setConfigChecked(true);
          throw new Error(response.error.message);
        }
        setProviders(response.value.providers);
        setProvidersError(response.value.providersError ?? null);
        // The configuration file is shown whether or not a probe exists; the
        // Host resolves it from its own profile facts, not the shell environment.
        setConfigPath(typeof response.value.configPath === 'string' && response.value.configPath ? response.value.configPath : null);
        setConfigChecked(true);
        const nextRun = response.value.run;
        setRun(nextRun);
        if (!nextRun || nextRun.state !== 'running') setStopRequested(false);
        if (nextRun) {
          // A new run starts with an empty selection; every changed row of the
          // current run defaults to checked unless the user unchecked it.
          if (prevRunId.current !== nextRun.id) {
            prevRunId.current = nextRun.id;
            setChecked({});
          }
          setChecked((prev) => {
            let next = prev;
            for (const m of nextRun.models) {
              if (m.status === 'done' && m.changed && next[modelKey(m)] === undefined) {
                if (next === prev) next = { ...prev };
                next[modelKey(m)] = true;
              }
            }
            return next;
          });
        }
        // Until the user chooses, the selection follows the providers of the last run.
        if (!touched.current && nextRun) setSelected(selectionFromRun(nextRun, response.value.providers));
        setMessage((current) => (current && current.kind === 'load' ? null : current));
        return nextRun;
      }, [call]);

      /** Load the configuration backups; the newest one stays out of the default selection. */
      const refreshBackups = useCallback(async (selectDefault) => {
        const response = await call('backups');
        if (!response.ok) throw new Error(response.error.message);
        setBackups(response.value);
        setBackupError(false);
        if (selectDefault) setBackupSelection(new Set(response.value.items.slice(1).map((item) => item.name)));
        return response.value;
      }, [call]);

      const apply = useCallback(async (row, confirmed) => {
        let routes;
        let modelsToWrite;
        let count;
        if (row) {
          routes = [row.provider];
          modelsToWrite = [row.model];
          count = 1;
        } else {
          if (selectedModels.length === 0) return;
          routes = [...new Set(selectedModels.map((m) => m.provider))];
          modelsToWrite = selectedModels.map((m) => m.model);
          count = selectedModels.length;
        }
        if (!confirmed && !window.confirm(interpolate(t('applyConfirm'), { count }))) return;
        setBusy(true);
        try {
          const response = await call('apply', routes, modelsToWrite);
          if (!response.ok) {
            const code = response.error.code;
            const text = t(`reasons.${code}`);
            report('error', text && text !== `reasons.${code}` ? text : response.error.message);
          } else {
            const result = response.value;
            const counts = new Map();
            for (const item of result.applied) counts.set(item.provider, (counts.get(item.provider) || 0) + 1);
            const names = new Map(providers.map((provider) => [provider.key, provider.displayName || provider.key]));
            const detail = [...counts].map(([provider, count]) => (names.get(provider) || provider) + ' ' + count).join(' · ');
            const lines = [interpolate(t(detail ? 'appliedDetail' : 'applied'), { count: result.applied.length, detail })];
            if (result.defaultModelAdjusted) lines.push(interpolate(t('defaultAdjusted'), { model: result.defaultModelAdjusted.model, from: result.defaultModelAdjusted.from, to: result.defaultModelAdjusted.to || '—' }));
            if (result.backup) lines.push(interpolate(t('backup'), { path: result.backup }));
            report(result.backup ? 'ok' : 'warn', lines.join(' ') + (result.backup ? '' : ' ' + t('backupMissing')), result.backup || configPath);
          }
          await refresh();
          // A successful import writes a fresh backup; show it in the cleanup list.
          await refreshBackups(false).catch(() => {});
        } catch (error) {
          report('error', interpolate(t('applyFailed'), { reason: error.message }));
        } finally {
          setBusy(false);
        }
      }, [t, report, refresh, refreshBackups, call, providers, selectedModels]);

      // Load the provider list and the last run once; poll only while a run is in progress, one loop at a time.
      useEffect(() => {
        refresh().catch((error) => report('load', interpolate(t('loadFailed'), { reason: error.message })));
        // Backups are independent of a probe: load them once for the cleanup list.
        refreshBackups(true).catch(() => setBackupError(true));
      }, [refresh, refreshBackups, report, t]);
      useEffect(() => {
        if (!running) return;
        let disposed = false;
        let timer = null;
        const tick = async () => {
          let again = true;
          try {
            const current = await refresh();
            again = !!(current && current.state === 'running');
          } catch (error) {
            if (!disposed) report('load', interpolate(t('loadFailed'), { reason: error.message }));
          }
          // Keep retrying while the run is in progress; a failed poll must not freeze the panel.
          if (!disposed && again) timer = setTimeout(tick, POLL_MS);
        };
        timer = setTimeout(tick, POLL_MS);
        return () => { disposed = true; if (timer) clearTimeout(timer); };
      }, [running, refresh, report, t]);

      // "Write automatically": once per finished run, when there is something to write.
      const runId = run ? run.id : null;
      const hasChanges = run ? run.models.some((m) => m.status === 'done' && m.changed) : false;
      useEffect(() => {
        if (!run || running || !autoApply || autoApplied.current === run.id || !hasChanges) return;
        autoApplied.current = run.id;
        void apply(undefined, true);
      }, [runId, running, autoApply, hasChanges, apply]);

      /** Reveal the profile configuration file in the operating system's file manager. */
      const revealFolder = async () => {
        try {
          const response = await call('reveal');
          if (!response.ok) {
            const code = response.error.code;
            const text = t(`reasons.${code}`);
            report('error', text && text !== `reasons.${code}` ? text : response.error.message);
          }
        } catch (error) {
          report('error', interpolate(t('loadFailed'), { reason: error.message }));
        }
      };

      /** Forget the last run so the page returns to its "not probed" state. */
      const clearResults = async () => {
        if (!window.confirm(t('clearConfirm'))) return;
        setBusy(true);
        try {
          const response = await call('reset');
          if (!response.ok) {
            const code = response.error.code;
            const text = t(`reasons.${code}`);
            report('error', text && text !== `reasons.${code}` ? text : response.error.message);
          } else {
            setRun(null);
            setChecked({});
            setMessage(null);
          }
          await refresh();
        } catch (error) {
          report('error', interpolate(t('loadFailed'), { reason: error.message }));
        } finally {
          setBusy(false);
        }
      };

      const start = async () => {
        if (!selected.size) { report('warn', t('pickNone')); return; }
        const byProvider = new Map();
        for (const key of selected) {
          const [provider, model] = splitModelKey(key);
          if (!byProvider.has(provider)) byProvider.set(provider, []);
          byProvider.get(provider).push(model);
        }
        const selection = [...byProvider].map(([provider, models]) => ({ provider, models }));
        // Auto-import skips reviewing the results; a selection spanning several
        // keys names each key and its model count before anything is probed.
        if (autoApply && selection.length > 1) {
          const names = new Map(providers.map((provider) => [provider.key, provider.displayName || provider.key]));
          const detail = selection.map((item) => (names.get(item.provider) || item.provider) + ' ' + item.models.length).join(' · ');
          if (!window.confirm(interpolate(t('startConfirmMulti'), { count: selected.size, detail }))) return;
        }
        const pending = run && run.models.some((m) => m.status === 'done' && m.changed);
        if (pending && !window.confirm(t('restartConfirm'))) return;
        setBusy(true);
        setMessage(null);
        try {
          const response = await call('start', selection);
          if (!response.ok) {
            const code = response.error.code;
            const text = t(`reasons.${code}`);
            report('error', text && text !== `reasons.${code}` ? text : response.error.message);
          } else {
            setRun(response.value);
            setChecked({});
          }
        } catch (error) {
          report('error', interpolate(t('loadFailed'), { reason: error.message }));
        } finally {
          setBusy(false);
        }
      };

      /** Ask the Host to stop the running probe; finished models keep their results. */
      const stop = async () => {
        if (!running || stopping) return;
        setStopRequested(true);
        try {
          const response = await call('cancel');
          if (!response.ok) {
            setStopRequested(false);
            const code = response.error.code;
            const text = t(`reasons.${code}`);
            report('error', text && text !== `reasons.${code}` ? text : response.error.message);
          } else if (!response.value.cancelled) {
            // The run finished between the click and the call.
            setStopRequested(false);
          }
          await refresh();
        } catch (error) {
          setStopRequested(false);
          report('error', interpolate(t('loadFailed'), { reason: error.message }));
        }
      };

      /** Toggle one backup in the cleanup selection. */
      const toggleBackup = (name, checked) => {
        setBackupSelection((prev) => {
          const next = new Set(prev);
          if (checked) next.add(name); else next.delete(name);
          return next;
        });
      };

      /** Open or close the backup list, reloading it each time it opens. */
      const openBackups = async () => {
        const next = !backupOpen;
        setBackupOpen(next);
        setBackupConfirm(null);
        if (!next) return;
        try {
          await refreshBackups(backupSelection.size === 0);
        } catch (error) {
          setBackupError(true);
          report('error', interpolate(t('loadFailed'), { reason: error.message }));
        }
      };

      /** Ask for confirmation with the exact file names before deleting anything. */
      const askCleanup = () => {
        if (!backups) return;
        const names = backups.items.filter((item) => backupSelection.has(item.name)).map((item) => item.name);
        if (!names.length) { report('warn', t('backupPickOne')); return; }
        setBackupConfirm(names);
      };

      const runCleanup = async () => {
        const names = backupConfirm;
        if (!names || !names.length) return;
        setBackupBusy(true);
        try {
          const response = await call('cleanupBackups', names);
          if (!response.ok) {
            report('error', reasonText(t, response.error.code, response.error.message));
          } else {
            const { deleted, failed: refused } = response.value;
            setBackupConfirm(null);
            await refreshBackups(true).catch(() => {});
            if (refused.length) {
              report('warn', interpolate(t('backupFailed'), {
                count: refused.length,
                detail: refused.map((item) => item.name).join('、'),
              }));
            } else {
              report('ok', interpolate(t('backupDeleted'), { count: deleted.length }));
            }
          }
        } catch (error) {
          report('error', interpolate(t('loadFailed'), { reason: error.message }));
        } finally {
          setBackupBusy(false);
        }
      };

      const failed = models.filter((m) => m.status === 'failed').length;
      const cancelledCount = models.filter((m) => m.status === 'cancelled').length;
      const backupItems = backups ? backups.items : [];
      const selectedBackupCount = backupSelection.size;
      const progress = run && run.total ? Math.round((run.done / run.total) * 100) : 0;
      let summary = null;
      if (run && !running) {
        if (!models.length) summary = ['warn', t('noProviders')];
        else if (run.state === 'cancelled' || cancelledCount) summary = ['warn', interpolate(t('cancelledSummary'), { done: run.done, total: run.total })];
        else if (run.notice === 'gateway-does-not-validate-effort') summary = ['warn', t('gatewayNoValidate')];
        else if (!models.some((m) => m.status === 'done')) summary = ['warn', t('noneSucceeded')];
        else if (failed) summary = ['warn', interpolate(t('someFailed'), { count: failed })];
        else if (!changed.length) summary = ['ok', t('allGood')];
      }
      // Rows are grouped by route; the groups follow the configuration order so
      // each key’s models stay together however the selection was made.
      const routeOrder = (key) => {
        const index = providers.findIndex((provider) => provider.key === key);
        return index < 0 ? Number.MAX_SAFE_INTEGER : index;
      };
      const groups = Object.entries(groupByProvider(models)).sort((left, right) => routeOrder(left[0]) - routeOrder(right[0]));
      const table = !run ? h('div', { className: 'mcp-notice' }, t('idle'))
        : !models.length ? null
          : h('div', null,
            h('div', { className: 'mcp-scroll' }, h('table', { className: 'mcp-table' },
              h('thead', null, h('tr', null,
                h('th', { scope: 'col' }, t('model')), h('th', { scope: 'col' }, t('vision')), h('th', { scope: 'col' }, t('levels')),
                h('th', { scope: 'col', title: t('capacityContextTitle') }, t('capacityContext')),
                h('th', { scope: 'col', title: t('capacityOutputTitle') }, t('capacityOutput')),
                h('th', { scope: 'col' }, t('import')))),
              h('tbody', null, groups.flatMap(([provider, rows]) => [
                h('tr', { key: `group-${provider}`, className: 'mcp-group' },
                  h('td', { colSpan: 6, className: 'mcp-group-cell' }, `${rows[0].providerName || provider} · ${rows.length} ${t('modelsUnit')}`)),
                ...rows.map((row, index) => h(ModelRow, {
                  key: `${provider}:${index}`, t, row,
                  checked: checked[modelKey(row)] !== false,
                  onToggle: (value) => setChecked((prev) => ({ ...prev, [modelKey(row)]: value })),
                  onApply: (r) => apply(r, true), busy, running, autoApply,
                })),
              ])))),
            h('div', { className: 'mcp-legend' },
              h('span', { className: 'mcp-legend-item' }, h('span', { className: 'mcp-chip mcp-on' }, 'high'), t('legendAccepted')),
              h('span', { className: 'mcp-legend-item' }, h('span', { className: 'mcp-chip mcp-off' }, 'medium'), t('legendRejected')),
              h('span', { className: 'mcp-legend-item' }, h('span', { className: 'mcp-chip mcp-maybe' }, 'low?'), t('legendUnknown'))));
      // Cleanup never guesses: the list shows every candidate, and deletion only
      // follows a confirmation block that repeats the exact file names.
      const backupSection = h('div', { className: 'mcp-backups' },
        h('div', { className: 'mcp-backup-head' },
          h('span', null, backups
            ? interpolate(t('backupTitle'), { count: backups.total, size: formatBytes(backups.totalBytes) })
            : t(backupError ? 'backupUnavailable' : 'backupLoading')),
          h('button', { type: 'button', className: 'mcp-btn-link', disabled: backupBusy || backupError, onClick: openBackups },
            backupOpen ? t('backupHide') : t('backupManage'))),
        backupOpen && backups
          ? (backupConfirm
            ? h('div', { className: 'mcp-notice mcp-notice-warn mcp-backup-confirm' },
              h('div', null, interpolate(t('backupConfirmTitle'), { count: backupConfirm.length })),
              h('ul', { className: 'mcp-backup-confirm-list' }, backupItems
                .filter((item) => backupConfirm.includes(item.name))
                .map((item) => h('li', { key: item.name },
                  h('code', { className: 'mcp-backup-name' }, item.name),
                  h('span', { className: 'mcp-pick-dim' }, ` · ${formatBytes(item.size)} · ${formatTime(item.created || item.mtime)}`)))),
              h('div', { className: 'mcp-actions' },
                h('button', { type: 'button', className: 'mcp-btn mcp-btn-stop', disabled: backupBusy, onClick: runCleanup }, t('backupConfirmDelete')),
                h('button', { type: 'button', className: 'mcp-btn', disabled: backupBusy, onClick: () => setBackupConfirm(null) }, t('backupCancel'))),
              h('div', { className: 'mcp-detail' }, t('backupConfirmHint')))
            : backupItems.length === 0
              ? h('div', { className: 'mcp-detail' }, t('backupNone'))
              : h('div', null,
                h('div', { className: 'mcp-backup-list' }, backupItems.map((item, index) => h('label', { key: item.name, className: 'mcp-backup-item' },
                  h('input', {
                    type: 'checkbox',
                    checked: backupSelection.has(item.name),
                    disabled: backupBusy,
                    onChange: (event) => toggleBackup(item.name, event.target.checked),
                  }),
                  h('code', { className: 'mcp-backup-name' }, item.name),
                  h('span', { className: 'mcp-pick-dim' }, ` · ${formatBytes(item.size)} · ${formatTime(item.created || item.mtime)}`),
                  index === 0 ? h('span', { className: 'mcp-tag' }, t('backupNewest')) : null))),
                h('div', { className: 'mcp-actions' },
                  h('button', { type: 'button', className: 'mcp-btn-link', disabled: backupBusy, onClick: () => setBackupSelection(new Set(backupItems.map((item) => item.name))) }, t('pickAll')),
                  ' · ',
                  h('button', { type: 'button', className: 'mcp-btn-link', disabled: backupBusy || !selectedBackupCount, onClick: () => setBackupSelection(new Set()) }, t('pickClear')),
                  h('button', { type: 'button', className: 'mcp-btn mcp-btn-stop', disabled: backupBusy || !selectedBackupCount, onClick: askCleanup }, interpolate(t('backupDelete'), { count: selectedBackupCount }))),
                h('div', { className: 'mcp-detail' }, t('backupKeepHint'))))
          : null);
      return h('section', { className: 'mcp-root', 'aria-live': 'polite' },
        h('style', { id: 'mcp-style' }, css),
        h('div', { className: 'mcp-head' },
          h('div', null,
            h('div', { className: 'mcp-title' }, t('title'), h('span', { className: 'mcp-build' }, BUILD)),
            h('div', { className: 'mcp-desc' }, t('description')),
            // The profile whose configuration this plugin writes is part of the
            // panel itself, so it is visible before, during and after a probe.
            h('div', { className: 'mcp-path' },
              h('code', { className: 'mcp-path-text' }, configPath
                ? interpolate(t('configPathLabel'), { path: configPath })
                : t(configChecked ? 'configPathUnknown' : 'configPathLoading')),
              configPath ? h('button', { type: 'button', className: 'mcp-btn mcp-path-open', onClick: revealFolder }, t('openFolder')) : null))),
        backupSection,
        providersError ? h('div', { className: 'mcp-notice mcp-notice-warn' },
          reasonText(t, providersError.code, providersError.message)) : null,
        h(ProviderPicker, { t, providers, selected, onChange: (next) => { touched.current = true; setSelected(next); }, disabled: busy || running }),
        h('div', { className: 'mcp-actions' },
          running ? h('span', { className: 'mcp-dim' }, interpolate(t('probing'), { done: run.done, total: run.total })) : null,
          running ? h('div', { className: 'mcp-progress', role: 'progressbar', 'aria-valuenow': progress, 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i', { style: { width: `${progress}%` } })) : null,
          h('button', { type: 'button', className: `mcp-btn${changed.length ? '' : ' mcp-btn-primary'}`, disabled: busy || running || !selected.size, onClick: start },
            run ? t('restart') : interpolate(t('startCount'), { count: selected.size })),
          running ? h('button', { type: 'button', className: 'mcp-btn mcp-btn-stop', disabled: busy || stopping, onClick: stop },
            stopping ? t('stopping') : t('stop')) : null,
          h('button', { type: 'button', className: 'mcp-btn', disabled: busy || running || !run, onClick: clearResults }, t('clearResults')),
          changed.length ? h('span', { className: 'mcp-pick-dim' },
            h('button', { type: 'button', className: 'mcp-btn-link', disabled: busy || running, onClick: () => setChecked(Object.fromEntries(changed.map((m) => [modelKey(m), true]))) }, t('pickAll')),
            ' · ',
            h('button', { type: 'button', className: 'mcp-btn-link', disabled: busy || running, onClick: () => setChecked({}) }, t('pickClear'))) : null,
          h('button', { type: 'button', className: 'mcp-btn mcp-btn-primary', disabled: busy || running || !selectedModels.length || autoApply, title: autoApply ? t('autoApplyTitle') : t('applyTitle'), onClick: () => apply() }, interpolate(t('applyCount'), { count: selectedModels.length })),
          h('label', { className: 'mcp-check', title: t('autoApplyTitle') },
            h('input', { type: 'checkbox', checked: autoApply, disabled: busy, onChange: (event) => setAutoApply(event.target.checked) }),
            t('autoApply'))),
        summary ? h('div', { className: `mcp-notice mcp-notice-${summary[0]}` }, summary[1]) : null,
        message ? h('div', { className: `mcp-notice mcp-notice-${message.kind}`, role: message.kind === 'load' ? 'alert' : undefined },
          h('div', null, message.text),
          message.path ? h('div', { className: 'mcp-path' },
            h('code', { className: 'mcp-path-text' }, message.path),
            h('button', { type: 'button', className: 'mcp-btn mcp-path-open', onClick: revealFolder }, t('openFolder'))) : null) : null,
        table);
    }

    return {
      inject: ['slots', 'locale', 'remote'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'model-capability-probe: dictionaries');
        const t = (key, params) => {
          const text = ctx.locale.bind(NS)(key);
          const resolved = typeof text === 'string' && text ? text : key;
          return params ? interpolate(resolved, params) : resolved;
        };
        // Mount the Host service's endpoints on the API gateway. The namespace
        // `remote.modelCapabilityProbe` is created by our own mount (a plugin
        // cannot inject a service it provides itself), so it is read with
        // `ctx.get()` after the mount settles.
        const mounted = ctx.remote.$mount(CONTRIBUTION);
        const call = async (method, ...args) => {
          await mounted;
          const namespace = ctx.get('remote.modelCapabilityProbe');
          if (!namespace || typeof namespace[method] !== 'function') {
            throw new Error(`Remote namespace modelCapabilityProbe/${method} is unavailable`);
          }
          return namespace[method](...args);
        };
        const Connected = () => {
          const [, bump] = useState(0);
          useEffect(() => ctx.locale.subscribe(() => bump((n) => n + 1)), []);
          return h(Panel, { t, call });
        };
        // A page of its own in the Plugins area, beside Installed and Discover.
        ctx.slots.inject('plugins.tab', () => ctx.slots.register({
          name: 'plugins.tab',
          id: 'model-capability-probe',
          order: 20,
          label: () => t('title'),
        }, Connected));
      },
    };
  },
});
