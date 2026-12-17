import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm,mkdir,readFile,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {workspace} from '../workspace.js'
import {session} from '../sessions.js'
async function local(t){
  const root=await mkdtemp(join(tmpdir(),'codex-local-'))
  await mkdir(join(root,'App'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  return {root,run:(op,opts={})=>workspace(root,{op,project:'App',...opts})}
}
test('real Bash PTY preserves cwd, ANSI, tty and process status',async t=>{
  const {run,root}=await local(t)
  const id=await run('ptyOpen')
  t.after(()=>session(join(root,'App'),{op:'closeSession',id}))
  let output='',pid
  async function send(input,expected){
    for(let i=0;i<60;i++){
      const frames=await run('pty',{id,rows:30,cols:84,input:i?'':input})
      for(const m of frames){
        if(m.error)throw Error(m.error)
        if(m.pid)pid=m.pid
        if(m.output)output+=Buffer.from(m.output,'base64').toString()
      }
      if(output.includes(expected))return
      await delay(35)
    }
    assert.fail(output)
  }
  await send('mkdir inner; cd inner; test -t 0 && printf "\\033[32mPASS\\033[0m\\n"\r','\x1b[32mPASS')
  await send('pwd; stty size; false\r','30 84')
  assert.match(output,/App\/inner/)
  assert(pid>0)
})
test('real stdio JSON-RPC with second node process',async t=>{
  const {root}=await local(t)
  const command=process.execPath
  const args=['-e',`require('node:readline').createInterface({input:process.stdin}).on('line',l=>{const {id,params}=JSON.parse(l);console.log(JSON.stringify({jsonrpc:'2.0',id,result:params}))})`]
  const id=await session(root,{op:'stdioOpen',config:{command,args}})
  t.after(()=>session(root,{op:'closeSession',id}))
  const result=await session(root,{op:'stdio',id,request:{jsonrpc:'2.0',id:1,method:'echo',params:{data:'hello'}}})
  assert.equal(result.data,'hello')
})
test('search, checkpoints, restore tracked and untracked files, undo restore',async t=>{
  const {root,run}=await local(t)
  process.env.CODEX_STATE=join(root,'.state')
  t.after(()=>delete process.env.CODEX_STATE)
  await run('write',{path:'a',content:'first\nsecond'})
  const result=await run('search',{query:'second'})
  assert.equal(result[0].line,2)
  const id=await run('snapshot',{title:'before'})
  await run('delete',{path:'a'})
  await run('write',{path:'b',content:'another'})
  const undo=await run('restore',{id})
  assert.equal((await run('read',{path:'a'})).content,'first\nsecond')
  assert.deepEqual((await run('list')).map(x=>x.name),['a'])
  await run('restore',{id:undo})
  assert.equal((await run('read',{path:'b'})).content,'another')
  await run('dropSnapshot',{id})
  assert(!(await run('snapshots')).some(x=>x.id===id))
})
test('shell stdout, stderr and nonzero status',async t=>{
  const {run,root}=await local(t)
  const r=await run('shell',{command:'printf out; printf err >&2; exit 7'})
  assert.equal(r.stdout,'out')
  assert.equal(r.stderr,'err')
  assert.equal(r.exit,7)
})
test('git branch creation and switch',async t=>{
  const {run,root}=await local(t)
  await run('init')
  await run('shell',{command:'git -c user.email=test@example.com -c user.name=test commit --allow-empty -m initial'})
  assert.equal((await run('newBranch',{branch:'feature'})).exit,0)
  assert.match((await run('branches')).output,/feature/)
  assert.equal((await run('switch',{branch:'main'})).exit,0)
})
test('preview is read-only and stale delete is rejected',async t=>{
  const {run}=await local(t)
  await run('write',{path:'hello',content:'original'})
  const {patch,hash}=await run('preview',{path:'hello',exists:true,content:'changed'})
  assert.match(patch,/\+changed/)
  assert.equal((await run('read',{path:'hello'})).content,'original')
  await run('write',{path:'hello',content:'later'})
  await assert.rejects(run('delete',{path:'hello',hash}))
})
