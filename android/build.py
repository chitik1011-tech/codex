"""Build the Android WebView host from the same web modules and Termux service."""
from pathlib import Path
import base64, re,struct,hashlib,zlib,io,zipfile,datetime,os,tarfile,subprocess
web=Path('web')
js=''
for name in 'api ui history vault providers tools plugins settings workbench terminal setup app'.split():
 s=(web/(name+'.js')).read_text()
 names=re.findall(r'^export (?:async )?(?:function\*?|const) ([\w$]+)',s,re.M)
 if name=='ui':names.append('drawer')
 s=re.sub(r"import (\{.*?\}) from './(\w+).js'",r'const \1=module_\2',s).replace('export ','')
 if name=='settings':s=s.replace("()=>location.reload()","()=>{data=null;refresh();close()}")
 js+='const module_'+name+'=('+('async ' if name=='app' else '')+'()=>{\n'+s+'\nreturn {'+','.join(names)+'}\n})();\n'
js='/*'+Path('XTERM-LICENSE').read_text()+'*/\n(()=>{'+(web/'xterm.js').read_text()+'})();\n'+js
subprocess.run(['node','--check'],input=js.encode(),check=True)
template=re.sub('<link [^>]+>|<script src="/xterm.js"[^>]+></script>','',(web/'index.html').read_text())
html=template.replace('</head>','<style>'+(web/'style.css').read_text()+(web/'xterm.css').read_text()+'</style></head>').replace('/icon.svg','data:image/png;base64,'+base64.b64encode((web/'small.png').read_bytes()).decode()).replace('<script type="module" src="/app.js"></script>','<script>'+js+'</script>')
assert '\0' not in html and html.count('</script>')==1
def mutf(s):
 raw=s.encode('utf-16le')
 return raw.decode('utf-16le').encode() if len(raw)==len(s)*2 else b''.join(chr(v[0]).encode('utf-8','surrogatepass') for v in struct.iter_unpack('<H',raw))
archive=io.BytesIO()
with tarfile.open(fileobj=archive,mode='w:gz') as tar:
 for name in ['server.js','package.json','workspace.js','projects.js','sessions.js','terminal.py']:
  tar.add(name)
bootstrap="""set -eu
umask 077
cd "$HOME"
mkdir -p .codex-mobile
target=$(mktemp -d "$HOME/.codex-mobile/service.XXXXXXXX")
cd "$target"
printf '%s' 'PAYLOAD' | base64 -d | tar xzf -
exec node server.js""".replace('PAYLOAD',base64.b64encode(archive.getvalue()).decode())
assert len(bootstrap)<120000
pack=lambda fmt,*v:struct.pack('<'+fmt,*v)
def I(*v):return pack('I'*len(v),*v)
def H(*v):return pack('H'*len(v),*v)
def pad(s):return s+b'\0'*(-len(s)%4)
def u(n):return bytes([n]) if n<128 else bytes([128|n&127])+u(n>>7)
def lp(b):return I(len(b))+b
def idx(a,x):
 if x not in a:a.append(x)
 return a.index(x)
