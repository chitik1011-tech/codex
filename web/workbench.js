import {api} from './api.js'
import {btn,el,row,panel,field,toast,primary,sheet,close} from './ui.js'

export function workbench(project,refresh){
  const run=(op,args={},signal)=>api({...args,project,op},signal)
  async function files(path='',attach){
    const listing=await run('list',{path})
    const up=()=>files(path.split('/').slice(0,-1).join('/'),attach)
    panel((attach?'Вложить · ':'')+project+'/'+path,path?up:null)
    if(!attach)sheet.append(btn('Создать файл',()=>editor(path?path+'/':'',null,()=>files(path)),'plus'))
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
  function editor(path,f,back){
    panel(f?path:'Новый файл',back)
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
    if(f)sheet.append(btn('Удалить файл',async()=>{
      if(confirm('Удалить '+path+'?')){await run('delete',{path});await back()}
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
    return show('status')
  }
  const logs=[]
  let running
  function terminal(){
    panel('Терминал · '+project)
    sheet.append(el('small','Каждая команда запускается в корне проекта в отдельной оболочке. Лимит 60 с.'))
    const out=el('pre'),input=el('input')
    input.placeholder='Введите команду'
    input.autocapitalize='off'
    input.spellcheck=false
    const action=btn('',submit,'send','primary')
    function display(){
      out.textContent=logs.join('\n')||'$'
      out.scrollTop=out.scrollHeight
      action.disabled=!!running
    }
    async function submit(){
      if(!input.value.trim()||running)return
      const command=input.value
      input.value=''
      logs.push('$ '+command);running=true;display()
      try{
        const r=await run('shell',{command})
        logs.push(r.output+'\n[exit '+r.exit+']')
      }catch(e){logs.push(e.message)}
      finally{running=false;display();refresh()}
    }
    sheet.append(out,row(input,action),btn('Очистить',()=>{logs.length=0;display()}))
    input.onkeydown=e=>{if(e.key==='Enter')submit()}
    display();input.focus()
  }
  return {files,git,terminal}
}
