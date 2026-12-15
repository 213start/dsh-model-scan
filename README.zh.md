# dsh-model-scan

[English](README.md) | 中文

一个 DSH 插件：扫描 `llm-pi-ai` 提供方路由下的模型，实测其真实能力——是否支持图片输入、网关接受哪些思考档位——并写回 DSH 的模型配置。

## 功能

- 列出每个提供方路由及其模型。勾选某个 key 后，右侧会单独列出该 key 下的模型，可逐个取消勾选。
- 对每个被勾选的模型发送若干条极短请求（一条简短提示、输出上限设得很低、不调用工具），与 pi-ai 对同一路由发出的请求保持一致：
  1. 先发送一次基线文本请求，确认路由可用，并观察模型默认是否思考；
  2. 再发送一次图片请求，确认是否接受图片输入，以及模型是否真的读到图片；
  3. 在支持档位的协议上，为每个思考档位（`minimal`、`low`、`medium`、`high`、`xhigh`、`max`）各发送一次请求；
  4. 发送一个非法的档位值，确认网关是否真正校验档位；
  5. 尝试几种 `off` 写法，只保留真正能停止思考的一种。
- 结果按 key 和模型分组展示；每个模型都有独立的勾选框，可只导入需要的模型。开启「自动导入」后，检测结束时自动写入勾选的模型。
- 检测过程中可随时停止：已完成的模型保留结果，进行中的请求立即中断，排队中的模型标记为「已取消」；被取消的模型不会写入配置。
- 面板顶部始终显示当前 profile 的 `cordis.patch.yml` 路径（附「打开所在目录」），并列出该配置的 `cordis.patch.yml.before-*` 备份；清理前会显示确认框，逐条列出待删除的文件名。最新一份备份默认保留，作为回滚点；当前生效的 `cordis.patch.yml` 不会出现在列表中，也不会被删除。
- 通过配置编辑器写入 `input` 和 `reasoningEfforts`，写入前先备份 `cordis.patch.yml`；若默认模型指向不再提供的档位，会自动调整到可用档位。

## 环境要求

- DSH `^0.3.0-rc.1`。
- 至少一个 `llm-pi-ai` 提供方路由，且包含 API Key 引用、接口地址和模型列表。
- 通过索引安装时，需要一个公开的 Git 仓库（或 Host 的 Git 凭据可访问的仓库）。本插件从 Git 分发。

## 安装

- **从插件索引安装：** 打开 **插件 › 发现**，安装索引中列出的版本（索引条目指向某个 Git commit）。
- **直接从 Git 安装：** 在 **插件 › 添加插件** 中填写 `git+https://<host>/<owner>/<repo>.git#<40 位十六进制 commit>`；如果插件位于子目录，请追加 `&path:/<目录>`。同一安装规格也可用于 `plugin_manager` 的 `install_bundle`。
- **本地开发：** 在 **插件 › 添加插件** 中选择本目录，或使用 `plugin_manager` 以链接方式安装该目录。

## 使用

1. 打开 **插件 › 模型能力检测**。
2. 勾选需要扫描的提供方 key，右侧会列出其模型；取消勾选即可跳过某个模型。
3. 点击「开始检测」。若未开启「自动导入」，可在结果表中勾选并手动导入；开启后，检测完成时会自动写入勾选的模型。
4. 检测过程中可随时点击「停止检测」；已完成的模型仍可导入。

## 请求与风险

- 插件使用各路由已配置的凭据，仅向所选模型的网关发送短请求。
- 读取 `@deepseek-ai/dsh-llm-pi-ai` 的 `providers` 字典，仅对导入的模型写入 `input` / `reasoningEfforts`。
- 每次导入前都会备份当前 profile 的 `cordis.patch.yml`，并可能将默认模型切换到其他可用档位。
- 关闭插件只会移除面板，已写入的模型配置保持不变。

## 文件

| 文件 | 作用 |
|---|---|
| `index.js` | Host 端：`modelCapabilityProbe` Remote 服务（`status`、`start`、`cancel`、`apply`、`reveal`、`reset`、`backups`、`cleanupBackups`） |
| `probe.js` | 面向四个 pi-ai 协议族的请求级探测 |
| `client.js` | 浏览器端：挂载 Remote 描述符，并渲染「插件」页中的标签页 |
| `locale/*.json`、`docs/`、`icon.svg` | Plugin Manager 展示元数据、功能图与图标 |

## Host 端与浏览器端的通信

Host 端是一个 `TypertRemoteService`，其公开方法通过 `@Remote` 暴露为端点；浏览器端用 `ctx.remote.$mount()` 挂载对应的描述符，并通过 `ctx.remote.modelCapabilityProbe.*` 调用，与 DSH 自带面板的做法一致。以本地目录链接方式安装时，插件目录没有 `node_modules`，因此 Host 端会从正在运行的 DSH 安装中加载 `@deepseek-ai/dsh-typert-protocol`，失败时回退到声明过的对等依赖（peer dependency）。

Host 端通过 `profileContext` 服务（`{ dir, patchPath }`）获取 profile 目录，而不是读取 `DSH_PROFILE_DIR`；后者只会注入给模型使用的 shell，Host 插件无法读取该变量。

## 从 Git 仓库发布

推送仓库并创建版本标签（tag）；索引生成器可识别 `v0.1.8`、`0.1.8` 和 `dsh-model-scan@0.1.8`，也会收录默认分支上的版本。记录完整的 40 位十六进制 commit SHA（`git rev-parse HEAD`）以及 Unix 秒格式的提交时间（`git log -1 --format=%ct`）。

将索引 JSON 和 `icon.svg` 的副本部署到任意静态托管服务，然后在 **发现 › 添加索引源** 中填写索引 URL：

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

把 `publishTimestamp` 改为实际提交时间；若插件位于子目录，请在 `source` 中添加 `"path": "<目录>"`。DSH 源码仓库中还提供了参考生成器：准备一个只包含仓库 URL（`https://…`）的文本文件，然后运行
`pnpm --filter @deepseek-ai/dsh-plugin-market-generator start --input plugins.txt --output site/index.json --title "Model tools"`。

最后，在公开仓库地址确定后，将 `repository`、`homepage` 和展示用的 `author` 补充到 `package.json`。`package.json` 中不要设置 `"private": true`，否则索引生成器会跳过该包。

## 许可证

MIT
