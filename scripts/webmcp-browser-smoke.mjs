import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

// Native Chromium smoke test of the actual component with a synthetic router/auth.
// Usage: CHROMIUM_BIN=/path/to/chromium node scripts/webmcp-browser-smoke.mjs
import { build } from 'esbuild'

const chrome = process.env.CHROMIUM_BIN
if (!chrome) throw new Error('Set CHROMIUM_BIN to a locally installed Chromium binary')
const result = await build({
  stdin: {
    contents: `import React from 'react'; import {createRoot} from 'react-dom/client'; import {WebMcpPilotTools} from './components/webmcp/pilot-tools'; const root=createRoot(document.getElementById('root')); window.mount=(role)=>root.render(React.createElement(WebMcpPilotTools,{userId:'c0d0e000-0000-4000-8000-000000000001',memberRole:role})); window.unmount=()=>root.unmount(); window.mount('owner');
    import {defineTool, createConfirmationBroker} from '@doscientos/webmcp';
    import {WebMCPTools} from '@doscientos/webmcp/react';
    import {z} from 'zod';
    window.mountWrite=()=>{
      const broker=createConfirmationBroker(); window.writeCount=0;
      const button=document.createElement('button'); button.id='approve'; button.textContent='Confirm synthetic write'; document.body.append(button);
      const deny=document.createElement('button'); deny.id='deny'; deny.textContent='Deny synthetic write'; document.body.append(deny);
      button.onclick=()=>{const r=broker.getSnapshot(); if(r)broker.respond(r.id,true)};
      deny.onclick=()=>{const r=broker.getSnapshot(); if(r)broker.respond(r.id,false)};
      window.confirmPending=()=>!!broker.getSnapshot();
      const tool=defineTool({name:'save_fixture',kind:'write',description:'Save fictitious item', input:z.strictObject({id:z.string()}),output:z.strictObject({saved:z.boolean()}),confirmation:({id})=>'Save '+id+'?', execute:()=>{window.writeCount++;return {saved:true}}});
      const noConfirm=defineTool({name:'no_confirm',kind:'write',description:'Save fictitious item', input:z.strictObject({id:z.string()}),output:z.strictObject({saved:z.boolean()}),confirmation:({id})=>'Save '+id+'?', execute:()=>{window.writeCount++;return {saved:true}}});
      const writeRoot=createRoot(document.getElementById('root'));
      writeRoot.render(React.createElement(React.Fragment,null,React.createElement(WebMCPTools,{tools:[tool],policy:{authorize:()=>true,confirm:broker.confirm},enabled:true,sessionKey:'fixture'}),React.createElement(WebMCPTools,{tools:[noConfirm],policy:{authorize:()=>true},enabled:true,sessionKey:'fixture'})));
      window.unmountWrite=()=>writeRoot.unmount();
    };`,
    resolveDir: process.cwd(),
    loader: 'tsx',
  },
  bundle: true,
  minify: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  jsx: 'automatic',
  plugins: [
    {
      name: 'synthetic-boundaries',
      setup(b) {
        b.onResolve({ filter: /^(next\/navigation|@\/lib\/webmcp\/authorize)$/ }, ({ path }) => ({
          path,
          namespace: 'stub',
        }))
        b.onLoad({ filter: /.*/, namespace: 'stub' }, ({ path }) => ({
          contents:
            path === 'next/navigation'
              ? `export const useRouter=()=>({push(href){history.pushState({},'',href);document.getElementById('result').textContent=href;}});`
              : `export const authorizeWebMcp=async()=>window.denied?null:[{href:'/inicio',label:'Inicio'}];`,
          loader: 'js',
        }))
      },
    },
  ],
})
const js = result.outputFiles[0].text
const server = createServer((req, res) => {
  if (req.url === '/app.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript' })
    res.end(js)
    return
  }
  res.writeHead(200, { 'Content-Type': 'text/html' })
  res.end(
    '<!doctype html><meta charset="utf-8"><div id="root"></div><output id="result">Inicio ficticio</output><script src="/app.js"></script>',
  )
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const address = `http://127.0.0.1:${server.address().port}/`
const profile = await mkdtemp(join(tmpdir(), 'webmcp-smoke-'))
const child = spawn(
  resolve(chrome),
  [
    '--headless',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--no-zygote',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--enable-features=WebMCPTesting,DevToolsWebMCPSupport',
    '--enable-blink-features=WebMCP',
    address,
  ],
  { stdio: ['ignore', 'ignore', 'pipe'] },
)
let socket
try {
  const endpoint = await Promise.race([
    new Promise((res, rej) => {
      let buf = ''
      child.stderr.on('data', (d) => {
        buf += d.toString()
        const m = buf.match(/DevTools listening on (ws:\/\/[^\s]+)/)
        if (m) res(m[1])
      })
      child.once('exit', (code) => rej(new Error(`Chromium exited ${code}: ${buf}`)))
      child.once('error', rej)
    }),
    delay(20000, undefined, { ref: false }).then(() => {
      throw Error('Chromium launch timeout')
    }),
  ])
  const host = new URL(endpoint).host
  const targets = await (await fetch(`http://${host}/json/list`)).json()
  const tab = targets.find((t) => t.type === 'page')
  assert.ok(tab)
  socket = new WebSocket(tab.webSocketDebuggerUrl)
  await once(socket, 'open')
  let id = 0
  const pending = new Map()
  socket.addEventListener('message', (e) => {
    const m = JSON.parse(e.data)
    if (m.id && pending.has(m.id)) {
      const { resolve, reject } = pending.get(m.id)
      pending.delete(m.id)
      m.error ? reject(Error(JSON.stringify(m.error))) : resolve(m.result)
    }
  })
  const call = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const k = ++id
      pending.set(k, { resolve, reject })
      socket.send(JSON.stringify({ id: k, method, params }))
    })
  const evaluate = async (expression) => {
    const r = await call('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })
    if (r.exceptionDetails)
      throw Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result.value
  }
  await call('Page.navigate', { url: address })
  const readiness = await evaluate(
    `(async()=>{for(let i=0;i<100;i++){if(document.modelContext?.getTools && (await document.modelContext.getTools()).length===5)return {secure:isSecureContext,tools: (await document.modelContext.getTools()).map(t=>t.name)};await new Promise(r=>setTimeout(r,50));}return {secure:isSecureContext,native:!!document.modelContext,getTools:!!document.modelContext?.getTools,tools:[]}})()`,
  )
  assert.equal(readiness.tools.length, 5, JSON.stringify(readiness))
  const version = await evaluate('navigator.userAgent')
  const cases = [
    ['open_section', { section: '/calendar' }, '/calendar'],
    [
      'filter_leads',
      { status: 'new', attention: 'urgent' },
      '/leads?view=list&status=new&attention=urgent',
    ],
    ['filter_projects', { status: 'active' }, '/projects?status=active'],
    [
      'filter_tasks',
      { status: 'todo', priority: 'urgent', blocked: true },
      '/tasks?view=list&status=todo&priority=urgent&blocked=yes',
    ],
  ]
  const times = []
  for (let i = 0; i < 10; i++)
    for (const [name, input, url] of cases) {
      const r = await evaluate(
        `(async()=>{const t=(await document.modelContext.getTools()).find(t=>t.name===${JSON.stringify(name)});const start=performance.now();const value=await document.modelContext.executeTool(t,${JSON.stringify(input)});return {value,ms:performance.now()-start,href:location.pathname+location.search,visible:document.getElementById('result').textContent}})()`,
      )
      assert.equal(r.href, url)
      assert.equal(r.visible, url)
      assert.match(JSON.stringify(r.value), /navigation_requested/)
      times.push(r.ms)
    }
  const info = await evaluate(
    `(async()=>document.modelContext.executeTool((await document.modelContext.getTools()).find(t=>t.name==='list_sections'),{}))()`,
  )
  assert.match(JSON.stringify(info), /Inicio/)
  const denied = await evaluate(
    `(async()=>{window.denied=true;const href=location.href;let result;try {result=await document.modelContext.executeTool((await document.modelContext.getTools()).find(t=>t.name==='filter_leads'),{status:'new'})}catch(e){result=String(e)}return {unchanged:location.href===href,result}})()`,
  )
  assert.equal(denied.unchanged, true)
  assert.match(JSON.stringify(denied.result), /denied|isError/i)
  await evaluate(`window.mount('delivery')`)
  await delay(200)
  assert.equal(await evaluate(`(async()=> (await document.modelContext.getTools()).length)()`), 4)
  await evaluate('window.unmount()')
  await delay(200)
  assert.equal(await evaluate(`(async()=> (await document.modelContext.getTools()).length)()`), 0)
  await evaluate('window.mountWrite()')
  await evaluate(
    `(async()=>{for(let i=0;i<100;i++){if((await document.modelContext.getTools()).length===2)return true;await new Promise(r=>setTimeout(r,50))}throw Error('Missing write tools')})()`,
  )
  const noConfirm = await evaluate(
    `(async()=>document.modelContext.executeTool((await document.modelContext.getTools()).find(t=>t.name==='no_confirm'),{id:'fixture'}))()`,
  )
  assert.match(JSON.stringify(noConfirm), /confirmation_required/)
  for (const [decision, count] of [
    ['deny', 0],
    ['approve', 1],
  ]) {
    await evaluate(
      `(async()=>{window.pendingWrite=document.modelContext.executeTool((await document.modelContext.getTools()).find(t=>t.name==='save_fixture'),{id:'fixture'});return true})()`,
    )
    await evaluate(
      `(async()=>{for(let i=0;i<100;i++){if(window.confirmPending())return true;await new Promise(r=>setTimeout(r,20))}throw Error('No confirmation')})()`,
    )
    assert.equal(await evaluate('window.writeCount'), 0)
    await evaluate(`document.getElementById('${decision}').click()`)
    const writeResult = await evaluate('window.pendingWrite')
    assert.match(JSON.stringify(writeResult), decision === 'approve' ? /saved/ : /denied/)
    assert.equal(await evaluate('window.writeCount'), count)
  }
  await evaluate('window.unmountWrite()')
  await delay(100)
  assert.equal(await evaluate(`(async()=> (await document.modelContext.getTools()).length)()`), 0)
  times.sort((a, b) => a - b)
  console.log(
    JSON.stringify(
      {
        version,
        readiness,
        nativeNavigationCalls: times.length,
        nativeListCalls: 1,
        nativeWriteCases: 3,
        syntheticWritesCommitted: 1,
        deniedCalls: 1,
        roleTools: 4,
        unmountedTools: 0,
        p50Ms: times[Math.floor(times.length * 0.5)],
        p95Ms: times[Math.floor(times.length * 0.95)],
        syntheticRouterAndAuthorization: true,
      },
      null,
      2,
    ),
  )
} finally {
  socket?.close()
  child.kill()
  server.close()
  await rm(profile, { recursive: true, force: true }).catch(() => {})
}
