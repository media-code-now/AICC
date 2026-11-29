// Manager dashboard: shows each employee's latest quiz completion status/score.
(() => {
  const table = document.getElementById('md-table');
  if (!table) return;
  const companyHeading = document.getElementById('md-company');
  const whoami = document.getElementById('md-whoami');
  const statsBox = document.getElementById('md-stats');
  const rowsBody = document.getElementById('md-rows');
  const emptyNote = document.getElementById('md-empty');
  const logoutButton = document.getElementById('md-logout');

  if (logoutButton) {
    logoutButton.addEventListener('click', () => {
      fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }).finally(() => {
        window.location.href = '/login.html';
      });
    });
  }

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function formatTime(value) {
    if (!value) return 'Not completed';
    return new Date(value).toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC');
  }

  fetch('/api/me', { credentials: 'same-origin' })
    .then((res) => (res.ok ? res.json() : Promise.reject()))
    .then((me) => {
      if (!me.ok || me.role !== 'manager') {
        window.location.href = '/login.html';
        return;
      }
      if (whoami) whoami.textContent = `${me.name} · ${me.companyName}`;
      return load();
    })
    .catch(() => {
      window.location.href = '/login.html';
    });

  function load() {
    return fetch('/api/dashboard/scores', { credentials: 'same-origin' })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          statsBox.textContent = data.message || 'Could not load quiz results.';
          return;
        }
        render(data);
      })
      .catch(() => {
        statsBox.textContent = 'Could not reach the server. Please reload the page.';
      });
  }

  function render(data) {
    if (companyHeading) companyHeading.textContent = `${data.companyName} · Manager Dashboard`;
    statsBox.textContent = data.averagePercent === null
      ? `${data.completedCount} of ${data.totalCount} employees have completed the quiz.`
      : `${data.completedCount} of ${data.totalCount} employees have completed the quiz. Average score: ${data.averagePercent}%.`;

    rowsBody.replaceChildren();
    emptyNote.hidden = data.employees.length > 0;
    table.hidden = data.employees.length === 0;

    for (const employee of data.employees) {
      const row = document.createElement('tr');
      const status = el('span', employee.status === 'completed' ? 'Completed' : 'Not started', `dash-status dash-status-${employee.status}`);
      const statusCell = document.createElement('td');
      statusCell.append(status);
      const score = document.createElement('td');
      score.textContent = employee.status === 'completed' ? `${employee.score} / ${employee.total}` : '—';
      row.append(
        (() => { const td = document.createElement('td'); td.textContent = employee.name; return td; })(),
        (() => { const td = document.createElement('td'); td.textContent = employee.email; return td; })(),
        statusCell,
        score,
        (() => { const td = document.createElement('td'); td.textContent = formatTime(employee.submittedAt); return td; })()
      );
      rowsBody.appendChild(row);
    }
  }
})();
