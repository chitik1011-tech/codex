import assert from 'node:assert/strict'
import {test} from 'node:test'
import {conversation,models} from '../web/providers.js'
import {connect,toolsFor} from '../web/tools.js'
global.sessionStorage={token:'dummy'}
const tool={name:'read',arguments:'{"path":"file"}'}
const fixtures={
  Chat:[
    [{choices:[{delta:{tool_calls:[{index:0,id:'a',function:tool}]},finish_reason:'tool_calls'}]}],
    [{choices:[{delta:{content:'ok'},finish_reason:'stop'}]}]
  ],
  Responses:[
    [{type:'response.completed',response:{output:[{...tool,call_id:'a',type:'function_call'}]}}],
    [{type:'response.output_text.delta',delta:'ok'},{type:'response.completed',response:{output:[]}}]
  ],
  Anthropic:[
    [{type:'content_block_start',index:0,content_block:{name:'read',type:'tool_use',id:'a'}},
      {type:'content_block_delta',index:0,delta:{partial_json:tool.arguments}},{type:'message_stop'}],
    [{type:'content_block_start',index:0,content_block:{type:'text',text:''}},
      {type:'content_block_delta',index:0,delta:{text:'ok'}},{type:'message_stop'}]
  ],
  Gemini:[
    [{candidates:[{content:{parts:[{functionCall:{name:'read',args:{path:'file'}},thoughtSignature:'sig'}]},finishReason:'STOP'}]}],
    [{candidates:[{content:{parts:[{text:'ok'}]},finishReason:'STOP'}]}]
  ]
}
for(const [kind,rounds] of Object.entries(fixtures))test(kind+' streaming and tool continuation',async t=>{
  let count=0,text=''
  t.mock.method(global,'fetch',async(_,opts)=>{
    const {url,body,headers}=JSON.parse(opts.body)
    if(url.endsWith('/models'))return Response.json({models:[{name:'models/abc'}]})
    assert.equal(headers.custom,'header')
    if(count)assert.match(JSON.stringify(body),/file contents/)
    const stream=rounds[count++].map(e=>'data: '+JSON.stringify(e)+'\r\n\r\n').join('')
    return new Response(stream,{headers:{'content-type':'text/event-stream'}})
  })
  const p={kind,base:'http://localhost',model:'abc',headers:'{"custom":"header"}'}
  assert.deepEqual(await models(p),['abc'])
  const step=conversation(p,[{role:'user',text:'test'}],await toolsFor('App','read',[]),undefined,s=>text+=s)
  assert.equal(await step((name,args)=>{
    assert.equal(name,'read')
    assert.equal(args.path,'file')
    return 'file contents'
  }),true)
  assert.equal(await step(),false)
  assert.equal(text,'ok')
})
test('MCP init, notification, list and call',async t=>{
  const methods=[]
  t.mock.method(global,'fetch',async(_,opts)=>{
    const {body,headers}=JSON.parse(opts.body)
    methods.push(body.method)
    if(body.method==='initialize')return Response.json({id:body.id,result:{protocolVersion:'2025-06-18'}},{headers:{'mcp-session-id':'abc'}})
    assert.equal(headers['Mcp-Session-Id'],'abc')
    if(!body.id)return new Response(null,{status:202})
    return Response.json({id:body.id,result:{tools:[]}})
  })
  const rpc=await connect({url:'http://localhost'})
  await rpc('tools/list',{})
  await rpc('tools/call',{name:'example',arguments:{}})
  assert.deepEqual(methods,['initialize','notifications/initialized','tools/list','tools/call'])
})
