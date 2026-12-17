import {realpath, mkdir, readdir, lstat, readFile, writeFile, unlink, rename} from 'node:fs/promises'
import {join, relative, resolve, isAbsolute, dirname} from 'node:path'
import {execFile} from 'node:child_process'
import {randomUUID, createHash} from 'node:crypto'

function check(ok, msg='Недопустимый путь') {
  if (!ok) throw Error(msg)
}
function inside(root, path) {
  const part = relative(root,path)
  check(!isAbsolute(part) && !part.startsWith('..'))
  return path
}
async function locate(root, name, create=false) {
  check(typeof name==='string' && !isAbsolute(name))
  let dir=root
  for(const part of name.split('/')) {
    if(!part || part==='.') continue
    check(part!=='..' && part!=='.git')
    dir=inside(root,join(dir,part))
    if(create) await mkdir(dir).catch(e=>{if(e.code!=='EEXIST') throw e})
    check(!(await lstat(dir)).isSymbolicLink())
  }
  return inside(root,await realpath(dir))
}
function run(cwd, file, args, signal) {
  const env = {PATH:process.env.PATH,HOME:process.env.HOME,LANG:'C.UTF-8',GIT_CEILING_DIRECTORIES:dirname(cwd),GIT_TERMINAL_PROMPT:'0',TERM:'dumb',TMPDIR:process.env.TMPDIR}
  return new Promise((done,fail)=>{
    const p=execFile(file,args,{cwd,env,signal,timeout:60000,maxBuffer:1024*1024,killSignal:'SIGKILL'},(err,out,stderr)=>{
      if(err && typeof err.code!=='number') return fail(err)
      done({exit:err?.code||0,output:out+stderr})
    })
    p.stdin.end()
  })
}
const version = s=>createHash('sha256').update(s).digest('hex')
export async function workspace(root,{project,op,path='',content,hash,command,message}, signal) {
  if(op==='projects') return (await readdir(root,{withFileTypes:true})).filter(x=>x.isDirectory()&&!x.name.startsWith('.')).map(x=>x.name).sort()
  check(project && !project.startsWith('.') && !project.includes('/'))
  if(op==='create') { await mkdir(inside(root,join(root,project))); return project }
  const cwd=await locate(root,project)
  if(op==='shell') return run(cwd,process.env.SHELL||'sh',['-c',command],signal)
  const git={
    init:['init','-b','main'], status:['status','--short','--branch'],
    diff:['diff','--no-ext-diff','--no-color'], staged:['diff','--cached','--no-ext-diff','--no-color'],
    add:['add','-A'], commit:['commit','-m',message], log:['log','-20','--oneline']
  }
  if(Object.hasOwn(git,op)) return run(cwd,'git',['-c','color.ui=false',...git[op]],signal)
  if(op==='list') return (await readdir(await locate(cwd,path),{withFileTypes:true}))
    .filter(x=>x.name!=='.git'&&(x.isDirectory()||x.isFile()))
    .map(x=>({name:x.name,dir:x.isDirectory()})).sort((a,b)=>b.dir-a.dir||a.name.localeCompare(b.name))
  check(['read','write','delete'].includes(op))
  const parent=await locate(cwd,dirname(path),op==='write')
  const name=path.split('/').pop()
  check(name && !['.','..','.git'].includes(name))
  const file=inside(cwd,join(parent,name))
  const stat=await lstat(file).catch(e=>{if(e.code!=='ENOENT')throw e})
  if(stat) check(stat.isFile()&&stat.size<=1024*1024,'Только файлы до 1 МиБ')
  if(op==='delete') {await unlink(file);return 'Удалено'}
  const old=stat?new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await readFile(file)):null
  check(!old?.includes('\0'),'Двоичный файл')
  if(op==='read') {
    check(stat,'Файл не найден')
    return {content:old,hash:version(old)}
  }
  check(hash===undefined||hash===(stat?version(old):null),'Файл уже существует или изменён. Откройте его заново.')
  check(typeof content==='string' && Buffer.byteLength(content)<=1024*1024,'Лимит 1 МиБ')
  const temp=join(parent,'.'+randomUUID())
  await writeFile(temp,content,{flag:'wx',mode:stat?.mode||0o600})
  await rename(temp,file)
  return {hash:version(content)}
}
