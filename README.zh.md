# dsh-model-scan

[English](README.md) | 中文

一个 DSH 插件：扫描 `llm-pi-ai` 提供方路由下的模型，实测它们的真实能力——是否支持图片输入、网关接受哪些思考档位——并写回 DSH 的模型配置。

## 功能

- 列出每个提供方路由及其模型。勾选一个 key 后，右侧单独一栏列出该 key 的模型，可逐个取消勾选。
- 对每个被勾选的模型发送几条极短请求（一句短提示、很小的输出上限、不调用工具），与 pi-ai 对该路由的请求一致：
  1. 基线文本回合，确认路由可用，以及模型默认是否思考；
  2. 图片回合，确认是否接受图片输入（以及模型是否真的看到图片）；
  3. 在支持档位的协议上，对每个思考档位（`minimal`、`low`、`medium`、`high`、`xhigh`、`max`）各发一次；
  4. 一个非法档位值，确认网关是否真的校验档位；
  5. 若干 `off` 写法，只保留真正能停止思考的一个。
- 结果按 key、按模型展示；每个模型单独勾选，只导入想要的。开启「自动导入」后，检测结束时写入勾选的模型。
- 检测过程中可随时停止：已完成的模型保留结果，进行中的请求被中断，排队中的模型标记为已取消；已取消的模型不会写入。
- 面板顶部常驻显示 profile 的 `cordis.patch.yml` 路径（带「打开所在目录」），并列出它的 `cordis.patch.yml.before-*` 备份；清理前会在确认块中逐条列出文件名，最新一份默认保留作回滚点，当前生效的 `cordis.patch.yml` 永远不会被列出或删除。
- 通过配置编辑器写入 `input` 和 `reasoningEfforts`，写入前先备份 `cordis.patch.yml`；默认模型若指向不再提供的档位，会自动改到可用档位。

## 环境要求

- DSH `^0.3.0-rc.1`。
- 至少一个 `llm-pi-ai` 提供方路由，带 API Key 引用、接口地址和模型列表。
- 从索引安装时，需要一个公开 Git 仓库（或 Host 的 Git 凭据可读取的仓库）。本包从 Git 分发。

## 安装

- **从插件索引：** 打开 **插件 › 发现**，安装列出的版本（索引条目指向一个 Git commit）。
- **直接从 Git：** 在 **插件 › 添加插件** 中填 `git+https://<host>/<owner>/<repo>.git#<40位commit>`；如果包在子目录，追加 `&path:/<目录>`。同样的 spec 也可用于 `plugin_manager` 的 `install_bundle`。
- **本地开发：** 在 **插件 › 添加插件** 选择本目录，或用 `plugin_manager` 安装该链接目录。

## 使用

1. 打开 **插件 › 模型能力检测**。
2. 勾选要扫描的提供方 key；右侧会列出它们的模型，取消勾选要跳过的模型。
3. 点「开始检测」。不勾「自动导入」时，可在结果表里勾选并导入；勾上则在检测完成后写入勾选的模型。
4. 「停止检测」可随时结束运行；已完成的模型仍可导入。

## 请求与风险

- 插件使用各路由已配置的凭据，只向所选模型的网关发送短请求。
- 读取 `@deepseek-ai/dsh-llm-pi-ai` 的 `providers` 字典，仅对你导入的模型写入 `input` / `reasoningEfforts`。
- 每次导入前都会备份 profile 的 `cordis.patch.yml`，并可能把默认模型切换到另一个可用档位。
- 关闭插件会移除面板，已写入的模型配置保留。

## 文件

| 文件 | 作用 |
|---|---|
| `index.js` | Host 半：`modelCapabilityProbe` Remote 服务（`status`、`start`、`cancel`、`apply`、`reveal`、`reset`、`backups`、`cleanupBackups`） |
| `probe.js` | 四个 pi-ai 协议族的 wire 级探测 |
| `client.js` | 浏览器半：挂载 Remote 描述符并渲染「插件」页的标签页 |
| `locale/*.json`、`docs/`、`icon.svg` | Plugin Manager 展示元数据、功能图与图标 |

## Host 与浏览器通信

Host 半是 `TypertRemoteService`，公开方法用 `@Remote` 暴露为端点；浏览器半用 `ctx.remote.$mount()` 挂载它们的描述符，并通过 `ctx.remote.modelCapabilityProbe.*` 调用，和自带面板的方式一致。本地目录链接安装的 bundle 没有 `node_modules`，因此 Host 半从运行中的 DSH 安装加载 `@deepseek-ai/dsh-typert-protocol`，失败时回退到声明的 peer 依赖。

Host 通过 `profileContext` 服务（`{ dir, patchPath }`）找到 profile 目录，而不是 `DSH_PROFILE_DIR`：后者只会注入给模型调用的 shell，Host 插件读不到。

## 从 Git 仓库发布

推送仓库并给版本打 tag；索引生成器识别 `v0.1.8`、`0.1.8` 和 `dsh-model-scan@0.1.8`，也会列出默认分支上的版本。记录完整的 40 位 commit SHA（`git rev-parse HEAD`）和 Unix 秒格式的提交时间（`git log -1 --format=%ct`）。

把索引 JSON 和 `icon.svg` 的副本放到任意静态托管上，然后在 **发现 › 添加索引源** 里填入索引 URL：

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

把 `publishTimestamp` 换成提交时间；包在子目录时，在 `source` 里加上 `"path": "<目录>"`。DSH 检出里还带一个参考生成器：准备一个只含仓库 URL（`https://…`）的文本文件，然后运行
`pnpm --filter @deepseek-ai/dsh-plugin-market-generator start --input plugins.txt --output site/index.json --title "Model tools"`。

最后在公开仓库地址确定后，把 `repository`、`homepage` 和展示用的 `author` 补进 `package.json`。manifest 不要设 `"private": true`，否则生成器会跳过这个包。

## 许可证

MIT
