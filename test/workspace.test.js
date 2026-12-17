import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm,realpath} from 'node:fs/promises'
import {workspace} from '../workspace.js'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {seal,unlock} from '../web/vault.js'

async function temp(t){
  const root=await realpath(await mkdtemp(join(tmpdir(),'codex-')))
  t.after(()=>rm(root,{recursive:true,force:true}))
  return root
}
test('project, file lifecycle, conflict, shell, git index and commit',async t=>{
  const root=await temp(t)
  const run=(op,args={})=>workspace(root,{project:'App',op,path:'lib/main.txt',...args})
  await run('create')
  assert.deepEqual(await run('projects'),['App'])
  const {hash}=await run('write',{content:'hello',hash:null})
  assert.equal((await run('read')).content,'hello')
  await run('write',{content:'changed',hash})
  await assert.rejects(run('write',{content:'stale',hash}))
  assert.equal((await run('shell',{command:'cat lib/main.txt'})).output,'changed')
  assert.equal((await run('init')).exit,0)
  assert.equal((await run('add')).exit,0)
  assert.match((await run('staged')).output,/\+changed/)
  await run('shell',{command:'git config user.name Tester && git config user.email test@example.org'})
  const commit=await run('commit',{message:'first'})
  assert.equal(commit.exit,0,commit.output)
  await run('delete')
  assert.match((await run('diff')).output,/-changed/)
})
test('browser vault',async()=>{
  global.localStorage={}
  await unlock('first passphrase')
  const data={providers:[{key:'test-value'}]}
  await seal(data)
  assert(!localStorage.vault.includes('test-value'))
  await assert.rejects(unlock('wrong password'))
  assert.deepEqual(await unlock('first passphrase'),data)
})
test('server startup, index, authenticated API',async t=>{
  const root=await temp(t)
  const proc=spawn(process.execPath,['server.js',root],{env:{...process.env,PORT:'48319'}})
  t.after(()=>proc.kill())
  const [chunk]=await once(proc.stdout,'data')
  const url=new URL(chunk.toString().trim().split('\n').at(-1))
  assert.match(await (await fetch(url)).text(),/Codex Mobile/)
  const r=await fetch(url.origin+'/api',{method:'POST',headers:{Origin:url.origin,Authorization:'Bearer '+url.hash.slice(1)},body:JSON.stringify({op:'projects'})})
  assert.deepEqual(await r.json(),[])
})
test('loopback relay through real HTTP with model discovery, SSE and workspace tool',async t=>{
  const {createServer}=await import('node:http')
  const {models,conversation}=await import('../web/providers.js')
  const {toolsFor}=await import('../web/tools.js')
  const root=await temp(t)
  await workspace(root,{project:'App',op:'create'})
  await workspace(root,{project:'App',op:'write',path:'x',content:'example'})
  const provider=createServer(async(req,res)=>{
    if(req.url==='/models')return res.end(JSON.stringify({data:[{id:'sample'}]}))
    const chunks=[]
    for await(const c of req)chunks.push(c)
    const {input}=JSON.parse(Buffer.concat(chunks).toString())
    const output=input.length===1?[{type:'function_call',name:'read',arguments:'{"path":"x"}',call_id:'1'}]:
      [{type:'message',content:[{text:JSON.parse(input.at(-1).output).content}]}]
    res.setHeader('content-type','text/event-stream')
    res.end('data: '+JSON.stringify({type:'response.completed',response:{output}})+'\n\n')
  })
  provider.listen(0,'127.0.0.1')
  await once(provider,'listening')
  t.after(()=>provider.close())
  const proc=spawn(process.execPath,['server.js',root],{env:{...process.env,PORT:'48320'}})
  t.after(()=>proc.kill())
  const [chunk]=await once(proc.stdout,'data')
  const url=new URL(chunk.toString().trim().split('\n').at(-1))
  global.sessionStorage={token:url.hash.slice(1)}
  const send=global.fetch
  t.mock.method(global,'fetch',(path,opts)=>send(url.origin+path,{...opts,headers:{...opts.headers,Origin:url.origin}}))
  const p={base:'http://127.0.0.1:'+provider.address().port,kind:'Responses',model:'sample'}
  assert.deepEqual(await models(p),['sample'])
  const tools=await toolsFor('App','read',[])
  let text=''
  const step=conversation(p,[{role:'user',text:'read x'}],tools,undefined,s=>text+=s)
  assert(await step(async(name,args)=>JSON.stringify(await tools.find(t=>t.name===name).run(args))))
  assert.equal(await step(),false)
  assert.equal(text,'example')
})
