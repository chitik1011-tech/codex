import http from 'node:http'
import {randomBytes} from 'node:crypto'
import {readFile,realpath,mkdir} from 'node:fs/promises'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {Readable} from 'node:stream'
import {pipeline} from 'node:stream/promises'
import {workspace} from './workspace.js'

const port=Number(process.env.PORT||4317)
const token=randomBytes(32).toString('hex')
const dir=process.argv[2]||join(homedir(),'CodexProjects')
await mkdir(dir,{recursive:true})
const root=await realpath(dir)
const mime={html:'text/html',css:'text/css',js:'text/javascript',svg:'image/svg+xml',webmanifest:'application/manifest+json',png:'image/png'}
async function relay({url,headers,body},res,signal) {
  const u=new URL(url)
  if(u.protocol!=='https:' && !(u.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(u.hostname))) throw Error('Нужен HTTPS или localhost')
  const h=new Headers(headers)
  for(const key of h.keys()) if(/^(host|connection|transfer-encoding|content-length|cookie|origin|proxy-.*)$/i.test(key)) throw Error('Недопустимый заголовок')
  const r=await fetch(u,{method:body===undefined?'GET':'POST',headers:h,body:JSON.stringify(body),redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(300000)])})
  res.statusCode=r.status
  res.setHeader('content-type',r.headers.get('content-type')?.includes('event-stream')?'text/event-stream':'application/json')
  if(r.headers.has('mcp-session-id'))res.setHeader('mcp-session-id',r.headers.get('mcp-session-id'))
  if(r.body) await pipeline(Readable.fromWeb(r.body),res)
  else res.end()
}
http.createServer(async(req,res)=>{
  const controller=new AbortController()
  res.on('close',()=>controller.abort())
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'")
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Referrer-Policy','no-referrer')
  try {
    const host=req.headers.host
    if(!['127.0.0.1:'+port,'localhost:'+port].includes(host))return res.writeHead(403).end()
    if(req.method==='GET'){
      const name=req.url==='/'?'index.html':req.url.slice(1)
      if(!/^[a-z0-9-]+\.(js|css|html|webmanifest|svg|png)$/.test(name))return res.writeHead(404).end()
      const buf=await readFile(new URL('./web/'+name,import.meta.url))
      return res.writeHead(200,{'Content-Type':mime[name.split('.').pop()]+'; charset=utf-8'}).end(buf)
    }
    res.setHeader('Content-Type','application/json')
    if(req.method!=='POST'||req.headers.origin!=='http://'+host||req.headers.authorization!=='Bearer '+token)
      return res.writeHead(401).end(JSON.stringify({error:'Откройте свежую ссылку из консоли сервера'}))
    let size=0,parts=[]
    for await(const part of req){
      if((size+=part.length)>8*1024*1024)throw Error('Запрос больше 8 МиБ')
      parts.push(part)
    }
    const data=JSON.parse(Buffer.concat(parts).toString())
    if(req.url==='/relay')return await relay(data,res,controller.signal)
    if(req.url!=='/api')return res.writeHead(404).end()
    res.end(JSON.stringify(await workspace(root,data,controller.signal)))
  }catch(e){
    if(res.headersSent)res.destroy()
    else res.writeHead(400).end(JSON.stringify({error:e.message}))
  }
}).listen(port,'127.0.0.1',()=>console.log('Projects',root,'\nhttp://127.0.0.1:'+port+'/#'+token))
