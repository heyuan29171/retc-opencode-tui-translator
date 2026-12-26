/** @jsxImportSource @opentui/solid */
import assert from "node:assert/strict"
import { testRender } from "@opentui/solid"
import { createStore } from "solid-js/store"
import plugin from "../src/tui-v2"

for (const width of [64, 100, 160]) {
  let slot: any, commands: any[], dispose: any
  let picked = 0, confirmed = 0, generated = 0
  const [state, setState] = createStore({value: ""})
  const context = {
    options: {},
    storage: { store: () => [state, async (fn: any) => {
      const draft = { ...state }
      fn(draft)
      setState(draft)
    }] },
    ui: {
      router: { current: () => ({type: "session",sessionID:"demo"}) },
      toast: { show() {} },
      dialog: {
        async select(input: any) { picked++; return input.options[0].value },
        async confirm() { confirmed++; return true },
        async alert() {},
      },
      slot: (value: any) => { slot = value; return () => {} },
    },
    keymap: { layer(fn: any) { commands = fn().commands } },
    data: {
      session: { message: { list: () => [{type:"assistant", content:[{type:"reasoning",text:"Check a sample file."}]}] } },
      location: { model: { list: () => [{providerID:"demo",id:"local",name:"Local",enabled:true}] } },
    },
    client: {experimental:{generate:{text: async () => {generated++; return {text:"检查示例文件。"} }}}},
  }
  const frame = await testRender(() => {
    dispose = plugin.setup(context as any)
    return <box width={Math.min(40, width)}>{slot.render({sessionID:"demo"})}</box>
  }, {width, height:12})
  try {
    await frame.flush()
    assert.match(frame.captureCharFrame(), /思考译文/)
    await frame.mockMouse.click(2, 0)
    await frame.flush()
    assert.equal(picked,1)
    assert.equal(generated,0)
    assert.match(frame.captureCharFrame(), /demo\/local/)
    await commands!.find(cmd => cmd.slash.name === "retc").run()
    await frame.flush()
    assert.equal(confirmed,1)
    assert.equal(generated,1)
    const text = frame.captureCharFrame()
    assert.match(text,/检查示例文件/)
    process.stdout.write("PASS " + width + " columns\n" + text.trim() + "\n")
  } finally {
    dispose?.()
    await frame.dispose()
  }
}
