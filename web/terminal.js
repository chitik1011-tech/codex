import {api} from './api.js'
import {panel,btn,el,sheet,close,row,toast} from './ui.js'

const active=new Map()
export async function terminal(project,command=''){
  const send=(op,args={})=>api({project,op,...args})
  let s=active.get(project)
  if(!s){
    const id=await send('ptyOpen')
    const term=new TermKit.Terminal({fontSize:13,fontFamily:'monospace',cursorBlink:true,scrollback:3000,theme:{background:'#161616'}})
    const fit=new TermKit.FitAddon()
    term.loadAddon(fit)
    const screen=el('div','','screen'),info=el('small','Bash')
    s={term,fit,screen,info,id,input:'',size:{},running:true}
    active.set(project,s)
    term.onData(data=>s.input+=data)
    term.onResize(({rows,cols})=>s.size={rows,cols})
    term.parser.registerOscHandler(777,data=>{info.textContent='Bash · PID '+s.pid+' · '+data;return true})
    const poll=async()=>{
      if(!s.running)return
      try{
        const args={id,input:s.input,...s.size}
        s.input='';s.size={}
        for(const m of await send('pty',args)){
          if(m.pid){s.pid=m.pid;info.textContent='Bash · PID '+m.pid}
          if(m.output)term.write(Uint8Array.from(atob(m.output),c=>c.charCodeAt(0)))
          if(m.exit!==undefined)info.textContent='Завершено · '+m.exit
          if(m.ended){term.writeln('\r\n'+m.error);s.running=false}
        }
        if(s.running)setTimeout(poll,screen.isConnected&&sheet.open?65:1200)
        else {active.delete(project);await send('closeSession',{id})}
      }catch(e){if(s.running)info.textContent=e.message;active.delete(project)}
    }
    s.poll=poll
  }
  panel('Терминал · '+(project||'Termux'))
  const {term,fit,screen,info,id}=s
  const keys=el('div','','keys')
  const input=v=>{s.input+=v;term.focus()}
  for(const [name,value] of Object.entries({'Esc':'\x1b','Tab':'\t','Ctrl C':'\x03','Ctrl D':'\x04','↑':'\x1b[A','↓':'\x1b[B','←':'\x1b[D','→':'\x1b[C','/':'/','-':'-','Процессы':'ps -ef\r'}))
    keys.append(btn(name,()=>input(value),null,''))
  sheet.append(screen,keys,row(info,btn('Завершить',async()=>{
    if(!confirm('Завершить этот Bash и его задачи?'))return
    s.running=false;active.delete(project);close();term.dispose();await send('closeSession',{id})
  },null,'danger')))
  if(!term.element){term.open(screen);s.poll()}
  const observer=new ResizeObserver(()=>{if(screen.offsetWidth)fit.fit()})
  observer.observe(screen)
  sheet.addEventListener('close',()=>observer.disconnect(),{once:true})
  fit.fit()
  term.focus()
  if(command)input(command+'\r')
}
export function github(project,refresh){
  panel('GitHub')
  sheet.append(el('small','Авторизация через GitHub CLI. Код устройства появится в терминале. Проверьте адрес github.com/login/device. При отсутствии системного хранилища gh может сохранить токен открытым текстом.'))
  sheet.append(btn('Войти через GitHub',()=>terminal(null,'gh auth login --hostname github.com --web --git-protocol https && gh auth setup-git'),'lock'),
    btn('Статус входа',()=>terminal(null,'gh auth status'),'host'),btn('Выйти',()=>terminal(null,'gh auth logout -h github.com'),'back'))
  const repo=el('input')
  repo.placeholder='owner/repository'
  const out=el('pre')
  out.hidden=true
  async function run(op,args={}){
    out.hidden=false;out.textContent='Выполняется…'
    const result=await api({project,op,...args})
    out.textContent=result.output||'Код '+result.exit
    if(!result.exit&&op==='clone')await refresh()
    return result
  }
  sheet.append(row(repo,btn('Клонировать',()=>run('clone',{repo:repo.value.trim()}),null,'primary')),out)
  if(!project)return
  sheet.append(el('h3',project))
  for(const [title,op] of [['Pull Requests','prs'],['Issues','issues'],['Просмотреть PR','pr'],['Diff PR','prDiff'],['Просмотреть issue','issue'],['Создать PR','newPR'],['Создать issue','newIssue']]){
    sheet.append(btn(title,async()=>{
      let args={}
      if(op.startsWith('new')){
        args.title=prompt('Заголовок')
        if(!args.title)return
        args.message=prompt('Описание')
        if(args.message===null||!confirm('Опубликовать на GitHub?'))return
      }else if(!op.endsWith('s')){
        args.number=Number(prompt('Номер'))
        if(!args.number)return
      }
      await run(op,args);out.scrollIntoView()
    },'branch'))
  }
}
