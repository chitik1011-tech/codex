"""One controlling PTY per user session. Frames on stdin/stdout are JSON lines."""
import os, pty, select, sys, json, struct, termios, fcntl, signal, base64

pid, fd = pty.fork()
if pid == 0:
    os.environ.update(TERM="xterm-256color", COLORTERM="truecolor",
                      PROMPT_COMMAND='printf "\\033]777;exit=%s\\007" "$?"')
    os.execvp("bash", ["bash", "-i"])

def emit(**event):
    print(json.dumps(event), flush=True)

emit(pid=pid)
buf = b''
try:
    while True:
        ready, _, _ = select.select([0, fd], [], [])
        if fd in ready:
            try:
                chunk = os.read(fd, 16384)
            except OSError:
                break
            if not chunk:
                break
            emit(output=base64.b64encode(chunk).decode())
        if 0 in ready:
            chunk = os.read(0, 16384)
            if not chunk:
                break
            buf += chunk
            while b'\n' in buf:
                frame, buf = buf.split(b'\n', 1)
                msg = json.loads(frame)
                if 'rows' in msg:
                    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', msg['rows'], msg['cols'], 0, 0))
                if msg.get('input'):
                    payload = msg['input'].encode()
                    while payload:
                        payload = payload[os.write(fd, payload):]
finally:
    os.close(fd)
    try:
        os.killpg(pid, signal.SIGHUP)
    except ProcessLookupError:
        pass
    emit(exit=os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1]))