N=0xffffffff
pkg='tech.chitik1011.codexmobile.local'
def manifest():
 attrs={'windowSoftInputMode':0x101022b,'theme':0x1010000,'label':0x1010001,'name':0x1010003,'exported':0x1010010,'minSdkVersion':0x101020c,'versionCode':0x101021b,'versionName':0x101021c,'targetSdkVersion':0x1010270,'allowBackup':0x1010280,'usesCleartextTraffic':0x10104ec}
 a=list(attrs)
 ix=lambda x:idx(a,x)
 prefix=ix('android');ns=ix('http://schemas.android.com/apk/res/android')
 def chunk(t,head,body):return H(t,8+len(head))+I(8+len(head)+len(body))+head+body
 def node(t,b):return chunk(t,I(1,N),b)
 def tag(name,args={},children=b''):
  label=I(N,ix(name));data=b''
  for k in sorted(args,key=lambda k:attrs.get(k,N)):
   v=args[k]
   typ=(3 if isinstance(v,str) else 1 if k=='theme' else 18 if isinstance(v,bool) else 16)
   val=ix(v) if typ==3 else (N if v is True else int(v))
   data+=I(ns if k in attrs else N,ix(k),val if typ==3 else N,8+(typ<<24),val)
  return node(0x102,label+H(20,20,len(args),0,0,0)+data)+children+node(0x103,label)
 launcher=tag('intent-filter',{},tag('action',{'name':'android.intent.action.MAIN'})+tag('category',{'name':'android.intent.category.LAUNCHER'}))
 activity=tag('activity',{'name':pkg+'.MainActivity','exported':True,'windowSoftInputMode':16},launcher)
 app=tag('application',{'label':'Codex Mobile','theme':0x1030241,'allowBackup':False,'usesCleartextTraffic':True},activity)
 doc=tag('manifest',{'package':pkg,'versionCode':2,'versionName':'0.2.0'},tag('uses-sdk',{'minSdkVersion':26,'targetSdkVersion':34})+tag('uses-permission',{'name':'android.permission.INTERNET'})+tag('uses-permission',{'name':'com.termux.permission.RUN_COMMAND'})+tag('uses-permission',{'name':'android.permission.POST_NOTIFICATIONS'})+tag('queries',{},tag('package',{'name':'com.termux'}))+app)
 off=[];data=b''
 for x in a:off.append(len(data));data+=H(len(x))+x.encode('utf-16le')+H(0)
 pool=chunk(1,I(len(a),0,0,28+4*len(a),0),I(*off)+pad(data))
 return chunk(3,b'',pool+chunk(0x180,b'',I(*attrs.values()))+node(0x100,I(prefix,ns))+doc+node(0x101,I(prefix,ns)))
