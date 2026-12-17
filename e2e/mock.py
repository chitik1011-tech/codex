from http.server import HTTPServer,BaseHTTPRequestHandler
import json
class Mock(BaseHTTPRequestHandler):
 def do_GET(self):
  self.send_response(200);self.end_headers();self.wfile.write(b'{"data":[{"id":"test-model"}]}')
 def do_POST(self):
  data=json.loads(self.rfile.read(int(self.headers['content-length'])))
  self.send_response(200);self.send_header('content-type','text/event-stream');self.end_headers()
  if len(data['input'])==1:out=[dict(type='function_call',name='read',arguments='{"path":"test.txt"}',call_id='abc')]
  else:
   assert 'hey' in data['input'][-1]['output']
   out=[dict(type='message',content=[dict(text='All done')])]
  self.wfile.write(('data: '+json.dumps(dict(type='response.completed',response=dict(output=out)))+'\n\n').encode())
HTTPServer(('127.0.0.1',4899),Mock).serve_forever()
