const icons={
 plugins:'M4 3h6v7H3V3zM14 3h7v7h-7zM3 14h7v7H3zM14 17h7m-3.5-3.5v7',
 panel:'M5 3.5h14q2 0 2 2v13q0 2-2 2H5q-2 0-2-2v-13q0-2 2-2M9 4v16',
 terminal:'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2M7 9l3 3-3 3m6 0h4',
 diff:'M4 3h16v18H4zM9 8h6m-3-3v6m-3 5h6',
 files:'M3 7V5q0-1 2-1h5l2 3h7q2 0 2 2v9q0 2-2 2H5q-2 0-2-2zM3 9h18',
 plus:'M5 12h14M12 5v14',close:'M6 6l12 12M6 18 18 6',down:'m7 10 5 5 5-5',
 send:'M12 20V4m-7 7 7-7 7 7',stop:'M6 6h12v12H6z',
 shield:'M12 2 4 5v6q0 7 8 11 8-4 8-11V5zM9 12l2 2 4-5',
 branch:'M6 3v12m0 0a3 3 0 1 0 .1 0M18 3a3 3 0 1 0 .1 0M18 9q0 7-9 8',
 host:'M3 4h18v13H3zM12 17v3m-4 0h8',
 file:'M6 2h8l5 5v15H5V2zm8 0v6h5',
 edit:'M13 5H5q-2 0-2 2v12q0 2 2 2h12q2 0 2-2v-8M9 15l1-4 9-9 3 3-9 9z',
 settings:'M3 7h3m5 0h10M3 17h10m5 0h3M6 7a2.5 2.5 0 1 0 0-.1M13 17a2.5 2.5 0 1 0 0-.1',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
 code:'m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
 more:'M5 12h.2M12 12h.2M19 12h.2',
 check:'m4 12 5 5L20 6',back:'M20 12H4m7-7-7 7 7 7',chat:'M4 4h16v13H9l-5 4z',
 lock:'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3'
}
export const $=id=>document.getElementById(id)
export function el(tag,txt='',cls=''){
  const x=document.createElement(tag)
  x.className=cls
  x.textContent=txt
  return x
}
export function icon(name){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  svg.setAttribute('viewBox','0 0 24 24')
  svg.innerHTML='<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="'+(name==='more'?3.5:1.75)+'" d="'+icons[name]+'"/>'
  return svg
}
for(const b of document.querySelectorAll('[data-icon]'))b.append(icon(b.dataset.icon))
export function label(b,text,i,end){
  b.replaceChildren()
  if(i)b.append(icon(i))
  if(text)b.append(el('span',text))
  if(end)b.append(icon(end))
  b.title=text
  return b
}
export function btn(text,fn,i,cls='item'){
  const b=label(el('button','',cls),text,i)
  if(!text)b.ariaLabel=({close:'Закрыть',more:'Действия',back:'Назад',plus:'Добавить',send:'Выполнить'})[i]||i
  b.onclick=fn
  return b
}
export function row(...children){
  const r=el('div','','row')
  r.append(...children)
  return r
}
export const sheet=$('sheet'), drawer=$('drawer')
export function close(){sheet.close();drawer.close()}
export function panel(title,back){
  drawer.close()
  const top=row(el('h2',title),btn('',close,'close',''))
  if(back)top.prepend(btn('',back,'back',''))
  sheet.replaceChildren(top)
  if(!sheet.open)sheet.showModal()
  sheet.scrollTop=0
  return sheet
}
for(const d of [sheet,drawer])d.onclick=e=>{
  const r=d.getBoundingClientRect()
  if(e.target===d&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))d.close()
}
export function field(title,value='',type='text',parent=sheet){
  const l=el('label',title)
  const f=el(Array.isArray(type)?'select':type==='textarea'?'textarea':'input')
  if(Array.isArray(type))for(const opt of type)f.add(new Option(opt||'По умолчанию',opt))
  else if(type!=='textarea')f.type=type
  f.autocomplete='off'
  f.spellcheck=false
  f.value=value
  if(type==='checkbox'){f.checked=!!value;l.prepend(f)}
  else l.append(f)
  parent.append(l)
  return f
}
const toastNode=$('toast')
let timer
export function toast(s){
  const t=toastNode
  document.querySelector('dialog[open]')?.append(t)
  if(!sheet.open&&!drawer.open)document.body.append(t)
  t.hidden=false;t.textContent=s
  clearTimeout(timer);timer=setTimeout(()=>t.hidden=true,4500)
}
window.onunhandledrejection=e=>toast(e.reason.message)
window.onerror=msg=>toast(msg)
export const primary=(title,fn)=>btn(title,fn,null,'primary full')
