import struct,hashlib,zipfile,zlib
from cryptography import x509
from cryptography.hazmat.primitives import serialization,hashes
from cryptography.hazmat.primitives.asymmetric import padding
f='Codex-Mobile-0.2.apk'
b=open(f,'rb').read()
def num(buf,i=0,n=4):return int.from_bytes(buf[i:i+n],'little')
def take(x):
 l=num(x);assert len(x)>=4+l
 return x[4:l+4],x[l+4:]
def one(x):
 a,b=take(x);assert not b;return a
end=b[-22:];cd=num(end,16)
assert b[cd-16:cd]==b'APK Sig Block 42'
start=cd-8-num(b,cd-24,8)
assert num(b,start,8)==cd-start-8 and num(b,start+8,8)==cd-start-40
assert num(b,start+16)==0x7109871a
signer=one(one(b[start+20:cd-24]))
signed,rest=take(signer);sigs,rest=take(rest);pub=one(rest)
digests,rest=take(signed);certs,rest=take(rest);assert one(rest)==b''
key=x509.load_der_x509_certificate(one(certs)).public_key()
assert key.public_bytes(serialization.Encoding.DER,serialization.PublicFormat.SubjectPublicKeyInfo)==pub
assert num(one(sigs))==num(one(digests))==0x103
key.verify(one(one(sigs)[4:]),signed,padding.PKCS1v15(),hashes.SHA256())
sections=[b[:start],b[cd:-22],end[:16]+start.to_bytes(4,'little')+end[20:]]
h=hashlib.sha256(bytes.fromhex('5a03000000'))
for part in sections:h.update(hashlib.sha256(struct.pack('<BI',165,len(part))+part).digest())
assert h.digest()==one(one(digests)[4:])
z=zipfile.ZipFile(f)
d=z.read('classes.dex')
assert len(d)==num(d,32) and hashlib.sha1(d[32:]).digest()==d[12:32] and zlib.adler32(d[12:])==num(d,8)
assert b'CodexAndroid' in d and b'com.termux.RUN_COMMAND' in d and b'module_app' in d
mp=num(d,52)
for i in range(num(d,mp)):
 t,zero,n,o=struct.unpack_from('<HHII',d,mp+4+i*12)
 assert o<len(d) and n>0 and (t in [0x2002,0x2000] or o%4==0)
m=z.read('AndroidManifest.xml')
assert num(m,4)==len(m)
p=8
while p<len(m):
 assert num(m,p+4)>0
 p+=num(m,p+4)
assert p==len(m)
print('Signature v2, digest, manifest, dex, bundle OK',hashlib.sha256(b).hexdigest())
# Decode the actual string table and compare the embedded service to source.
import re,tarfile,io,base64,subprocess
def string_at(index):
 p=num(d,num(d,60)+4*index)
 while d[p]&128:p+=1
 return d[p+1:d.index(0,p+1)].decode('utf8','surrogatepass')
strings=[string_at(i) for i in range(num(d,56))]
types=[strings[num(d,num(d,68)+4*i)] for i in range(num(d,64))]
for i in range(num(d,72)):
 off=num(d,76)+12*i
 params=num(d,off+8)
 indices=[num(d,off+4)]
 if params:
  indices.extend(num(d,params+4+j*2,2) for j in range(num(d,params)))
 assert strings[num(d,off)]==''.join('L' if types[j][0]=='[' else types[j][0] for j in indices)
assert num(d,96)==2
page=next(s for s in strings if s.startswith('<!doctype html>'))
script=page.split('<script>')[1].split('</script>')[0]
subprocess.run(['node','--check'],input=script.encode('utf-8','surrogatepass'),check=True)
command=next(s for s in strings if s.startswith('set -eu'))
subprocess.run(['bash','-n','-c',command],check=True)
payload=base64.b64decode(re.search("'([A-Za-z0-9+/=]{200,})'",command)[1])
with tarfile.open(fileobj=io.BytesIO(payload)) as archive:
 assert sorted(archive.getnames())==sorted(['server.js','package.json','workspace.js','projects.js','sessions.js','terminal.py'])
 for name in archive.getnames():
  assert archive.extractfile(name).read()==open(name,'rb').read()
print('Embedded service matches workspace, entry script, DEX shorties and JavaScript syntax OK')
