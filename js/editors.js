'use strict';
// Shared, keyboard-accessible editing surfaces for the grammar book and world diagram.
const EditorUI = (() => {
  const esc = value => String(value ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;'}[c]));
  const paths = {
    add: 'M12 5v14M5 12h14', search: 'M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0',
    code: 'M8 6l-6 6 6 6m8-12 6 6-6 6M14 3l-4 18',
    settings: 'M3 7h8m5 0h5M3 17h3m5 0h10M16 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M11 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
    close: 'M5 5l14 14M5 19L19 5', down: 'M6 9l6 6 6-6', up: 'M6 15l6-6 6 6',
    edit: 'M4 15L16 3l5 5L9 20l-6 1zM13 6l5 5', copy:'M8 8h12v13H8zM4 16H3V3h12v1',
    connect:'M3 18Q3 4 19 5m-5-4 6 4-5 5M6 19a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    arrange:'M9 6H4v5M4 6l6 6m5 6h5v-5m0 5-6-6M14 4h6v5M4 15v5h6',
    fit:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
    more:'M5 12h.4m6.4 0h.4m6.4 0h.4', compare:'M3 4h18v16H3zM3 10h18m-9 0v10',
    person:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 6 0 0 1 16 0',
    check:'M4 12l5 5L20 6', property:'M3 4h9l9 9-8 8-10-10zM8 8h.1',
    list:'M3 5h.1M8 5h13M3 12h.1M8 12h13M3 19h.1M8 19h13',
    trash:'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5',
    event:'M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM9 12h6m-2.5-3 3 3-3 3',
  };
  const icon = name => `<svg class="eu-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="${name === 'more' ? 4 : 1.7}" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
  const tool = (act, glyph, title, label = '') => `<button type="button" data-do="${esc(act)}" aria-label="${esc(title)}" title="${esc(title)}">${icon(glyph)}${label ? `<span>${esc(label)}</span>` : ''}</button>`;
  const field = (label, name, value = '', hint = '', props = '') =>
    `<label class="eu-field">${esc(label)}<input name="${name}" value="${esc(value)}" placeholder="${esc(hint)}" spellcheck="false" autocomplete="off" ${props}></label>`;
  const area = (label, name, value, hint = '', rows = 4) =>
    `<label class="eu-field">${esc(label)}<textarea name="${name}" rows="${rows}" placeholder="${esc(hint)}" spellcheck="false">${esc(value)}</textarea></label>`;

  // Drafts remain local until Apply. Native dialog handles focus containment and Escape.
  function sheet(title, body, { apply, action = 'Save', extra = '', wide, setup, cleanup } = {}) {
    const origin = document.activeElement;
    const originRoot = origin?.closest('#workspace, #modelspace');
    const originAction = origin?.closest('[data-do]')?.dataset.do;
    const d = document.createElement('dialog');
    d.className = 'eu-sheet' + (wide ? ' eu-wide' : '');
    d.setAttribute('aria-label', title);
    d.innerHTML = `<header><h2>${esc(title)}</h2>${tool('close','close','Close')}</header>
      <div class="eu-body">${body}</div><div class="eu-error" role="alert"></div>
      <footer>${extra}<span class="spacer"></span>
        ${apply ? `<button data-do="close">Cancel</button><button class="accent" data-do="apply">${esc(action)}</button>` : '<button data-do="close">Done</button>'}
      </footer>`;
    document.body.append(d);
    const error = msg => { d.querySelector('.eu-error').textContent = msg; };
    function close() {
      if (!d.isConnected) return;
      d.close(); cleanup?.(d); d.remove();
      requestAnimationFrame(() => {
        if (document.querySelector('dialog[open]')) return;
        const target = origin?.isConnected ? origin : originAction && originRoot?.querySelector(`[data-do="${CSS.escape(originAction)}"]`);
        target?.focus({ preventScroll: true });
      });
    }
    function submit() {
      const bad = [...d.querySelectorAll('input,textarea,select')].find(t => !t.checkValidity());
      if (bad) return bad.reportValidity();
      const values = {};
      d.querySelectorAll('[name]').forEach(t => { values[t.name] = t.type === 'checkbox' ? t.checked : t.value; });
      try {
        const message = apply(values, d);
        if (typeof message === 'string' && message) error(message);
        else close();
      } catch (e) { error(e.message); }
    }
    d.oncancel = e => { e.preventDefault(); close(); };
    d.onclick = e => {
      const op = e.target.closest('[data-do]')?.dataset.do;
      if (op === 'close') close();
      if (op === 'apply') submit();
    };
    d.addEventListener('keydown', e => {
      e.stopPropagation();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault(); if (apply) submit(); return;
      }
      if (apply && !e.defaultPrevented && !e.isComposing && e.key === 'Enter' &&
          (e.metaKey || e.ctrlKey || e.target.matches('input[name]:not([type=checkbox])'))) {
        e.preventDefault(); submit();
      }
    });
    setup?.(d, close, error);
    d.showModal();
    const target = d.querySelector('[autofocus], input[name]:not([type=checkbox]), textarea[name]');
    target?.focus();
    if (target?.tagName === 'INPUT' && target.type === 'text') target.select();
    return d;
  }
  return { esc, icon, tool, sheet, field, area };
})();
