// Login form for the client area. Posts credentials and redirects by role.
(() => {
  const form = document.getElementById('login-form');
  if (!form) return;
  const errorBox = document.getElementById('login-error');
  const errorText = errorBox ? errorBox.querySelector('p') : null;

  function showError(message) {
    if (!errorBox || !errorText) return;
    errorText.textContent = message;
    errorBox.hidden = false;
    errorBox.focus();
  }

  function next(role) {
    const params = new URLSearchParams(window.location.search);
    const requested = params.get('next');
    const fallback = role === 'manager' ? '/dashboard.html' : '/quiz.html';
    if (requested && /^\/[A-Za-z0-9._-]+\.html$/.test(requested)) {
      return requested;
    }
    return fallback;
  }

  // If already signed in, skip the form.
  fetch('/api/me', { credentials: 'same-origin' })
    .then((res) => (res.ok ? res.json() : null))
    .then((me) => {
      if (me && me.ok) window.location.replace(next(me.role));
    })
    .catch(() => {});

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (errorBox) errorBox.hidden = true;
    const email = document.getElementById('l-email').value.trim();
    const password = document.getElementById('l-password').value;
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    fetch('/api/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          showError(data.message || 'Sign-in failed. Please try again.');
          button.disabled = false;
          return;
        }
        window.location.href = next(data.role);
      })
      .catch(() => {
        showError('Could not reach the server. Please try again.');
        button.disabled = false;
      });
  });
})();
