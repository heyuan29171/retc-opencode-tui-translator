// Run against fabricated messages only. No filesystem credentials or external requests.
const assert = require("node:assert/strict")
const test = require("node:test")
const ts = require("typescript")
const fs = require("node:fs")
const path = require("node:path")
const vm = require("node:vm")

function moduleFor(file, overrides = {}) {
  const source = fs.readFileSync(path.join(__dirname, "../src", file), "utf8")
  const { outputText, diagnostics } = ts.transpileModule(source, {
    fileName: file, reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  })
  assert.equal(diagnostics.length, 0)
  const exports = {}
  const modules = {
    "node:path": path, "node:os": { homedir: () => "", tmpdir: () => "" },
    "node:fs": { readFileSync() { throw Error("mock credentials unavailable") } },
    "node:crypto": require("node:crypto"),
    "@opentui/solid/jsx-runtime": { jsx: (_, props) => props, jsxs: (_, props) => props },
    "solid-js": { createSignal: x => [() => x, v => x = v], createEffect: fn => fn(), onCleanup() {} },
    "./shared": sharedModule,
    ...overrides.modules,
  }
  vm.runInNewContext(outputText, {
    exports, require(name) { assert.ok(name in modules, name); return modules[name] },
    process: { env: {}, stdout: { columns: 72 } },
    setTimeout, clearTimeout, URL, AbortSignal, AbortController, TextDecoder,
    fetch: overrides.fetch ?? (() => { throw Error("No network") }),
  })
  return exports
}
var sharedModule = moduleFor("shared.ts")
const ref = { providerID: "mock", modelID: "mock", apiUrl: "https://example.invalid" }

