import {api} from './api.js'
import {btn,el,row,panel,field,toast,primary,sheet,close} from './ui.js'

export function workbench(project,refresh){
  const run=(op,args={},signal)=>api({...args,project,op},signal)
  async function files(path='',attach){
    const listing=await run('list',{path})
    const up=()=>files(path.split('/').slice(0,-1).join('/'),attach)
    panel((attach?'Вложить · ':'')+project+'/'+path,path?up:null)
    if(!attach)sheet.append(btn('Поиск в проекте',find,'search'),btn('Создать файл',()=>editor(path?path+'/':'',null,()=>files(path)),'plus'))
    if(!attach){
      const file=el('input')
      file.type='file'
      file.hidden=true
      file.onchange=async()=>{
        const f=file.files[0]
        if(!f)return
        if(f.size>1048576)return toast('Лимит 1 МиБ')
        const content=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer())
        if(content.includes('\0'))return toast('Нужен текстовый файл')
        editor([path,f.name].filter(Boolean).join('/'),null,()=>files(path))
        sheet.querySelector('.code').value=content
      }
      sheet.append(file,btn('Импортировать текстовый файл',()=>file.click(),'file'))
    }
    for(const entry of listing){
      const target=[path,entry.name].filter(Boolean).join('/')
      sheet.append(btn(entry.name,async()=>{
        if(entry.dir)return files(target,attach)
        const f=await run('read',{path:target})
        if(attach){attach(target,f.content);close()}
        else editor(target,f,()=>files(path))
      },entry.dir?'files':'file'))
    }
    if(!listing.length)sheet.append(el('small','Папка пуста'))
  }
  function editor(path,f,back,conflict=false){
    panel(f?path:'Новый файл',conflict?git:back)
    const name=!f&&field('Путь в проекте',path)
    const edit=el('textarea','','code')
    edit.ariaLabel='Редактор'
    edit.value=f?.content||''
    const crlf=f?.content.includes('\r\n')
    edit.spellcheck=false
    edit.wrap='off'
    edit.autocapitalize='off'
    sheet.append(edit,primary('Сохранить',async()=>{
      await run('write',{path:f?path:name.value,content:crlf?edit.value.replaceAll('\n','\r\n'):edit.value,hash:f?.hash||null})
      await back();toast('Сохранено')
    }))
    if(f&&!conflict)sheet.append(btn('Удалить файл',async()=>{
      if(confirm('Удалить '+path+'?')){await run('delete',{path,hash:f.hash});await back()}
    },null,'danger full'))
  }
  function git(){
    panel('Git · '+project)
    const bar=el('div'),out=el('pre')
    const actions=el('div')
    sheet.append(bar,out,actions)
    async function show(op,message){
      const {exit,output}=await run(op,{message})
      out.replaceChildren()
      for(const line of output.split('\n'))out.append(el('div',line,line.startsWith('+')?'add':line.startsWith('-')?'minus':''))
      if(!output)out.textContent=exit?'Код '+exit:'Нет изменений'
      actions.replaceChildren()
      if(op==='status'&&exit)actions.append(primary('Создать репозиторий',()=>show('init')))
      else{
        actions.append(btn('Индексировать всё',async()=>{if(confirm('Выполнить git add -A, включая новые файлы?'))await show('add')},'plus'))
        const msg=field('Сообщение коммита','','text',actions)
        actions.append(primary('Создать коммит из индекса',()=>msg.value.trim()?show('commit',msg.value):toast('Введите сообщение')))
      }
      if(['init','commit','add'].includes(op)&&!exit){refresh();await show('status');toast('Готово')}
    }
    for(const [op,title] of Object.entries({status:'Статус',diff:'Diff',staged:'Индекс',log:'Лог'}))bar.append(btn(title,()=>show(op),null,''))
    sheet.append(btn('Контрольные точки',checkpoints,'back'))
    for(const [title,op] of [['Ветки','branches'],['Создать ветку','newBranch'],['Pull · fast-forward','pull'],['Push','push'],['Конфликты','conflicts']]){
      sheet.append(btn(title,async()=>{
        if(['pull','push'].includes(op)&&!confirm(title+' · '+project+'?'))return
        const branch=op==='newBranch'?prompt('Название ветки'):undefined
        if(op==='newBranch'&&!branch)return
        const result=await run(op,{branch})
        out.textContent=result.output||'Код '+result.exit
        actions.replaceChildren()
        if(!result.exit&&['branches','conflicts'].includes(op)){
          for(const name of result.output.split('\n').filter(Boolean))actions.append(btn(name,async()=>{
            if(op==='branches'){
              const r=await run('switch',{branch:name})
              if(r.exit)return toast(r.output)
              refresh();return git()
            }
            editor(name,await run('read',{path:name}),async()=>{
              if(confirm('Отметить файл как разрешённый и добавить в индекс?'))await run('stage',{path:name})
              return git()
            },true)
          },op==='branches'?'branch':'edit'))
        }
        refresh();out.scrollIntoView()
      },'branch'))
    }
    return show('status')
  }
  async function checkpoints(){
    panel('Контрольные точки',git)
    sheet.append(el('small','Снимок обычных файлов, включая неотслеживаемые. Не включает .git, node_modules, .venv, .gradle, .codex-mobile и __pycache__. Лимит 32 МиБ.'))
    sheet.append(primary('Создать точку',async()=>{
      const title=prompt('Название','Вручную')
      if(title){await run('snapshot',{title});await checkpoints()}
    }))
    for(const {id,title} of await run('snapshots')){
      sheet.append(el('h3',new Date(Number(id.split('-')[0])).toLocaleString()),
        row(btn(title,async()=>{
          if(!confirm('Заменить файлы проекта и удалить добавленные после этой точки? Сначала будет создана резервная точка.'))return
          await run('restore',{id});await checkpoints();toast('Восстановлено')
        },'back','item grow'),btn('Удалить',async()=>{
          if(confirm('Удалить точку?')){await run('dropSnapshot',{id});await checkpoints()}
        },null,'danger')))
    }
  }
  async function find(){
    panel('Поиск в проекте',()=>files())
    const query=field('Текст')
    const results=el('div')
    sheet.append(primary('Найти',async()=>{
      const found=await run('search',{query:query.value})
      results.replaceChildren(el('small','Найдено — '+found.length+' · максимум 150'))
      for(const {path,line,text} of found)results.append(btn(path+':'+line+' · '+text,async()=>{
        const f=await run('read',{path})
        editor(path,f,find)
        const area=sheet.querySelector('.code')
        const pos=area.value.split('\n').slice(0,line-1).join('\n').length+(line>1?1:0)
        area.focus();area.setSelectionRange(pos,pos+text.length)
      },'file'))
    }),results)
  }
  return {files,git,checkpoints,find}
}