def dex():
 A='Landroid/app/Activity;';M='L'+pkg.replace('.','/')+'/MainActivity;'
 W='Landroid/webkit/WebView;';S='Landroid/webkit/WebSettings;';C='Landroid/webkit/WebChromeClient;'
 B='Landroid/os/Bundle;';T='Ljava/lang/String;';V='V'
 methods=[]
 def method(cls,name,ret,*args):
  m=(cls,name,(ret,args));methods.append(m);return m
 ai=method(A,'<init>',V);mi=method(M,'<init>',V)
 ac=method(A,'onCreate',V,B);mc=method(M,'onCreate',V,B)
 setview=method(A,'setContentView',V,'Landroid/view/View;')
 wi=method(W,'<init>',V,'Landroid/content/Context;');gs=method(W,'getSettings',S)
 sj=method(S,'setJavaScriptEnabled',V,'Z');sd=method(S,'setDomStorageEnabled',V,'Z')
 ci=method(C,'<init>',V);sc=method(W,'setWebChromeClient',V,C)
 load=method(W,'loadDataWithBaseURL',V,T,T,T,T,T)
 J='Landroid/webkit/JavascriptInterface;';R='Ljava/lang/Runnable;';O='Ljava/lang/Object;'
 Context='Landroid/content/Context;';Seq='Ljava/lang/CharSequence;';intent='Landroid/content/Intent;'
 arr='[Ljava/lang/String;';component='Landroid/content/ComponentName;'
 channel='Landroid/app/NotificationChannel;';manager='Landroid/app/NotificationManager;'
 notif='Landroid/app/Notification;';builder='Landroid/app/Notification$Builder;'
 bridge=method(W,'addJavascriptInterface',V,O,T)
 startMethod=method(M,'startTermux',V);run=method(M,'run',V);done=method(M,'taskDone',V)
 dispatch=method(A,'runOnUiThread',V,R)
 check=method(Context,'checkSelfPermission','I',T);ask=method(A,'requestPermissions',V,arr,'I')
 newIntent=method(intent,'<init>',V,T);target=method(intent,'setClassName',intent,T,T)
 putstr=method(intent,'putExtra',intent,T,T);putargs=method(intent,'putExtra',intent,T,arr)
 putbool=method(intent,'putExtra',intent,T,'Z')
 service=method(Context,'startService',component,intent)
 getmanager=method(Context,'getSystemService',O,T)
 newchannel=method(channel,'<init>',V,T,Seq,'I')
 register=method(manager,'createNotificationChannel',V,channel)
 newbuilder=method(builder,'<init>',V,Context,T)
 seticon=method(builder,'setSmallIcon',builder,'I')
 title=method(builder,'setContentTitle',builder,Seq)
 message=method(builder,'setContentText',builder,Seq)
 build=method(builder,'build',notif)
 send=method(manager,'notify',V,'I',notif)
 Picker=M.replace('MainActivity','Picker')
 Params='Landroid/webkit/WebChromeClient$FileChooserParams;'
 Callback='Landroid/webkit/ValueCallback;'
 pickerInit=method(Picker,'<init>',V,M)
 show=method(Picker,'onShowFileChooser','Z',W,Callback,Params)
 pickIntent=method(Params,'createIntent',intent)
 parse=method(Params,'parseResult','[Landroid/net/Uri;','I',intent)
 startActivity=method(A,'startActivityForResult',V,intent,'I')
 onResult=method(M,'onActivityResult',V,'I','I',intent)
 superResult=method(A,'onActivityResult',V,'I','I',intent)
 receive=method(Callback,'onReceiveValue',V,O)
 fields=[(M,'pending',Callback),(Picker,'owner',M)]
 perm='com.termux.permission.RUN_COMMAND'
 post='android.permission.POST_NOTIFICATIONS'
 extra='com.termux.RUN_COMMAND_'
 constants=['CodexAndroid',perm,post,'com.termux.RUN_COMMAND','com.termux','com.termux.app.RunCommandService',extra+'PATH','/data/data/com.termux/files/usr/bin/bash',extra+'ARGUMENTS','-lc',bootstrap,extra+'BACKGROUND',extra+'SESSION_ACTION','0','notification','tasks','Codex Mobile','Задача завершена. Проверьте результат в чате.']
 url='http://127.0.0.1:4317/'
 short=lambda p:''.join('L' if x[0]=='[' else x[0] for x in (p[0],*p[1]))
 proto=sorted(set(x[2] for x in methods))
 types=sorted(set([R,J]+[m[0] for m in methods]+[x for r,args in proto for x in (r,*args)]))
 strings=sorted(set(types+['pending','owner']+constants+[short(p) for p in proto]+[m[1] for m in methods]+[html,url,'text/html','UTF-8']))
 methods.sort()
 si=strings.index;ti=types.index;pi=proto.index;mid=methods.index
 so=112;to=so+4*len(strings);po=to+4*len(types);fo=po+12*len(proto);mo=fo+16;co=mo+8*len(methods);start=co+64
 data=bytearray()
 def pos():return start+len(data)
 def put(b):
  off=pos();data.extend(b);return off
 def align():put(b'\0'*(-pos()%4))
 maps=[(0,1,0),(1,len(strings),so),(2,len(types),to),(3,len(proto),po),(4,2,fo),(5,len(methods),mo),(6,2,co)]
 maps.append((0x2002,len(strings),pos()))
 strids=b''.join(I(put(u(len(x.encode('utf-16le'))//2)+mutf(x)+b'\0')) for x in strings)
 align()
 lists=sorted(set(args for r,args in proto if args)|{(R,)})
 maps.append((0x1001,len(lists),pos()))
 offsets={args:put(pad(I(len(args))+H(*map(ti,args)))) for args in lists}
 def invoke(op,m,*regs):return [op+(len(regs)<<12),mid(m),sum(r<<(4*i) for i,r in enumerate(regs))]
 def code(reg,ins,outs,words):
  align();return put(H(reg,ins,outs,0)+I(0,len(words))+H(*words))
 maps.append((0x2001,8,pos()))
 init=code(1,1,1,invoke(0x70,ai,0)+[14])
 words=invoke(0x6f,ac,6,7)+[0x22,ti(W)]+invoke(0x70,wi,0,6)+invoke(0x6e,gs,0)+[0x10c,0x1212]+invoke(0x6e,sj,1,2)+invoke(0x6e,sd,1,2)+[0x122,ti(Picker)]+invoke(0x70,pickerInit,1,6)+invoke(0x6e,sc,0,1)+invoke(0x6e,setview,6,0)
 def string(n,x):return [0x1a+(n<<8),si(x)]
 def call(m,*regs):return invoke(0x6e,m,*regs)
 def direct(m,*regs):return invoke(0x70,m,*regs)
 def new(r,t):return [0x22+(r<<8),ti(t)]
 def pair(a,b):return string(2,a)+string(3,b)+[0x2024,ti(arr),0x32,0x30c]
 # v6 is the Activity. Only fixed operations are exposed to the embedded document.
 words+=string(1,'CodexAndroid')+call(bridge,0,6,1)
 for n,x in enumerate([url,html,'text/html','UTF-8',url],1):words.extend(string(n,x))
 words.extend([0x674,mid(load),0,14])
 create=code(8,2,6,words)
 launch=code(1,1,2,call(dispatch,0,0)+[14])
 # request both permissions on first tap and start on the next tap
 request=pair(perm,post)+[0x1112]+call(ask,6,3,1)+[14]
 w=string(0,perm)+call(check,6,0)+[0x0a,0x38,2+len(request)]+request
 w+=new(0,intent)+string(1,'com.termux.RUN_COMMAND')+direct(newIntent,0,1)
 w+=string(1,'com.termux')+string(2,'com.termux.app.RunCommandService')+call(target,0,1,2)
 w+=string(1,extra+'PATH')+string(2,'/data/data/com.termux/files/usr/bin/bash')+call(putstr,0,1,2)
 w+=string(1,extra+'ARGUMENTS')+pair('-lc',bootstrap)+call(putargs,0,1,3)
 w+=string(1,extra+'BACKGROUND')+[0x212]+call(putbool,0,1,2)
 w+=string(1,extra+'SESSION_ACTION')+string(2,'0')+call(putstr,0,1,2)
 w+=call(service,6,0)+[14]
 runCode=code(7,1,3,w)
 w=string(0,'notification')+call(getmanager,6,0)+[0x0c,0x1f,ti(manager)]
 w+=new(1,channel)+string(2,'tasks')+string(3,'Codex Mobile')+[0x3412]+direct(newchannel,1,2,3,4)+call(register,0,1)
 w+=new(1,builder)+direct(newbuilder,1,6,2)+[0x414,0x009b,0x0108]+call(seticon,1,4)+call(title,1,3)
 w+=string(3,'Задача завершена. Проверьте результат в чате.')+call(message,1,3)+call(build,1)+[0x20c,0x1312]+call(send,0,3,2)+[14]
 notifyCode=code(7,1,4,w)
 # Picker(Activity owner) and the standard single document result path
 pc=code(2,2,1,direct(ci,0)+[0x015b,1,14])
 # v2=this, v3=WebView, v4=ValueCallback, v5=FileChooserParams
 w=[0x2054,1,0x045b,0]+call(pickIntent,5)+[0x10c,0x1312]+call(startActivity,0,1,3)+[0x1012,0x0f]
 showCode=code(6,4,3,w)
 # v2=this, v3=request, v4=result, v5=intent
 w=invoke(0x6f,superResult,2,3,4,5)+[0x2054,0]
 result=invoke(0x71,parse,4,5)+[0x10c]+invoke(0x72,receive,0,1)+[0x112,0x215b,0]
 resultCode=code(6,4,4,w+[0x38,2+len(result)]+result+[14])
 align();maps.append((0x2004,1,pos()))
 ann=put(b'\x01'+u(ti(J))+u(0))
 align();maps.append((0x1003,1,pos()))
 aset=put(I(1,ann))
 maps.append((0x2006,1,pos()))
 directory=put(I(0,0,2,0,mid(startMethod),aset,mid(done),aset))
 maps.append((0x2000,2,pos()))
 classdata=bytes([0,1,1,5,0,1])+u(mid(mi))+u(0x10001)+u(init)
 last=0
 for m,flag,address in sorted([(onResult,4,resultCode),(mc,4,create),(startMethod,1,launch),(run,1,runCode),(done,1,notifyCode)]):
  classdata+=u(mid(m)-last)+u(flag)+u(address)
  last=mid(m)
 cd=put(classdata)
 pdata=put(bytes([0,1,1,1,1,1])+u(mid(pickerInit))+u(0x10001)+u(pc)+u(mid(show))+u(1)+u(showCode))
 align();mp=pos();maps.append((0x1000,1,mp))
 put(I(len(maps))+b''.join(H(t,0)+I(n,o) for t,n,o in maps))
 body=I(pos(),112,0x12345678,0,0,mp,len(strings),so,len(types),to,len(proto),po,2,fo,len(methods),mo,2,co,len(data),start)
 body+=strids+I(*map(si,types))+b''.join(I(si(short(p)),ti(p[0]),offsets.get(p[1],0)) for p in proto)
 body+=b''.join(H(ti(c),ti(t))+I(si(n)) for c,n,t in fields)
 body+=b''.join(H(ti(c),pi(p))+I(si(n)) for c,n,p in methods)+I(ti(M),1,ti(A),offsets[(R,)],N,directory,cd,0)+I(ti(Picker),1,ti(C),0,N,0,pdata,0)+data
 body=hashlib.sha1(body).digest()+body
 return b'dex\n035\0'+I(zlib.adler32(body))+body
from cryptography import x509
from cryptography.hazmat.primitives import hashes,serialization
from cryptography.hazmat.primitives.asymmetric import rsa,padding
from cryptography.x509.oid import NameOID
def sign():
 keyfile=Path(os.environ['ANDROID_KEY'])
 if keyfile.exists():
  key=serialization.load_pem_private_key(keyfile.read_bytes(),password=None)
 else:
  key=rsa.generate_private_key(public_exponent=65537,key_size=3072)
  with os.fdopen(os.open(keyfile,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600),'wb') as stream:
   stream.write(key.private_bytes(serialization.Encoding.PEM,serialization.PrivateFormat.PKCS8,serialization.NoEncryption()))
 name=x509.Name([x509.NameAttribute(NameOID.COMMON_NAME,'Codex Mobile Alpha')])
 cert=x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key()).serial_number(int.from_bytes(hashlib.sha256(key.public_key().public_bytes(serialization.Encoding.DER,serialization.PublicFormat.SubjectPublicKeyInfo)).digest()[:16],'big')).not_valid_before(datetime.datetime(2025,1,1)).not_valid_after(datetime.datetime(2055,1,1)).sign(key,hashes.SHA256())
 der=serialization.Encoding.DER
 pub=key.public_key().public_bytes(der,serialization.PublicFormat.SubjectPublicKeyInfo)
 f=io.BytesIO()
 with zipfile.ZipFile(f,'w',zipfile.ZIP_DEFLATED) as z:
  z.writestr('AndroidManifest.xml',manifest())
  z.writestr('classes.dex',dex())
 raw=f.getvalue();e=raw[-22:];off=struct.unpack_from('<I',e,16)[0]
 sha=lambda x:hashlib.sha256(x).digest()
 digest=sha(b'\x5a'+I(3)+b''.join(sha(b'\xa5'+lp(x)) for x in (raw[:off],raw[off:-22],e)))
 alg=I(0x103)
 signed=lp(lp(alg+lp(digest)))+lp(lp(cert.public_bytes(der)))+lp(b'')
 sig=key.sign(signed,padding.PKCS1v15(),hashes.SHA256())
 signer=lp(signed)+lp(lp(alg+lp(sig)))+lp(pub)
 value=I(0x7109871a)+lp(lp(signer))
 Q=lambda n:pack('Q',n)
 pair=Q(len(value))+value
 size=Q(len(pair)+24)
 block=size+pair+size+b'APK Sig Block 42'
 apk=raw[:off]+block+raw[off:-22]+e[:16]+I(off+len(block))+e[20:]
 Path('Codex-Mobile-0.2.apk').write_bytes(apk)
sign()
