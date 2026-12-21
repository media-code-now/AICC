// Emails a notification for each stored form submission.
// Disabled (with a startup warning) until SMTP settings are provided.
const nodemailer = require('nodemailer');

const DEFAULT_RECIPIENT = 'noam@nsmprime.com';

function oneLine(value) {
  return String(value).replace(/[\r\n]+/g, ' ').trim();
}

function formatValue(value) {
  if (Array.isArray(value)) return value.join(', ');
  if (value && typeof value === 'object') return JSON.stringify(value);
  return value === undefined || value === null || value === '' ? '-' : String(value);
}

function createMailer(env = process.env) {
  const host = env.SMTP_HOST;
  const user = env.SMTP_USER;
  const pass = env.SMTP_PASS;
  const to = env.NOTIFY_EMAIL || DEFAULT_RECIPIENT;

  if (!host || !user || !pass) {
    return { enabled: false, to, notify: () => Promise.resolve(false) };
  }

  const port = Number(env.SMTP_PORT || 587);
  const transport = nodemailer.createTransport({
    host,
    port,
    secure: env.SMTP_SECURE ? env.SMTP_SECURE === 'true' : port === 465,
    auth: { user, pass }
  });
  const from = env.MAIL_FROM || user;

  function notify(label, record) {
    const who = record.businessName || record.fullName || record.name || '';
    const lines = Object.entries(record).map(([key, value]) => `${key}: ${formatValue(value)}`);
    const message = {
      from,
      to,
      subject: oneLine(`New ${label}${who ? ` - ${who}` : ''}`).slice(0, 200),
      text: `A new ${label} was submitted on the website.\n\n${lines.join('\n')}\n`
    };
    if (typeof record.email === 'string' && record.email) message.replyTo = oneLine(record.email);
    return transport.sendMail(message).then(
      () => true,
      (err) => {
        console.error(`Failed to email ${label} notification:`, err.message);
        return false;
      }
    );
  }

  return { enabled: true, to, notify };
}

module.exports = { createMailer, DEFAULT_RECIPIENT };
