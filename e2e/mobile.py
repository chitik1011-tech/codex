from playwright.sync_api import sync_playwright
from pathlib import Path
import subprocess, tempfile, sys, os, shutil
from contextlib import ExitStack
from time import sleep

with ExitStack() as stack:
 root=stack.enter_context(tempfile.TemporaryDirectory())
 server=subprocess.Popen(['node','server.js',root],stdout=subprocess.PIPE,text=True,env={**os.environ,'PORT':'48236'})
 stack.callback(server.terminate)
 server.stdout.readline()
 url=server.stdout.readline().strip()
 pw=stack.enter_context(sync_playwright())
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
 p=b.new_page(viewport={'width':390,'height':844},has_touch=True,is_mobile=True)
 p.set_default_timeout(8000)
 errors=[]
 p.on('pageerror',lambda e: errors.append(str(e)))
 p.on('dialog',lambda d:d.accept())
 p.goto(url)
 p.wait_for_timeout(500)
 assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
 def click(s):p.get_by_text(s,exact=True).last.click()
 def field(s,v):p.get_by_label(s,exact=True).fill(v)
 def go(s):p.locator('#'+s).click()
 import time
 name='App'+str(int(time.time()))
 go('project');field('Новая папка проекта',name);click('Создать проект')
 go('files');click('Создать файл');field('Путь в проекте','test.txt');field('Редактор','hey');click('Сохранить')
 click('test.txt');assert p.locator('.code').input_value()=='hey'
 p.keyboard.press('Escape')
 go('terminal')
 p.locator('.xterm-helper-textarea').focus()
 p.keyboard.type('cat test.txt')
 p.keyboard.press('Enter')
 p.get_by_text('Завершить',exact=True).click()
 go('changes');click('Создать репозиторий');click('Индексировать всё')
 p.wait_for_timeout(250);click('Индекс')
 p.wait_for_function("document.querySelector('pre').textContent.includes('+hey')")
 p.keyboard.press('Escape')
 go('menu');click('Настройки')
 p.get_by_label('Оформление').select_option('Тёмная')
 p.keyboard.press('Escape');go('menu');p.wait_for_timeout(400);assert p.locator('#drawer').is_visible()
 assert not errors,errors
 print('OK')
