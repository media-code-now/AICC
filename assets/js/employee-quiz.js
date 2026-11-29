// Employee-facing security awareness quiz. Reuses the public question bank
// from assets/js/quiz.js (window.SecurityAwarenessDemo.QUESTIONS) but renders
// into #emp-quiz, requires a signed-in employee, and submits the final score
// to the server so it appears on the manager dashboard.
(() => {
  const root = document.getElementById('emp-quiz');
  if (!root) return;
  const whoami = document.getElementById('eq-whoami');
  const logoutButton = document.getElementById('eq-logout');

  if (logoutButton) {
    logoutButton.addEventListener('click', () => {
      fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }).finally(() => {
        window.location.href = '/login.html';
      });
    });
  }

  fetch('/api/me', { credentials: 'same-origin' })
    .then((res) => (res.ok ? res.json() : Promise.reject()))
    .then((me) => {
      if (!me.ok || me.role !== 'employee') {
        window.location.href = '/login.html';
        return;
      }
      if (whoami) whoami.textContent = `${me.name} · ${me.companyName}`;
      start();
    })
    .catch(() => {
      window.location.href = '/login.html';
    });

  function start() {
    const QUESTIONS = (window.SecurityAwarenessDemo && window.SecurityAwarenessDemo.QUESTIONS) || [];
    if (!QUESTIONS.length) {
      root.replaceChildren();
      root.append(el('p', {}, 'The quiz could not be loaded. Please reload the page.'));
      return;
    }

    const LETTERS = ['A', 'B', 'C'];
    let index = 0;
    let score = 0;
    let missed = [];

    renderQuestion();

    function renderQuestion() {
      const q = QUESTIONS[index];
      root.replaceChildren();

      const progress = el('p', { class: 'quiz-progress' }, `Question ${index + 1} of ${QUESTIONS.length}`);
      const bar = el('div', { class: 'quiz-bar', 'aria-hidden': 'true' });
      const fill = el('span');
      fill.style.width = `${(index / QUESTIONS.length) * 100}%`;
      bar.appendChild(fill);

      const form = el('form', { class: 'quiz-form', novalidate: '' });
      const fieldset = el('fieldset', { 'aria-describedby': `eq-error-${q.id}` });
      const legend = el('legend', { class: 'quiz-legend', tabindex: '-1' });
      legend.append(el('span', { class: 'quiz-topic' }, q.topic), el('span', { class: 'quiz-prompt' }, q.prompt));
      fieldset.appendChild(legend);

      const options = el('div', { class: 'quiz-options' });
      q.choices.forEach((choice, i) => {
        const id = `eq-${q.id}-${i}`;
        const label = el('label', { class: 'quiz-option', for: id });
        const input = el('input', { type: 'radio', name: `eq-${q.id}`, id, value: String(i) });
        label.append(input, el('span', { class: 'quiz-letter', 'aria-hidden': 'true' }, LETTERS[i]), el('span', { class: 'quiz-text' }, choice));
        options.appendChild(label);
      });
      fieldset.appendChild(options);

      const error = el('p', { class: 'field-error', id: `eq-error-${q.id}`, role: 'alert', hidden: '' });
      fieldset.appendChild(error);
      form.appendChild(fieldset);

      const feedback = el('div', { class: 'quiz-feedback', hidden: '', tabindex: '-1' });
      const actions = el('div', { class: 'quiz-actions' });
      const button = el('button', { type: 'submit', class: 'cta cta-primary' }, 'Check answer');
      actions.appendChild(button);
      form.append(feedback, actions);

      let answered = false;

      form.addEventListener('change', () => {
        error.hidden = true;
        error.textContent = '';
        fieldset.removeAttribute('aria-invalid');
      });

      form.addEventListener('submit', (ev) => {
        ev.preventDefault();
        if (answered) {
          index += 1;
          if (index < QUESTIONS.length) {
            renderQuestion();
            root.querySelector('.quiz-legend').focus();
          } else {
            finish();
          }
          return;
        }
        const selected = form.querySelector('input[type="radio"]:checked');
        if (!selected) {
          error.textContent = 'Please choose an answer to continue.';
          error.hidden = false;
          fieldset.setAttribute('aria-invalid', 'true');
          form.querySelector('input[type="radio"]').focus();
          return;
        }
        answered = true;
        const choice = Number(selected.value);
        const correct = choice === q.correct;
        if (correct) score += 1;
        else missed.push(q);

        form.querySelectorAll('.quiz-option').forEach((label, i) => {
          const input = label.querySelector('input');
          input.disabled = true;
          if (i === q.correct) {
            label.classList.add('is-correct');
            label.appendChild(el('span', { class: 'quiz-badge' }, 'Recommended answer'));
          } else if (i === choice) {
            label.classList.add('is-incorrect');
            label.appendChild(el('span', { class: 'quiz-badge' }, 'Your answer'));
          }
        });

        feedback.className = `quiz-feedback ${correct ? 'is-correct' : 'is-incorrect'}`;
        feedback.replaceChildren(
          el('h3', {}, correct ? 'That’s right.' : 'Not quite.'),
          el('p', {}, correct ? q.explanation : `The recommended answer is ${LETTERS[q.correct]}. ${q.explanation}`)
        );
        feedback.hidden = false;
        feedback.focus();
        button.textContent = index < QUESTIONS.length - 1 ? 'Next question' : 'See your results';
      });

      root.append(progress, bar, form);
    }

    function finish() {
      root.replaceChildren();
      const heading = el('h3', { class: 'quiz-result-title', tabindex: '-1' }, `You answered ${score} of ${QUESTIONS.length} questions in line with the recommended approach.`);
      const note = el('p', { class: 'form-note' }, 'Saving your result…');
      root.append(heading, note);
      heading.focus();

      fetch('/api/quiz/submit', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ score, total: QUESTIONS.length })
      })
        .then(async (res) => {
          const data = await res.json().catch(() => ({}));
          note.textContent = res.ok && data.ok
            ? 'Your result has been saved and shared with your manager dashboard.'
            : (data.message || 'Your result could not be saved. Please try again.');
          if (!res.ok || !data.ok) {
            const retry = el('button', { type: 'button', class: 'cta cta-secondary-dark' }, 'Try saving again');
            retry.addEventListener('click', finish);
            root.append(retry);
          }
        })
        .catch(() => {
          note.textContent = 'Could not reach the server. Please check your connection and try again.';
          const retry = el('button', { type: 'button', class: 'cta cta-secondary-dark' }, 'Try saving again');
          retry.addEventListener('click', finish);
          root.append(retry);
        });

      const tipsTitle = el('h4', {}, missed.length ? 'Tips for the scenarios you missed' : 'Tips to remember');
      const list = el('ul', { class: 'list-check quiz-tips' });
      (missed.length ? missed : QUESTIONS).forEach((q) => {
        const li = el('li');
        li.append(el('strong', {}, `${q.topic}: `), document.createTextNode(q.tip));
        list.appendChild(li);
      });
      root.append(tipsTitle, list);
    }
  }

  function el(tag, attrs = {}, text) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') node.className = v;
      else node.setAttribute(k, v);
    }
    if (text !== undefined) node.textContent = text;
    return node;
  }
})();
