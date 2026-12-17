import {$,el,label,row,btn,sheet,drawer,panel,close,primary,field,toast} from './ui.js'
import {api} from './api.js'
import {provider,servers,settings,choose,init} from './settings.js'
import {toolsFor} from './tools.js'
import {conversation} from './providers.js'
import {workbench} from './workbench.js'
import {all,save,remove} from './history.js'

const prompt=$('prompt'),timeline=$('timeline'),main=document.querySelector('main')
const modes={chat:'Чат',read:'Чтение',agent:'Агент'}
let projects=[],chats=[],current,project,bench,job
let mode=localStorage.mode||'agent'
function buttons(){
  label($('mode'),modes[mode],mode==='chat'?'chat':'shield','down')
  label($('model'),provider()?.model||(localStorage.vault?'Открыть':'Модель'),null,'down')
  label($('send'),'',job?'stop':'send')
  $('send').ariaLabel=job?'Остановить':'Отправить'
  $('send').disabled=!job&&!prompt.value.trim()
}
init(buttons)
async function branch(){
  const name=project
  label($('branch'),'Git','branch')
  if(!name)return
  const r=await api({project:name,op:'status'})
  if(name===project&&!r.exit)label($('branch'),r.output.split('\n')[0].replace(/^## (No commits yet on )?/,'').split('...')[0],'branch')
}
function article(m){
  if(m.role==='tool'){
    const d=el('details')
    d.append(el('summary',m.title),el('pre',m.text))
    return d
  }
  const a=el('article','',m.role)
  if(m.role!=='assistant')a.textContent=m.text
  else m.text.split('```').forEach((piece,i)=>{
    if(i%2){
      const pre=el('pre',piece.replace(/^[\w+-]*\n/,''))
      a.append(btn('Копировать',async()=>{await navigator.clipboard.writeText(pre.textContent);toast('Скопировано')},'code'),pre)
    }else piece.split('**').forEach((s,j)=>a.append(j%2?el('strong',s):document.createTextNode(s)))
  })
  return a
}
function draw(){
  $('home').hidden=!!current?.messages.length
  label($('title'),current?.title||'Новый чат')
  label($('project'),project||'Выберите проект','files','down')
  timeline.replaceChildren(...(current?.messages||[]).map(article))
  buttons()
  main.scrollTop=main.scrollHeight
}
function select(name,chat){
  if(job)return toast('Сначала остановите агента')
  close()
  if(name!==project)bench=name?workbench(name,branch):null
  project=name
  current=chat
  localStorage.project=name||''
  localStorage.chat=chat?.id||''
  prompt.value='';prompt.style.height=''
  draw();branch()
}
async function projectMenu(){
  if(job)return toast('Сначала остановите агента')
  projects=await api({op:'projects'})
  panel('Проекты')
  for(const name of projects)sheet.append(btn(name,()=>select(name),project===name?'check':'files'))
  const name=field('Новая папка проекта')
  sheet.append(primary('Создать проект',async()=>{
    const created=await api({op:'create',project:name.value.trim()})
    projects.push(created);select(created)
  }),el('small','Чтобы открыть существующий проект, поместите его папку в каталог проектов на сервере.'))
}
function chatMenu(c){
  panel(c.title,sidebar)
  const name=field('Название',c.title)
  sheet.append(primary('Переименовать',async()=>{
    c.title=name.value.trim()||c.title;await save(c);draw();sidebar()
  }),btn(c.pin?'Открепить':'Закрепить',async()=>{c.pin=!c.pin;await save(c);sidebar()}),
  btn('Удалить чат',async()=>{
    if(!confirm('Удалить историю чата?'))return
    await remove(c.id);chats=chats.filter(x=>x!==c)
    if(current===c)select(project)
    sidebar()
  },null,'danger item'))
}
function sidebar(){
  if(job)return toast('Дождитесь ответа или остановите агента')
  close()
  const box=el('div','','scroll'),search=el('input')
  search.placeholder='Поиск чатов'
  drawer.replaceChildren(row(el('h2','Codex'),btn('',close,'close','')),
    btn('Новый чат',()=>select(project),'edit'),search,box,btn('Настройки',settings,'settings'))
  search.oninput=()=>{
    box.replaceChildren()
    const matches=chats.filter(c=>projects.includes(c.project)&&c.title.toLowerCase().includes(search.value.toLowerCase())).sort((a,b)=>b.time-a.time)
    function group(title,items){
      if(items.length)box.append(el('h3',title))
      for(const c of items)box.append(row(btn(c.title,()=>select(c.project,c),null,'item grow'+(c===current?' active':'')),btn('',()=>chatMenu(c),'more','')))
    }
    group('Закреплённые',matches.filter(c=>c.pin))
    box.append(row(el('h3','Проекты'),btn('',projectMenu,'plus','')))
    for(const name of projects){
      box.append(btn(name,()=>select(name),'files','item'+(project===name?' active':'')))
      group('',matches.filter(c=>c.project===name&&!c.pin).slice(0,3))
    }
    group('Последние',matches.filter(c=>!c.pin))
  }
  search.oninput();drawer.showModal()
  drawer.querySelector('button').focus()
}
function host(){
  if(job)return toast('Агент работает')
  panel('Среда выполнения')
  sheet.append(el('p','Сервер · '+location.host),el('small','Локально — запустите Node.js на устройстве. Для удалённой работы откройте SSH-туннель на этот порт. Используйте отдельный порт для каждого сервера.'),
    el('small','Вставьте ссылку из консоли сервера или токен. Команды выполняются с правами владельца процесса.'))
  const token=field('Подключение','','password')
  sheet.append(primary('Подключиться',async()=>{
    const value=token.value.trim().split('#').pop()
    if(!/^[a-f0-9]{64}$/.test(value))return toast('Проверьте токен')
    sessionStorage.token=value
    await api({op:'projects'})
    location.reload()
  }))
}
function approval(tool,args,signal){
  if(localStorage.read==='1'&&['read','list'].includes(tool.name))return true
  return new Promise(resolve=>{
    panel('Разрешить действие?')
    const done=()=>sheet.close()
    sheet.addEventListener('close',()=>{signal.removeEventListener('abort',done);resolve(false)},{once:true})
    signal.addEventListener('abort',done,{once:true})
    const details=el('pre',JSON.stringify(args,null,2))
    details.className='review'
    sheet.append(el('p',project+' / '+(tool.source||tool.name)),details,
      el('small',tool.name==='shell'?'Команда имеет доступ за пределами проекта. Проверьте её целиком.':'Результат получит '+provider().name),
      primary('Разрешить один раз',()=>{resolve(true);done()}),btn('Отклонить',done,null,'full'))
  })
}
async function send(){
  if(job){job.abort();return}
  if(!prompt.value.trim())return
  if(!project)return projectMenu()
  if(!provider())return choose()
  const p=provider(),text=prompt.value.trim()
  if(!current){
    current={id:crypto.randomUUID(),title:text.slice(0,50),messages:[],project}
    chats.push(current);localStorage.chat=current.id
  }
  current.time=Date.now()
  const history=current.messages
  history.push({role:'user',text})
  prompt.value='';prompt.style.height=''
  job=new AbortController()
  const {signal}=job
  draw()
  const pending=el('small','Выполняется…')
  timeline.append(pending)
  let reply
  function append(m){
    history.push(m);timeline.insertBefore(article(m),pending)
    main.scrollTop=main.scrollHeight
  }
  try{
    await save(current)
    const tools=await toolsFor(project,mode,servers(),signal)
    const step=conversation(p,history,tools,signal,s=>{
      const stick=main.scrollHeight-main.clientHeight-main.scrollTop<90
      if(!reply){reply={role:'assistant',text:''};append(reply)}
      reply.text+=s
      pending.previousSibling.append(document.createTextNode(s))
      if(stick)main.scrollTop=main.scrollHeight
    })
    for(let i=0;i<20;i++){
      signal.throwIfAborted()
      const more=await step(async(name,args)=>{
        reply=null
        const tool=tools.find(t=>t.name===name)
        if(!tool)throw Error('Инструмент недоступен — '+name)
        signal.throwIfAborted()
        const allowed=await approval(tool,args,signal)
        signal.throwIfAborted()
        let result='Отклонено пользователем'
        if(allowed){
          try{result=JSON.stringify(await tool.run(args))}catch(e){result='Ошибка — '+e.message}
        }
        if(result.length>60000)result=result.slice(0,60000)+'… [обрезано]'
        append({role:'tool',title:(allowed?'✓ ':'× ')+(tool.source||name)+' '+(args.path||args.command||''),text:JSON.stringify(args,null,2)+'\n'+result})
        await save(current)
        return result
      })
      if(!more)break
      if(i===19)throw Error('Достигнут лимит в 20 шагов')
    }
  }catch(e){append({role:'error',text:signal.aborted?'Остановлено':e.message})}
  finally{job=null;draw();branch();await save(current)}
}
$('send').onclick=send
prompt.oninput=()=>{prompt.style.height='auto';prompt.style.height=Math.max(58,prompt.scrollHeight)+'px';buttons()}
prompt.onkeydown=e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!job&&(localStorage.enter==='1'||e.ctrlKey||e.metaKey)){e.preventDefault();send()}
}
$('menu').onclick=sidebar
$('title').onclick=()=>job?toast('Агент работает'):current?chatMenu(current):projectMenu()
$('project').onclick=projectMenu
$('host').onclick=host
label($('host'),'Окружение','host','down')
$('model').onclick=()=>job?toast('Агент работает'):choose()
$('mode').onclick=()=>{
  if(job)return toast('Агент работает')
  panel('Разрешения')
  for(const [id,title] of Object.entries(modes))sheet.append(btn(title+' · '+({read:'список и чтение',agent:'все инструменты',chat:'без инструментов'})[id],()=>{
    localStorage.mode=mode=id;buttons();close()
  },mode===id?'check':'shield'))
  sheet.append(btn('Настройки',settings,'settings'))
}
function insert(text){prompt.value+=text;prompt.oninput();prompt.focus()}
for(const [id,action] of Object.entries({terminal:'terminal',files:'files',changes:'git',branch:'git',plus:'attach'}))
  $(id).onclick=()=>job?toast('Дождитесь ответа или остановите агента'):!bench?projectMenu():action==='attach'?bench.files('',(path,s)=>insert('\n'+path+'\n```\n'+s+'\n```\n')):bench[action]()
for(const [i,s] of [['code','Объясни структуру проекта'],['search','Проверь последние изменения'],['terminal','Запусти тесты и разбери ошибки']])
  $('starters').append(btn(s,()=>insert(s),i))
let x
main.ontouchstart=e=>x=e.touches[0].clientX
main.ontouchend=e=>{if(x<25&&e.changedTouches[0].clientX-x>75)sidebar()}
buttons()
try{
  chats=await all()
  projects=await api({op:'projects'})
  const name=projects.includes(localStorage.project)?localStorage.project:projects[0]
  select(name,chats.find(c=>c.id===localStorage.chat&&c.project===name))
}catch(e){host();toast(e.message)}
