import {manager,enabled} from './plugins.js'
export function plugins(project){access(()=>manager(data,project))}
export function instructions(){return [localStorage.instructions,...enabled(data).map(p=>p.instructions)].filter(Boolean).join('\n')}
import {el,btn,row,panel,field,toast,primary,sheet,close} from './ui.js'
import {bases,models} from './providers.js'
import {unlock,seal} from './vault.js'
import {connect} from './tools.js'
let data,refresh
export const provider=()=>data?.providers.find(x=>x.id===localStorage.active)
export const servers=()=>[...(data?.servers||[]),...enabled(data).flatMap(p=>p.servers)]
const media=matchMedia('(prefers-color-scheme: dark)')
function theme(){
  const v=localStorage.theme
  document.documentElement.dataset.theme=v==='Тёмная'||(v!=='Светлая'&&media.matches)?'dark':'light'
}
media.onchange=theme
theme()
export function init(fn){refresh=fn}
export function access(next=settings){
  if(data)return next()
  const exists=!!localStorage.vault
  panel(exists?'Разблокировать':'Защитите ключи')
  sheet.append(el('small','Профили API и MCP шифруются на этом устройстве. Восстановить забытую фразу нельзя.'))
  const pass=field('Парольная фраза','','password')
  const again=exists?null:field('Повторите фразу','','password')
  const submit=async()=>{
    if(again&&(pass.value.length<12||pass.value!==again.value))return toast('Минимум 12 символов, обе фразы должны совпадать')
    data=await unlock(pass.value)
    if(!exists)await seal(data)
    refresh();next()
  }
  sheet.append(primary(exists?'Открыть':'Создать хранилище',submit))
  ;(again||pass).onkeydown=e=>{if(e.key==='Enter')submit()}
}
export function settings(){
  panel('Настройки')
  field('Оформление',localStorage.theme||'Системная',['Системная','Светлая','Тёмная']).onchange=e=>{localStorage.theme=e.target.value;theme()}
  field('Мои инструкции',localStorage.instructions||'','textarea').onchange=e=>localStorage.instructions=e.target.value
  field('Уведомления о задачах',localStorage.notify==='1','checkbox').onchange=async e=>{
    const f=e.target
    if(f.checked&&!window.CodexAndroid){
      if(!window.Notification||await Notification.requestPermission()!=='granted'){f.checked=false;toast('Уведомления недоступны')}
    }
    localStorage.notify=Number(f.checked)
  }
  field('Отправлять по Enter',localStorage.enter==='1','checkbox').onchange=e=>localStorage.enter=Number(e.target.checked)
  field('Разрешить агенту чтение и список файлов без запроса',localStorage.read==='1','checkbox').onchange=e=>localStorage.read=Number(e.target.checked)
  sheet.append(el('small','Запись, удаление, оболочка и вызовы MCP требуют подтверждения. Содержимое передаётся выбранному провайдеру.'))
  if(!data)sheet.append(btn('Открыть профили API и MCP',()=>access(),'lock'))
  else{
    for(const k of ['providers','servers']){
      sheet.append(el('h3',k==='providers'?'API-провайдеры':'MCP · Streamable HTTP'))
      for(const p of data[k])sheet.append(btn(p.name+' · '+(p.kind|| (p.enabled?'Вкл':'Выкл')),()=>profile(k,p),'edit'))
      sheet.append(btn(k==='providers'?'Добавить провайдера':'Добавить сервер',()=>profile(k),'plus'))
    }
    sheet.append(btn('Заблокировать хранилище',()=>location.reload(),'lock'))
  }
  sheet.append(el('small','Codex Mobile · 0.2 · независимый клиент'))
}
function json(s){
  const v=JSON.parse(s||'{}')
  if(!v||Array.isArray(v)||typeof v!=='object')throw Error('Нужен JSON-объект')
  return s
}
function profile(k,p={}){
  const ai=k==='providers'
  panel(ai?'API-провайдер':'Сервер MCP',settings)
  const name=field('Название',p.name)
  const kind=ai&&field('Протокол',p.kind||'Responses',Object.keys(bases))
  const url=field(ai?'Base URL с версией API':'URL MCP',p.base||p.url||(ai?bases.Responses:''),'url')
  if(ai)sheet.append(btn('Локальная модель · Ollama',()=>{
    url.value='http://127.0.0.1:11434/v1';kind.value='Chat';key.value=''
    if(!name.value)name.value='Ollama'
  },'host'))
  const key=ai&&field('API Key',p.key,'password')
  const headers=field('Дополнительные заголовки · JSON',p.headers||'{}','password')
  const read=()=>{
    const base=url.value.trim().replace(/\/+$/,'')
    new URL(base)
    return {name:name.value.trim()||new URL(base).hostname,id:p.id||crypto.randomUUID(),headers:json(headers.value),...(ai?{base,key:key.value.trim(),kind:kind.value}:{url:base})}
  }
  let list,model,effort,params,enabled,windowSize
  if(ai){
    list=field('Модели · по одной на строку',(p.list||[]).join('\n'),'textarea')
    model=field('Активная модель',p.model)
    kind.onchange=()=>{
      if(Object.values(bases).includes(url.value))url.value=bases[kind.value]
    }
    sheet.append(btn('Загрузить модели',async()=>{
      const ids=await models(read())
      list.value=[...new Set([...list.value.split('\n').filter(Boolean),...ids])].join('\n')
      if(!model.value)model.value=ids[0]||''
      toast('Получено моделей — '+ids.length)
    },'down'))
    effort=field('Reasoning effort',p.effort,['','none','minimal','low','medium','high','xhigh','max'])
    windowSize=field('Контекстное окно, токены · оценка',p.context||32000,'number')
    params=field('Параметры генерации · JSON',p.params||'{}','textarea')
  }else{
    enabled=field('Подключать в режиме агента',p.enabled,'checkbox')
    sheet.append(btn('Проверить инструменты',async()=>toast('Доступно — '+(await (await connect(read()))('tools/list',{})).tools.length),'check'))
  }
  async function save(remove){
    const next={...data,[k]:data[k].filter(x=>x.id!==p.id)}
    let item
    if(!remove){
      item=read()
      if(ai){
        const ids=[...new Set([model.value,...list.value.split('\n')].map(x=>x.trim()).filter(Boolean))]
        if(!ids.length)return toast('Укажите модель')
        if(!Number.isInteger(+windowSize.value)||+windowSize.value<1024)return toast('Контекст от 1024 токенов')
        Object.assign(item,{context:+windowSize.value,list:ids,model:ids[0],effort:effort.value,params:json(params.value)})
      }else item.enabled=enabled.checked
      next[k].push(item)
    }
    await seal(next)
    data=next
    if(ai)localStorage.active=item?.id||provider()?.id||data.providers[0]?.id||''
    refresh();settings()
  }
  sheet.append(primary('Сохранить',()=>save(false)))
  if(p.id)sheet.append(btn('Удалить профиль',()=>{if(confirm('Удалить профиль?'))return save(true)},null,'full danger'))
}
export function choose(){
  access(()=>{
    if(!data.providers.length)return profile('providers')
    panel('Модель')
    sheet.append(btn('Настроить провайдеров',settings,'settings'))
    const q=field('Поиск модели')
    const box=el('div')
    sheet.append(box)
    q.oninput=()=>{
      box.replaceChildren()
      for(const p of data.providers){
        box.append(el('h3',p.name+' · '+p.kind))
        for(const m of p.list.filter(x=>x.toLowerCase().includes(q.value.toLowerCase())))
          box.append(btn(m,async()=>{
            p.model=m;await seal(data);localStorage.active=p.id;refresh();close()
          },provider()===p&&p.model===m?'check':'code'))
      }
    }
    q.oninput()
  })
}
