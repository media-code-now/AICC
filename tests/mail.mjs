// Checks that a form submission produces an email, using a local SMTP sink (no real mail is sent).
import { spawn } from 'node:child_process';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const messages = [];

const smtp = net.createServer((socket) => {
  let inData = false;
  let body = '';
  let buffer = '';
  socket.write('220 localhost ESMTP\r\n');
  socket.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    if (inData) {
      body += buffer;
      buffer = '';
      if (body.endsWith('\r\n.\r\n')) {
        messages.push(body);
        body = '';
        inData = false;
        socket.write('250 OK\r\n');
      }
      return;
    }
    let index;
    while ((index = buffer.indexOf('\r\n')) !== -1) {
      const line = buffer.slice(0, index);
      buffer = buffer.slice(index + 2);
      const cmd = line.slice(0, 4).toUpperCase();
      if (cmd === 'EHLO') socket.write('250-localhost\r\n250 AUTH PLAIN LOGIN\r\n');
      else if (cmd === 'AUTH') socket.write('235 OK\r\n');
      else if (cmd === 'DATA') { socket.write('354 Go\r\n'); inData = true; body = buffer; buffer = ''; break; }
      else if (cmd === 'QUIT') { socket.write('221 Bye\r\n'); socket.end(); }
      else socket.write('250 OK\r\n');
    }
  });
  socket.on('error', () => {});
});
await new Promise((resolve) => smtp.listen(0, '127.0.0.1', resolve));

const port = 4371;
const server = spawn(process.execPath, ['server.js'], {
  cwd: root,
  env: {
    ...process.env, PORT: String(port), DATA_DIR: join(tmpdir(), `aass-mail-${process.pid}`),
    SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtp.address().port), SMTP_SECURE: 'false',
    SMTP_USER: 'sender@example.com', SMTP_PASS: 'test', NOTIFY_EMAIL: '', MAIL_FROM: ''
  },
  stdio: ['ignore', 'pipe', 'pipe']
});
let log = '';
server.stdout.on('data', (d) => { log += d; });
server.stderr.on('data', (d) => { log += d; });

let failed = false;
try {
  for (let i = 0; i < 50 && !log.includes('Server running'); i++) await new Promise((r) => setTimeout(r, 100));
  const res = await fetch(`http://localhost:${port}/api/contact`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fullName: 'Test Person', businessName: 'Example Co', email: 'test.person@example.com', topic: 'services',
      message: 'This is a test inquiry for the mail notification check.',
      consent: true, formStartedAt: Date.now() - 10000
    })
  });
  const json = await res.json();
  if (!json.ok) throw new Error(`Form was not accepted: ${JSON.stringify(json)}`);
  for (let i = 0; i < 50 && messages.length === 0; i++) await new Promise((r) => setTimeout(r, 100));
  if (messages.length !== 1) throw new Error(`Expected 1 email, got ${messages.length}. Server log:\n${log}`);
  const mail = messages[0];
  for (const expected of ['To: noam@nsmprime.com', 'Subject: New contact inquiry - Example Co', 'Reply-To: test.person@example.com', 'Test Person']) {
    if (!mail.includes(expected)) throw new Error(`Email is missing "${expected}":\n${mail}`);
  }
  console.log('Mail notification test passed.');
} catch (err) {
  failed = true;
  console.error(err.message);
} finally {
  server.kill();
  smtp.close();
}
process.exit(failed ? 1 : 0);
