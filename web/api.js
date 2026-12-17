if(typeof location!=='undefined' && location.hash){
  sessionStorage.token=location.hash.slice(1)
  history.replaceState(null,'','/')
}
export async function post(data,signal,url='/api'){
  const r=await fetch(url,{method:'POST',signal,headers:{Authorization:'Bearer '+sessionStorage.token,'Content-Type':'application/json'},body:JSON.stringify(data)})
  if(!r.ok) {
    const s=(await r.text()).slice(0,2000)
    let msg
    try {const x=JSON.parse(s);msg=x.error?.message||x.error}catch{}
    throw Error(r.status+' '+(msg||s))
  }
  return r
}
export const api=async(data,signal)=>(await post(data,signal)).json()
export const relay=(url,headers,body,signal)=>post({url,headers,body},signal,'/relay')
export async function* events(r){
  if(!r.headers.get('content-type')?.includes('event-stream')){yield await r.json();return}
  let buf=''
  const reader=r.body.pipeThrough(new TextDecoderStream()).getReader()
  try {
  while(true){
    const {value,done}=await reader.read()
    if(done)break
    buf+=value
    const frames=buf.split(/\r?\n\r?\n/)
    buf=frames.pop()
    for(const frame of frames){
      const data=frame.split(/\r?\n/).filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trimStart()).join('\n')
      if(data==='[DONE]')return
      if(data)yield JSON.parse(data)
    }
  }
  } finally {await reader.cancel()}
  if(buf.trim()&&!buf.startsWith(':'))throw Error('Поток прерван')
}
