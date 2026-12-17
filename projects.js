import {readFile,mkdir,writeFile,readdir,stat,unlink,lstat,realpath} from 'node:fs/promises'
import {join,dirname,relative} from 'node:path'
import {homedir} from 'node:os'
import {createHash,randomUUID} from 'node:crypto'
const skip=new Set(['.git','node_modules','.venv','__pycache__','.gradle','.codex-mobile'])
async function* files(root,path=''){
  for(const entry of await readdir(join(root,path),{withFileTypes:true})){
    if(skip.has(entry.name))continue
    const name=join(path,entry.name)
    if(entry.isDirectory())yield* files(root,name)
    else if(entry.isFile())yield name
  }
}
export async function search(cwd,query){
  if(!query?.trim())throw Error('Введите текст')
  const result=[]
  for await(const name of files(cwd)){
    const path=join(cwd,name)
    if((await stat(path)).size>1048576)continue
    const text=await readFile(path,'utf8')
    if(text.includes('\0'))continue
    for(const [i,line] of text.split('\n').entries()){
      if(line.toLowerCase().includes(query.toLowerCase()))result.push({path:name,line:i+1,text:line.slice(0,320)})
      if(result.length>=150)return result
    }
  }
  return result
}
async function capture(cwd,dir,title){
  const entries=[]
  let total=0
  for await(const path of files(cwd)){
    const src=join(cwd,path),info=await lstat(src)
    if(!info.isFile()||(total+=info.size)>32*1024*1024||entries.length>=5000)throw Error('Лимит точки — 32 МиБ и 5000 файлов')
    entries.push({path,mode:info.mode,bytes:(await readFile(src)).toString('base64')})
  }
  const id=Date.now()+'-'+randomUUID()
  await writeFile(join(dir,id+'.json'),JSON.stringify({entries,title}),{flag:'wx',mode:0o600})
  return id
}
export async function checkpoints(cwd,{op,title,id}){
  const dir=join(process.env.CODEX_STATE||join(homedir(),'.codex-mobile'),'snapshots',createHash('sha256').update(cwd).digest('hex'))
  await mkdir(dir,{recursive:true,mode:0o700})
  if(op==='snapshot')return capture(cwd,dir,title)
  const names=(await readdir(dir)).filter(n=>n.endsWith('.json')).sort().reverse()
  if(op==='snapshots')return Promise.all(names.map(async n=>({id:n.slice(0,-5),title:JSON.parse(await readFile(join(dir,n))).title})))
  if(!names.includes(id+'.json'))throw Error('Точка не найдена')
  const file=join(dir,id+'.json')
  if(op==='dropSnapshot'){await unlink(file);return true}
  const {entries}=JSON.parse(await readFile(file))
  const previous=await capture(cwd,dir,'Перед откатом')
  const wanted=new Set(entries.map(e=>e.path))
  for(const {path} of entries){
    if(path!==relative(cwd,join(cwd,path))||path.startsWith('..')||path.split('/').some(v=>skip.has(v)))throw Error('Недопустимый путь')
    let p=cwd
    for(const part of path.split('/')){
      p=join(p,part)
      const info=await lstat(p).catch(e=>{if(e.code!=='ENOENT')throw e})
      if(info?.isSymbolicLink())throw Error('Обнаружена символическая ссылка')
    }
  }
  const extra=[]
  for await(const name of files(cwd))if(!wanted.has(name))extra.push(name)
  for(const {path,mode,bytes} of entries){
    const dest=join(cwd,path)
    await mkdir(dirname(dest),{recursive:true})
    if(await realpath(dirname(dest))!==dirname(dest))throw Error('Путь изменён')
    await unlink(dest).catch(e=>{if(e.code!=='ENOENT')throw e})
    await writeFile(dest,Buffer.from(bytes,'base64'),{flag:'wx',mode})
  }
  for(const name of extra)await unlink(join(cwd,name))
  return previous
}
