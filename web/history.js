const opened=new Promise((ok,fail)=>{
  const req=indexedDB.open('codex-mobile',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('chats',{keyPath:'id'})
  req.onsuccess=()=>ok(req.result)
  req.onerror=()=>fail(req.error)
})
async function request(method,arg){
  const db=await opened
  return new Promise((ok,fail)=>{
    const tx=db.transaction('chats','readwrite')
    const req=tx.objectStore('chats')[method](arg)
    tx.oncomplete=()=>ok(req.result)
    tx.onabort=()=>fail(tx.error)
  })
}
export const all=()=>request('getAll')
export const save=c=>request('put',c)
export const remove=id=>request('delete',id)
