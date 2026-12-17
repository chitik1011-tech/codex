const bytes=n=>crypto.getRandomValues(new Uint8Array(n))
const enc=new TextEncoder()
let key
export async function unlock(password){
  const salt=localStorage.salt?Uint8Array.from(JSON.parse(localStorage.salt)):bytes(16)
  const raw=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey'])
  const k=await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},raw,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
  let data={providers:[],servers:[]}
  if(localStorage.vault){
    const {iv,cipher}=JSON.parse(localStorage.vault)
    try{
      data=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:Uint8Array.from(iv)},k,Uint8Array.from(cipher))))
    }catch{throw Error('Неверная парольная фраза или повреждённое хранилище')}
  }
  localStorage.salt=JSON.stringify([...salt])
  key=k
  return data
}
export async function seal(data){
  const iv=bytes(12)
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(JSON.stringify(data)))
  localStorage.vault=JSON.stringify({iv:[...iv],cipher:[...new Uint8Array(cipher)]})
}
