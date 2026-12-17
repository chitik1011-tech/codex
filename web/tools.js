import {api,relay,events} from './api.js'
function local(name,description,fields,required=fields){
  return {name,description,parameters:{type:'object',properties:Object.fromEntries(fields.map(f=>[f,{type:'string'}])),required,additionalProperties:false}}
}
export async function toolsFor(project,mode,servers,signal){
  if(mode==='chat')return []
  const tools=[
    local('list','List directory, default project root',['path'],[]),
    local('search','Search text in project files',['query']),
    local('read','Read UTF-8 file and hash',['path'])
  ]
  if(mode==='agent')tools.push(
    local('write','Write entire file. Supply hash from read to overwrite. Omit hash for new files.',['path','content','hash'],['path','content']),
    local('delete','Delete one file',['path']),
    local('shell','Run a shell command at project root',['command'])
  )
  for(const t of tools)t.run=args=>api({path:args.path,query:args.query,content:args.content,hash:t.name==='write'?args.hash??null:t.name==='delete'?args.hash:undefined,command:args.command,op:t.name,project},signal)
  if(mode==='agent')for(const [i,s] of servers.entries()){
    if(!s.enabled)continue
    const rpc=await connect(s,signal,project)
    let cursor
    do{
      const data=await rpc('tools/list',{cursor})
      for(const t of data.tools)tools.push({
        name:'mcp_'+i+'_'+tools.length,description:s.name+' / '+t.name+' '+(t.description||''),
        parameters:t.inputSchema,source:(s.url||s.command)+' · '+t.name,run:args=>rpc('tools/call',{name:t.name,arguments:args})
      })
      cursor=data.nextCursor
    }while(cursor)
  }
  return tools
}
export async function connect(s,signal,project){
  const session=s.command?await api({op:'stdioOpen',project,config:s},signal):null
  if(session)signal?.addEventListener('abort',()=>api({op:'closeSession',id:session,project}).catch(()=>{}),{once:true})
  const headers={'Content-Type':'application/json',Accept:'application/json, text/event-stream',...JSON.parse(s.headers||'{}')}
  let next=0
  async function rpc(method,params,notify=false){
    const id=notify?undefined:++next
    if(session)return api({op:'stdio',project,id:session,request:{jsonrpc:'2.0',method,params,id}},signal)
    const r=await relay(s.url,headers,{jsonrpc:'2.0',method,params,id},signal)
    if(r.headers.has('mcp-session-id'))headers['Mcp-Session-Id']=r.headers.get('mcp-session-id')
    if(notify)return
    for await(const e of events(r)){
      if(e.id!==id)continue
      if(e.error)throw Error(e.error.message)
      return e.result
    }
    throw Error('MCP не вернул результат')
  }
  const init=await rpc('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'codex-mobile',version:'0.1.0'}})
  headers['MCP-Protocol-Version']=init.protocolVersion
  await rpc('notifications/initialized',{},true)
  return rpc
}
