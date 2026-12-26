# RETC · OpenCode 终端翻译

RETC 在终端侧栏显示简体中文译文，只处理 OpenCode 提供的 `reasoning` 文本。桌面应用请看 [RETC GUI](https://github.com/heyuan29171/retc-opencode-reasoning-translator)。

## 选择入口

| 宿主 | 配置 | 入口 |
| --- | --- | --- |
| OpenCode 2.6.7 | `cli.json` 的 `plugins` 数组 | 解压目录。包的 `./tui` 指向 `src/tui-v2.tsx` |
| OpenCode 2.3.0 | 对应版本的终端配置 | 同一个 2.x 入口，已做类型检查 |
| OpenCode 1.19.0 | `tui.json` 的 `plugin` 数组 | `src/tui.tsx` 文件，另保留 `./tui-v1` 导出 |

## 安装到 OpenCode 2.6.7

1. 从 [Releases](https://github.com/heyuan29171/retc-opencode-tui-translator/releases) 下载 `retc-tui.zip`，将它解压到固定目录。目录中应有 `package.json` 和 `src`。
2. 编辑 `~/.config/opencode/cli.json`。如已设置 `XDG_CONFIG_HOME`，请改用该目录下的 `opencode/cli.json`。保留已有插件，把下例中的目录换成本机路径。只添加一次。
3. 重启终端客户端，输入 `/retc` 查看命令建议。在 Windows 2.6.7 的终端提示框中已验证三个命令均可见。

```json
{
  "plugins": ["D:/tools/retc-tui"]
}
```

1.19 用户请在原来的 `tui.json` 中指定旧入口文件。

```json
{
  "plugin": ["D:/tools/retc-tui/src/tui.tsx"]
}
```

两个入口的插件 ID 都是 `retc`，请勿同时启用。可查阅[官方终端配置说明](https://opencode.ai/docs/cli/config/)。

## 操作与数据去向

1. 输入 `/retc-model`，选择获准处理项目内容的模型。插件会保存选择。
2. 打开会话后输入 `/retc`。首次使用若先弹出模型选择框，选好后再次输入命令。
3. 输入 `/retc-stop` 取消请求。已发给模型的文本无法撤回。服务商可能按请求收费。

2.x 会先显示模型和字符数。确认后，插件只发送确认时选定的思考段。若确认期间换了会话、换了段落或停用了模型，插件会放弃本次请求。侧栏展示译文末尾，再次翻译相同内容时会从内存打开完整译文。换会话、换模型或执行停止命令会清空这份缓存。

1.19 的手动命令会发送当前思考段及此段后续增量，每个分片可附带最多 240 个字符的同段前文。插件只在显式设置 `auto: true` 后自动翻译。请求使用提供方的环境变量或本机 OpenCode 凭据，支持 HTTPS 和本机回环 HTTP。

## 本地检查

在仓库目录运行以下命令。推荐 Node.js 26.4 或更高版本，渲染测试还需要 Bun 1.3.14 或更高版本。

```sh
npm ci --ignore-scripts --legacy-peer-deps
npm test
npm run typecheck
npm run test:render
```

离线测试覆盖手动确认、超时与取消、模型切换、会话隔离、缓存复用、分片和尾帧。OpenTUI 渲染器在 64、100、160 列检查标题、模型选择和译文。Windows 2.6.7 实机测试从解压目录加载插件，并通过命令打开了模型选择框。翻译调用使用模拟数据，未使用真实密钥或付费模型。

## License

MIT
