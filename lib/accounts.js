// Loads client company accounts (managers and employees) from an operator-managed
// CSV spreadsheet. This is an MVP credential store: passwords are compared as
// plain text from the file, so the accounts file must stay private (it lives
// under the gitignored data/ directory) and access to the server/file system
// must be restricted. Replace with hashed credentials before handling real
// sensitive data at scale.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROLES = ['manager', 'employee'];
const REQUIRED_COLUMNS = ['company_id', 'company_name', 'role', 'name', 'email', 'password'];

function parseCsv(text) {
  const lines = text.split(/\r\n|\n|\r/).filter((line) => line.trim().length);
  if (!lines.length) return [];
  const header = lines[0].split(',').map((cell) => cell.trim());
  return lines.slice(1).map((line) => {
    const cells = line.split(',').map((cell) => cell.trim());
    const row = {};
    header.forEach((key, i) => {
      row[key] = cells[i] ?? '';
    });
    return row;
  });
}

function normalize(row) {
  const companyId = row.company_id;
  const companyName = row.company_name;
  const role = row.role;
  const name = row.name;
  const email = (row.email || '').toLowerCase();
  const password = row.password;
  if (!companyId || !companyName || !ROLES.includes(role) || !name || !email || !password) {
    return null;
  }
  return { companyId, companyName, role, name, email, password };
}

function createAccountStore({ filePath = process.env.ACCOUNTS_FILE || path.join(__dirname, '..', 'data', 'accounts.csv') } = {}) {
  let cached = [];
  let cachedMtime = -1;

  function load() {
    let stat;
    try {
      stat = fs.statSync(filePath);
    } catch {
      cached = [];
      cachedMtime = -1;
      return cached;
    }
    if (!stat.isFile() || stat.mtimeMs === cachedMtime) return cached;
    try {
      const rows = parseCsv(fs.readFileSync(filePath, 'utf8'));
      const seen = new Set();
      const accounts = [];
      for (const row of rows) {
        const account = normalize(row);
        if (!account || seen.has(account.email)) continue;
        seen.add(account.email);
        accounts.push(account);
      }
      cached = accounts;
      cachedMtime = stat.mtimeMs;
    } catch {
      // Keep the previous good list if the file is briefly invalid mid-edit.
    }
    return cached;
  }

  return {
    all() {
      return load();
    },
    findByEmail(email) {
      const target = String(email || '').toLowerCase().trim();
      if (!target) return null;
      return load().find((account) => account.email === target) || null;
    },
    companyEmployees(companyId) {
      return load().filter((account) => account.companyId === companyId && account.role === 'employee');
    }
  };
}

function verifyPassword(account, password) {
  if (!account) return false;
  const a = Buffer.from(String(account.password));
  const b = Buffer.from(String(password ?? ''));
  if (a.length !== b.length) {
    // Still do a constant-time compare of equal-length buffers so failures
    // for existing vs. unknown accounts take a similar amount of time.
    try {
      crypto.timingSafeEqual(a, a);
    } catch {
      // ignore
    }
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

module.exports = { createAccountStore, verifyPassword, REQUIRED_COLUMNS };
