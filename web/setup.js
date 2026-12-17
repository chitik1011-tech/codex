import {el,btn,sheet,primary,toast} from './ui.js'

export function setup(){
  if(!window.CodexAndroid)return
  sheet.append(el('h3','1 · Подготовьте Termux'),
    el('p','Откройте актуальный Termux с пакетом com.termux и выполните команды ниже. Параметр allow-external-apps разрешает интеграцию приложениям, которым вы выдали RUN_COMMAND.'),
    el('pre',setupCommands),
    btn('Скопировать команды',async()=>{await navigator.clipboard.writeText(setupCommands);toast('Скопировано')},'code'),
    el('h3','2 · Дайте разрешение и запустите службу'),
    el('small','Первое нажатие запрашивает доступ. После выдачи нажмите повторно. В Termux распакуется встроенная версия службы и откроется Bash с адресом подключения.'),
    primary('Запустить в Termux',()=>{
      if(!confirm('Запустить локальную службу Codex в Termux? Она получит доступ к файлам и командам Termux.'))return
      try{CodexAndroid.startTermux();toast('Проверьте разрешения и окно Termux')}catch(e){toast(e.message)}
    }),
    el('h3','3 · Скопируйте полную ссылку из Termux'))
}
const setupCommands=`pkg install nodejs-lts python python-pip git gh bash tar
mkdir -p ~/.termux
sed -i '/^allow-external-apps[[:space:]]*=/d' ~/.termux/termux.properties 2>/dev/null || true
echo 'allow-external-apps=true' >> ~/.termux/termux.properties
termux-reload-settings`
export function notify(text){
  if(localStorage.notify!=='1')return
  try{
    if(window.CodexAndroid)CodexAndroid.taskDone()
    else if(window.Notification?.permission==='granted')new Notification('Codex Mobile',{body:text})
  }catch(e){toast(e.message)}
}
