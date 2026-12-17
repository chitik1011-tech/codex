import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {fileURLToPath} from 'node:url'
import {randomUUID} from 'node:crypto'

const sessions=new Map()
function close(id){
  const s=sessions.get(id)
  if(!s)return
  clearTimeout(s.timer)
  s.child.stdin.end()
  setTimeout(()=>{if(s.child.exitCode===null)s.child.kill('SIGKILL')},800).unref()
  sessions.delete(id)
}
function keep(s){
  clearTimeout(s.timer)
  s.timer=setTimeout(()=>close(s.id),s.pty?3600000:600000)
  s.timer.unref()
}
function start(cwd,pty,config={}){
  if(sessions.size>=20)throw Error('Закройте неиспользуемые сеансы')
  const program=pty?'python3':config.command
  const args=pty?[fileURLToPath(new URL('./terminal.py',import.meta.url))]:config.args||[]
  const child=spawn(program,args,{cwd,env:pty?process.env:{...process.env,...config.env},stdio:'pipe'})
  const s={id:randomUUID(),pty,cwd,child,queue:[],pending:new Map(),error:''}
  sessions.set(s.id,s)
  keep(s)
  function stop(message){
    if(s.ended)return
    s.ended=true
    for(const pending of s.pending.values())pending.reject(Error(message))
    s.pending.clear()
    if(pty)s.queue.push({ended:true,error:s.error||message})
    else close(s.id)
  }
  child.on('error',e=>stop(e.message))
  child.stdin.on('error',e=>stop(e.message))
  child.stderr.on('data',d=>s.error=(s.error+d).slice(-4096))
  child.on('close',code=>stop(s.error||('Процесс завершён · '+code)))
  createInterface({input:child.stdout}).on('line',line=>{
    let msg
    try{msg=JSON.parse(line)}catch{return}
    if(pty){
      s.queue.push(msg)
      if(s.queue.length>128)s.queue.shift()
    }else{
      const pending=s.pending.get(msg.id)
      if(!pending)return
      if(msg.error)pending.reject(Error(msg.error.message))
      else pending.resolve(msg.result)
      s.pending.delete(msg.id)
    }
  })
  return s.id
}
export async function session(cwd,{op,id,config,input,cols,rows,request}){
  if(op==='ptyOpen'||op==='stdioOpen')return start(cwd,op==='ptyOpen',config)
  const s=sessions.get(id)
  if(!s||s.cwd!==cwd)throw Error('Сеанс завершён')
  keep(s)
  if(op==='closeSession'){close(id);return true}
  if(s.pty&&op==='pty'){
    if(input||rows)s.child.stdin.write(JSON.stringify({input,cols,rows})+'\n')
    return s.queue.splice(0)
  }
  if(!s.pty&&op==='stdio'){
    const send=()=>s.child.stdin.write(JSON.stringify(request)+'\n')
    if(request.id==null){send();return true}
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{s.pending.delete(request.id);reject(Error('Таймаут MCP'))},90000)
      s.pending.set(request.id,{resolve:x=>{clearTimeout(timer);resolve(x)},reject:e=>{clearTimeout(timer);reject(e)}})
      send()
    })
  }
  throw Error('Несовместимый тип сеанса')
}
