import {el,btn,sheet,panel,field,toast,primary,row} from './ui.js'
import {seal} from './vault.js'
import {api} from './api.js'

export function parsePack(raw){
  const obj=JSON.parse(raw)
  if(!obj||typeof obj!=='object'||Array.isArray(obj))throw Error('Нужен JSON-объект')
  const servers=Object.entries(obj.mcpServers||{}).map(([name,s])=>{
    if(s.command){
      if(typeof s.command!=='string'||!Array.isArray(s.args||[])||!(s.args||[]).every(x=>typeof x==='string'))throw Error('Неверные параметры stdio')
      return {name,command:s.command,args:s.args||[],env:s.env||{},enabled:true}
    }
    new URL(s.url)
    return {name,url:s.url,headers:JSON.stringify(s.headers||{}),enabled:true}
  })
  const instructions=[obj.instructions,...(obj.skills||[])].filter(Boolean).join('\n')
  if(!instructions&&!servers.length)throw Error('Укажите mcpServers, instructions или skills')
  return {servers,instructions}
}
export function manager(data,project){
  data.plugins??=[]
  const list=()=>manager(data,project)
  async function change(pack,remove=false){
    const plugins=data.plugins.filter(x=>x.id!==pack.id)
    if(!remove)plugins.push(pack)
    await seal({...data,plugins});data.plugins=plugins;list()
  }
  function edit(pack={},skill=false){
    panel(pack.id?'Настроить плагин':skill?'Установить Skill':'Импорт JSON',list)
    const name=field('Название',pack.name||'')
    const raw=field(skill?'Инструкции SKILL.md':'Конфигурация плагина или MCP',pack.raw||'','textarea')
    raw.rows=9
    raw.placeholder=skill?'# Инструкции':JSON.stringify({mcpServers:{},skills:[],instructions:''},null,2)
    const file=el('input')
    file.type='file';file.accept=skill?'.md,text/markdown':'.json,application/json'
    file.onchange=async()=>{
      const f=file.files[0]
      if(!f)return
      raw.value=await f.text()
      if(!name.value)name.value=f.name
    }
    sheet.append(file)
    if(skill&&project)sheet.append(btn('Из файла проекта',async()=>{
      const path=prompt('Путь в проекте','SKILL.md')
      if(path)raw.value=(await api({op:'read',path,project})).content
    },'files'))
    sheet.append(el('small','После включения команды stdio запускаются в проекте с правами Termux. Проверьте конфигурацию. При обновлении плагин отключается.'))
    sheet.append(primary(pack.id?'Обновить':'Установить',async()=>{
      if(!name.value.trim()||!raw.value.trim())return toast('Укажите название и содержимое')
      if(!skill)parsePack(raw.value)
      await change({id:pack.id||crypto.randomUUID(),name:name.value,skill,raw:raw.value,enabled:false})
    }))
    if(pack.id)sheet.append(btn('Удалить',()=>{if(confirm('Удалить плагин?'))return change(pack,true)},null,'danger full'))
  }
  panel('Plugins')
  sheet.append(btn('Установить плагин или MCP из JSON',()=>edit(),'plus'),btn('Добавить Skill · SKILL.md',()=>edit({},true),'file'),el('h3','Установленные'))
  for(const p of data.plugins)sheet.append(row(btn(p.name,()=>edit(p,p.skill),'settings','item grow'),btn(p.enabled?'Вкл':'Выкл',()=>{
    if(!p.enabled&&!confirm('Разрешить инструкции и запуск настроенных серверов '+p.name+' для задач агента?'))return
    return change({...p,enabled:!p.enabled})
  },null,p.enabled?'active':'')))
}
export function enabled(data){
  return (data?.plugins||[]).filter(p=>p.enabled).map(p=>p.skill?{instructions:p.raw,servers:[]}:parsePack(p.raw))
}
