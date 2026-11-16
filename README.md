# retc TUI 副产物（未验证）

> **这是 [retc 主项目](https://github.com/heyuan29171/retc-opencode-reasoning-translator) 拆出来的 TUI 部分，属于副产物（byproduct），没有经过完整验证，不建议作为主方案使用。**
>
> - 主项目地址：https://github.com/heyuan29171/retc-opencode-reasoning-translator
> - 主项目方向是 **OpenCode Desktop GUI**；这个仓库只是把早期做过的终端版单独留档。

## 验证到什么程度

- 在 OpenCode **1.19.0** 下，插件能被加载，`setup` 执行、右侧栏 slot 注册成功（用隐藏 TUI 实例确认，stderr 无报错）
- 翻译链路（provider → SSE → 中文）单独跑通过
- **没有验证的部分**：右侧栏在真实 TUI 里的实际渲染效果、点击模型选择弹窗的交互、不同终端宽度下的表现，都没有截图确认

所以：能装、大概率能用，但“侧栏长什么样”我没亲眼看过。

## 适配的是什么界面

- **OpenCode 终端 TUI**：在 PowerShell / Windows Terminal 里敲 `opencode` 打开的那个字符界面
- 用的是 OpenCode **1.19.x 的 v1 TUI 插件 API**：`tui.json` 里的 `plugin`、`@opencode-ai/plugin/tui`、`sidebar_content` slot
- **不适用于 OpenCode Desktop（Electron 窗口版）**；Desktop 需要 v2.2.0+ 的 `./gui-experimental` 插件

## 安装

```powershell
git clone https://github.com/heyuan29171/retc-opencode-tui-translator.git D:\code\program\retc-opencode-tui-translator
```

在 `~/.config/opencode/tui.json`：

```json
{
  "plugin": ["D:/code/program/retc-opencode-tui-translator/src/tui.tsx"]
}
```

重启终端里的 `opencode`，会话右侧栏会出现「思考译文」，点击标题可弹出模型选择框（所有已配置模型，按 provider 分组），也可用 `/retc-model`。

翻译默认跟随当前会话模型，选择结果存在 TUI KV 的 `retc.model`。

## 注意

- 只翻译 `type: "reasoning"` 的 part，不改会话内容
- 翻译走你已配置的 OpenAI 兼容 provider（opencode-go / opencode / deepseek / zhipuai / ollama 等）
- 后台子 agent 的思考不会翻译（只处理当前打开的会话）

## 排错

设置 `RETC_DEBUG=1` 后重启，日志写到 `%TEMP%\retc.log`。

## License

MIT