test("narrow and wide previews preserve Unicode and ignore previous user turns", () => {
  const pkg=JSON.parse(fs.readFileSync(path.join(__dirname, "../package.json"), "utf8"))
  assert.equal(pkg.exports["./tui"], "./src/tui-v2.tsx")
  assert.equal(pkg.exports["./tui-v1"], "./src/tui.tsx")
  assert.equal(sharedModule.displayText("one\u001b\u0000\ntwo"), "one  \ntwo")
  const { compact, latest } = sharedModule
  for (const [cols, count] of [[64,120],[100,360],[160,800]]) {
    assert.equal(Array.from(compact("🌐".repeat(1000), cols)).length, count + 2)
  }
  assert.equal(latest([{ type: "assistant", content: [{ type: "reasoning", text: "old" }] }, { type: "user" }]), "")
  assert.equal(latest([{type:"assistant",content:[{type:"text",text:"response"}]}]), "")
})
test("v1 SSE: UTF8 split in the middle, last line without newline, no reasoning frames", async () => {
  const data = new TextEncoder().encode('data: {"choices":[{"delta":{"reasoning_content":"ignored"}}]}\r\ndata: {"choices":[{"delta":{"content":"你好"}}]}')
  const stream = new ReadableStream({ start(c) {
    for (const byte of data) c.enqueue(Uint8Array.of(byte))
    c.close()
  } })
  const mod = moduleFor("translate.ts", { fetch: async () => new Response(stream, { headers: {"content-type":"text/event-stream"} }) })
  assert.equal(await mod.translate(ref, "hello", "", () => {}), "你好")
  assert.equal(mod.supported({...ref, apiUrl:"http://example.invalid"}), false)
  assert.equal(mod.supported({...ref, apiUrl:"http://127.0.0.1:11434/v1"}), true)
})
test("v1 JSON and HTTP errors never expose raw provider detail", async () => {
  const ok = moduleFor("translate.ts", { fetch: async () => Response.json({choices:[{message:{content:"译文"}}]}) })
  assert.equal(await ok.translate(ref, "source", "", () => {}), "译文")
  const bad = moduleFor("translate.ts", { fetch: async () => new Response("private detail", { status: 401 }) })
  await assert.rejects(bad.translate(ref, "source", "", () => {}), e => e.message === "HTTP 401")
})
test("v1 translate only after command, stop cancels in-flight translation", async () => {
  let event, commands, block, signal, dispose
  const mod = moduleFor("tui.tsx", { modules: {"./translate": {
    KV_KEY:"retc.model", supported:()=>true, translate:async (_, text, context, publish, s) => {
      signal=s
      await new Promise(r => s.addEventListener("abort",r))
      return "late"
    },
  }} })
  await mod.default.tui({
    kv:{get:()=>"mock/id"}, state:{provider:[{id:"mock",name:"mock",models:{id:{}}}]},
    event:{on:(_,cb)=>event=cb}, keymap:{registerLayer:x=>commands=x.commands},
    slots:{register:x=>block=x.slots.sidebar_content}, lifecycle:{onDispose:cb=>dispose=cb}, ui:{toast(){}},
  }, {})
  block({theme:{current:{}}},{session_id:"s"})
  const part = {sessionID:"s", id:"x", type:"reasoning", text:"mock",time:{end:1}}
  event({properties:{part}})
  assert.equal(signal,undefined)
  commands.find(c=>c.slashName==="retc").run()
  assert.equal(signal.aborted,false)
  commands.find(c=>c.slashName==="retc-stop").run()
  assert.equal(signal.aborted,true)
  dispose()
})
test("v2 choose, decline, confirm once, isolate cache, cancel, unmount", async () => {
  const mod = moduleFor("tui-v2.tsx")
  let commands, slot, calls=0, approved=false, active="x", stopped=false, source="sample"
  const settings={value:""}
  const dispose = mod.default.setup({
    options:{}, storage:{store:()=>[settings, async mutate=>mutate(settings)]},
    data:{location:{model:{list:()=>[{providerID:"local",id:"test",enabled:true,name:"demo"}]}},
      session:{message:{list:()=>[{type:"assistant",content:[{type:"reasoning",text:source}]}]}}},
    keymap:{layer:f=>{ assert.equal(f().mode, "global"); commands=f().commands }},
    ui:{router:{current:()=>({type:"session",sessionID:active})},toast:{show(){}},
      slot:claim=>{slot=claim;return ()=>stopped=true},
      dialog:{confirm:async()=>approved,select:async opts=>opts.options[0].value,alert:async()=>{}}},
    client:{experimental:{generate:{text:async ({model,prompt},{signal})=>{
      calls++
      assert.equal(model.id,"test")
      assert.ok(prompt.includes(source))
      if(source==="slow") await new Promise(r=>signal.addEventListener("abort",r))
      return {text:"session "+active}
    }}}},
  })
  const run = name => commands.find(c=>c.slash.name===name).run()
  assert.equal(slot.append,"sidebar.content")
  await run("retc-model")
  await run("retc")
  assert.equal(calls,0)
  approved=true
  await run("retc")
  await run("retc")
  assert.equal(calls,1)
  assert.ok(JSON.stringify(slot.render({sessionID:"x"})).includes("session x"))
  assert.ok(!JSON.stringify(slot.render({sessionID:"y"})).includes("session x"))
  active="y"
  await run("retc")
  assert.equal(calls,2)
  source="slow"
  const pending=run("retc")
  await new Promise(r=>setImmediate(r))
  run("retc-stop")
  await pending
  assert.ok(!JSON.stringify(slot.render({sessionID:"y"})).includes("session y"))
  dispose()
  assert.ok(stopped)
})

test("v2 confirmation binds to the visible turn and selected model", async () => {
  const plugin = moduleFor("tui-v2.tsx").default
  let commands, source = "first", enabled = true, prompt, calls = 0, confirm
  const dispose = plugin.setup({
    options:{}, storage:{store:()=>[{value:"local/test"},async()=>{}]},
    data:{location:{model:{list:()=>[{providerID:"local",id:"test",enabled,name:"demo"}]}},
      session:{message:{list:()=>[{type:"assistant",content:[{type:"reasoning",text:source}]}]}}},
    keymap:{layer:f=>{commands=f().commands}},
    ui:{router:{current:()=>({type:"session",sessionID:"s"})},toast:{show(){}},slot:()=>()=>{},
      dialog:{confirm:async()=>{confirm(); return true},alert:async()=>{}}},
    client:{experimental:{generate:{text:async req=>{
      calls++
      prompt=req.prompt
      return {text:"ok"}
    }}}},
  })
  const run = () => commands.find(c => c.slash.name === "retc").run()
  confirm = () => {source = "a different turn"}
  await run()
  assert.equal(calls,0)
  confirm = () => {enabled = false}
  await run()
  assert.equal(calls,0)
  enabled = true
  confirm = () => {source += " unapproved extra text"}
  await run()
  assert.equal(calls,1)
  assert.ok(prompt.includes("a different turn") && !prompt.includes("unapproved extra text"))
  dispose()
})
