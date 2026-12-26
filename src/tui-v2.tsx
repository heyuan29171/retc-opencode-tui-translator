/** @jsxImportSource @opentui/solid */
import type { Plugin } from "@opencode/plugin/tui"
import { createEffect, createSignal } from "solid-js"
import { compact, displayText, latest, renderPrompt } from "./shared"

type Result = { session: string; model: string; body: string }

const plugin: Plugin.Definition = {
  id: "retc",
  setup(ctx) {
    if (ctx.options.enabled === false) return
    const [settings, update] = ctx.storage.store("retc-model", { initial: { value: "" } })
    const [view, show] = createSignal<Result>()
    let running: AbortController | undefined
    let previous: { session: string; model: string; source: string; body: string } | undefined
    let disposed = false
    let generation = 0
    const sessionID = () => {
      const route = ctx.ui.router.current()
      return route.type === "session" ? route.sessionID : undefined
    }
    function clear() {
      generation++
      running?.abort()
      running = undefined
      previous = undefined
      show(undefined)
    }
    createEffect(() => {
      sessionID()
      void settings.value
      clear()
    })
    const models = () => (ctx.data.location.model.list(ctx.location) || [])
      .filter(m => m.enabled)
      .map(m => ({ title: m.name, value: m.providerID + "/" + m.id,
        category: m.providerID, description: m.id, ref: { providerID: m.providerID, id: m.id } }))
    const warn = (message: string) => ctx.ui.toast.show({ message, variant: "warning" })
    async function pick() {
      if (!models().length) {
        try { await ctx.data.location.model.sync(ctx.location) }
        catch { warn("模型列表读取失败"); return }
      }
      const options = models()
      if (!options.length) { warn("请先在 OpenCode 中启用模型"); return }
      const value = await ctx.ui.dialog.select({ title: "选择翻译模型", current: settings.value, options })
      if (disposed || !value || !options.some(m => m.value === value)) return
      clear()
      try { await update(draft => { draft.value = value }) }
      catch { warn("模型选择未保存") }
    }
    async function translate() {
      const session = sessionID()
      if (!session) { warn("请先打开一个会话"); return }
      const choice = models().find(m => m.value === settings.value)
      if (!choice) { await pick(); return }
      if (running) { warn("正在翻译，可用 /retc-stop 取消"); return }
      const source = latest(ctx.data.session.message.list(session))
      if (!source) { warn("本轮还没有可翻译的思考文本"); return }
      const model = choice.value
      if (previous?.session === session && previous.model === model && previous.source === source) {
        show({ session, model, body: previous.body })
        await ctx.ui.dialog.alert({ title: model, message: previous.body })
        return
      }
      const turn = ++generation
      const ok = await ctx.ui.dialog.confirm({
        title: "确认翻译",
        message: "将当前会话最新一段思考文本（" + source.length + " 字符）发送给 " + model +
          "。内容可能含有项目资料，请确认可交给该模型处理。",
      })
      if (!ok || disposed || turn !== generation || sessionID() !== session || settings.value !== model) return
      const now = models().find(m => m.value === model)
      if (!now) { warn("\u6a21\u578b\u5df2\u505c\u7528\uff0c\u8bf7\u91cd\u65b0\u9009\u62e9"); return }
      // Never send an obsolete turn if the user moved on while the dialog was open.
      if (!latest(ctx.data.session.message.list(session)).startsWith(source)) {
        warn("\u5185\u5bb9\u5df2\u66f4\u65b0\uff0c\u8bf7\u91cd\u65b0\u53d1\u8d77\u7ffb\u8bd1")
        return
      }
      const controller = new AbortController()
      running = controller
      const timeout = setTimeout(() => controller.abort(), 45000)
      const current = () => !disposed && turn === generation && sessionID() === session && settings.value === model
      show({ session, model, body: "翻译中…" })
      try {
        const response = await ctx.client.experimental.generate.text(
          { model: choice.ref, prompt: renderPrompt(source) },
          { signal: controller.signal },
        )
        if (!current()) return
        const body = displayText(response.text || "").trim()
        if (!body || controller.signal.aborted) throw new Error("No translation")
        previous = { session, model, source, body }
        show({ session, model, body })
        if ((process.stdout.columns || 100) < 100) {
          await ctx.ui.dialog.alert({ title: model, message: body })
        }
      } catch {
        if (!current()) return
        const body = controller.signal.aborted ? "翻译超时" : "翻译失败，请检查模型或额度"
        show({ session, model, body })
        warn(body)
      } finally {
        clearTimeout(timeout)
        if (running === controller) running = undefined
      }
    }
    // Base mode is inactive while the user types a slash command on OpenCode 2.6.
    ctx.keymap.layer(() => ({ mode: "global", commands: [
      { id: "retc.model", title: "Retc: 选择翻译模型", palette: true, slash: { name: "retc-model" }, run: pick },
      { id: "retc.translate", title: "Retc: 翻译最新一段", palette: true, slash: { name: "retc" }, run: translate },
      { id: "retc.stop", title: "Retc: 取消并清空译文", palette: true, slash: { name: "retc-stop" }, run: clear },
    ] }))
    const release = ctx.ui.slot({
      append: "sidebar.content",
      render(input) {
        const active = () => view()?.session === input.sessionID ? view() : undefined
        return (
          <box width="100%" flexDirection="column" paddingBottom={1}>
            <text onMouseUp={() => void pick()}>思考译文 · {active()?.model || settings.value || "选择模型"} ▾</text>
            <text onMouseUp={() => void translate()}>{compact(active()?.body || "/retc 翻译最新一段")}</text>
          </box>
        )
      },
    })
    return () => { disposed = true; clear(); release() }
  },
}
export default plugin
