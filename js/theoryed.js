'use strict';
/* Treditor — the theory editor.
   Every part of a theory is shown as what it is and edited in place: labels are chips you drag
   into rules, words sit in their category and move by dragging, phrase-structure rules are rows
   of category chips, templates and transformations are small trees edited like the main tree,
   the type hierarchy is an outline you rearrange by dragging. Click anything to edit it in the
   inspector on the right; type in a "+" box to add.
   The theory's text stays the source of truth: an edit replaces one entry's text and leaves the
   comments, spacing and order around it untouched.                                              */
const TheoryEditor = (() => {
  const { esc, icon } = EditorUI;

  const LABELS = { id: 'labels', title: 'Labels', key: 'categories', noun: 'label' };
  const SECTIONS = [
    { id: 'templates', title: 'Templates', key: 'templates', noun: 'template',
      blurb: 'Shapes to drop into a tree. Click a node and type to relabel it; Tab adds a daughter, Shift+Tab a sister.' },
    { id: 'lexicon', title: 'Lexicon', key: 'lexicon', noun: 'word',
      blurb: 'Words by category. Drag a word to another category, or a label onto a word. Type in a “+” box to add words.' },
    { id: 'grammar', title: 'Phrase structure', key: 'grammar', noun: 'rule', feature: 'gram',
      blurb: 'Drag labels into a rule. Click a category to make it optional or repeatable. The first rule’s category is the start symbol.' },
    { id: 'composition', title: 'Composition', key: 'composition', noun: 'rule', feature: 'sem',
      blurb: 'How the daughters’ meanings combine, tried top to bottom. Drag a type onto a daughter.' },
    { id: 'vartypes', title: 'Variables', key: 'varTypes', noun: 'convention', feature: 'sem',
      blurb: 'The type each variable letter has. Drag a variable to another type.' },
    { id: 'rewrite', title: 'Transformations', key: 'rewrite', noun: 'transformation', feature: 'tx',
      blurb: 'Pattern ⇒ result. Drag pattern pieces from the left onto nodes.' },
    { id: 'types', title: 'Type hierarchy', key: 'signature', noun: 'type', feature: 'avm',
      blurb: 'Drag a type onto another to make it a subtype; hold Shift to add it as a second supertype.' },
    { id: 'aliases', title: 'Shorthands', key: 'signature', noun: 'shorthand', feature: 'avm' },
    { id: 'labelavms', title: 'Default feature structures', key: 'labelAvms', noun: 'default', feature: 'hpsg' },
    { id: 'hlex', title: 'HPSG lexicon', key: 'hpsgLex', noun: 'entry', feature: 'hpsg',
      blurb: 'Entries by lexical type. Drag an entry to another type.' },
    { id: 'irregular', title: 'Irregular forms', key: 'hpsgLex', noun: 'form', feature: 'hpsg' },
    { id: 'lrules', title: 'Lexical rules', key: 'hpsgRules', noun: 'rule', feature: 'hpsg' },
  ];
  const FEATURE_NAMES = { gram: 'Phrase structure', sem: 'Composition & variables', tx: 'Transformations', avm: 'Feature structures' };
  const PIECES = [
    ['?', '?a', 'Matches any one subtree and names it'],
    ['?*', '?a*', 'Matches any run of sisters, including none'],
    ['$', '$X', 'Matches any label'],
    ['_', '·', 'Matches anything; in a template, an empty slot'],
    ['<', '⟨?a⟩', 'A silent copy of a matched subtree'],
  ];

  /* ── Source ranges ─────────────────────────────────────────────────────────── */
  function entries(sec, src) {
    const { id, key } = sec;
    const out = [];
    const push = (start, end, line) => { const text = src.slice(start, end); out.push({ start, end, line, text, data: decode(id, text), stmt: key === 'signature' || key === 'hpsgLex' }); };
    if (key === 'signature' || key === 'hpsgLex') {
      for (const st of TFS.splitStatements(src)) {
        if (st.s.startsWith('@') !== ['aliases', 'irregular'].includes(id)) continue;
        push(st.start, st.end, st.line);
      }
    } else {
      let offset = 0;
      src.split('\n').forEach((line, i) => {
        const text = line.replace(/\s+\/\/.*$/, '').trim();
        const colour = id === 'labels' && /^#[0-9a-f]{3,8}$/i.test(text);
        if (text && (colour || !/^(#|;|\/\/)/.test(text))) {
          const start = offset + line.indexOf(text);
          push(start, start + text.length, i + 1);
        }
        offset += line.length + 1;
      });
    }
    return out;
  }
  function decode(id, text) {
    const patterns = {
      labels: /^(.+?)(?:\s+(#[0-9a-f]{3,8}|[a-z]+\(.*\)))?\s*$/i,
      templates: /^(.*?):\s*(\S+)\s*=>\s*(.*)$/,
      grammar: /^(\S+?)\s*(?:->|→|::=)\s*(.*)$/,
      composition: /^([^:{]+?)\s*(?:\{([^}]*)\})?\s*:\s*(.*?)\s*(?:=>|⇒)\s*(.*)$/,
      vartypes: /^(.*)\s*:\s*([^:]*)$/,
      labelavms: /^([^:]+):\s*(.*)$/,
      rewrite: /^(.*?)\s*(\{manual\})?\s*:\s*(.*?)\s*(?:=>|⇒|-->)\s*(.*)$/,
      lrules: /^(.+?)\s*\(\s*([idp])\w*\s*(?:,\s*([^)]*))?\)\s*:\s*(.+?)\s*(?:=>|⇒)\s*(.*)$/,
      aliases: /^@(\S+)\s*(.*)$/,
      irregular: /^@irreg\s+(\S+)\s+(\S+)\s+(.*)$/,
    };
    if (id === 'lexicon') {
      const [words, cat, type, ...term] = text.split(':');
      return [words, cat || '', type || '', term.join(':')].map(s => s.trim());
    }
    if (id === 'types' || id === 'hlex') {
      const raw = text.replace(/\s;[^\n]*/g, '').replace(/\.$/, '').trim();
      const [name, rhs = ''] = raw.split(/\s*:=\s*/);
      const at = rhs.search(/[\[<{"]/);
      return [name.trim(), (at < 0 ? rhs : rhs.slice(0, at).replace(/\s*&\s*$/, '')).trim(), at < 0 ? '' : rhs.slice(at).trim()];
    }
    return text.match(patterns[id])?.slice(1).map(s => s?.trim() || '') || [text];
  }
  function encode(id, [a = '', b = '', c = '', d = '', e = '']) {
    switch (id) {
      case 'labels': return a + (b ? ' ' + b : '');
      case 'templates': return `${a}: ${b || '*'} => ${c}`;
      case 'lexicon': return `${a} : ${b}` + (c || d ? ' : ' + c : '') + (d ? ' : ' + d : '');
      case 'grammar': return a + ' -> ' + b;
      case 'vartypes': case 'labelavms': return a + ' : ' + b;
      case 'composition': return `${a}${b ? ' {' + b + '}' : ''}: ${c} => ${d}`;
      case 'rewrite': return `${a}${b ? ' {manual}' : ''}: ${c} => ${d}`;
      case 'lrules': return `${a} (${b || 'i'}${c ? ', ' + c : ''}): ${d} => ${e}`;
      case 'aliases': return '@' + a.replace(/^@/, '') + ' ' + b;
      case 'irregular': return `@irreg ${a} ${b} ${c}`;
      case 'types': case 'hlex': return a + (b || c ? ' := ' + [b, c].filter(Boolean).join(' & ') : '') + '.';
    }
    return a;
  }

  /* ── Small helpers ─────────────────────────────────────────────────────────── */
  const enc = (...parts) => parts.map(p => encodeURIComponent(p ?? '')).join('|');
  const dec = s => String(s).split('|').map(decodeURIComponent);
  const typeHtml = t => esc(String(t).replace(/</g, '⟨').replace(/>/g, '⟩'));
  const splitTop = s => {
    const out = []; let cur = '', d = 0;
    for (const c of String(s)) {
      if ('<([⟨'.includes(c)) d++;
      if ('>)]⟩'.includes(c)) d--;
      if (c === ',' && !d) { out.push(cur.trim()); cur = ''; } else cur += c;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  };
  const altsOf = rhs => String(rhs).split('|').map(a => a.trim().split(/\s+/).filter(Boolean));
  const altsText = alts => alts.filter(a => a.length).map(a => a.join(' ')).join(' | ');
  const symOf = tok => { let m = /^\((.+)\)$/.exec(tok); if (m) return { s: m[1], q: '?' }; m = /^(.+?)([?*+])$/.exec(tok); return m ? { s: m[1], q: m[2] } : { s: tok, q: '' }; };
  const symTok = ({ s, q }) => q === '?' ? `(${s})` : s + q;
  const wordsOf = d => String(d[0]).split(',').map(w => w.trim()).filter(Boolean);
  const varsOf = d => /^\//.test(d[0].trim()) ? [d[0].trim()] : d[0].split(/[\s,]+/).filter(Boolean);
  const supsOf = d => String(d[1] || '').split(/\s*&\s*/).map(s => s.trim()).filter(Boolean);
  const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');

  function mount(root, api) {
    let sel = null, query = '', lastSig = '', lastErr = '', pendingAlt = null, pendingRule = null, pendingVar = null;
    const pendingCats = [], textMode = new Set(), folded = new Set();
    let items = {};
    const get = k => api.get(k) || '';
    const feats = () => api.features();
    const visible = s => s.id === 'lexicon' ? !(api.isHpsg() && !entries(s, get(s.key)).length)
      : !s.feature || (s.feature === 'hpsg' ? api.isHpsg() : !!feats()[s.feature]);
    const shown = () => SECTIONS.filter(visible);
    const secOf = id => id === 'labels' ? LABELS : SECTIONS.find(s => s.id === id);
    const it = (id, i) => items[id]?.[i];
    function load() { items = {}; for (const s of [LABELS, ...SECTIONS]) items[s.id] = entries(s, get(s.key)); }
    const matches = (...texts) => !query || texts.some(t => String(t || '').toLowerCase().includes(query.toLowerCase()));

    /* ── Writing ── */
    const lineSpan = (src, o) => {
      if (o.stmt) return [o.start, o.end + (src[o.end] === '\n' ? 1 : 0)];
      const a = src.lastIndexOf('\n', o.start - 1) + 1; let b = src.indexOf('\n', o.end);
      return [a, b < 0 ? src.length : b + 1];
    };
    const put = (id, i, text) => ({ start: it(id, i).start, end: it(id, i).end, text });
    const del = (id, i) => { const [start, end] = lineSpan(get(secOf(id).key), it(id, i)); return { start, end, text: '' }; };
    function after(id, i, text) {
      const src = get(secOf(id).key), o = it(id, i);
      if (o.stmt) return { start: o.end, end: o.end, text: '\n' + text };
      const [, b] = lineSpan(src, o);
      return b === src.length && !src.endsWith('\n') ? { start: b, end: b, text: '\n' + text } : { start: b, end: b, text: text + '\n' };
    }
    const append = (id, text) => { const src = get(secOf(id).key); return { start: src.length, end: src.length, text: (src && !src.endsWith('\n') ? '\n' : '') + text }; };
    function apply(id, changes) {
      let text = get(secOf(id).key);
      for (const c of [...changes].sort((a, b) => b.start - a.start || b.end - a.end)) text = text.slice(0, c.start) + c.text + text.slice(c.end);
      return text;
    }
    // Write one field, then show the result straight away (the app recompiles a moment later).
    function commit(id, changes, next, input) {
      const key = secOf(id).key, text = apply(id, changes);
      const moved = next !== undefined && JSON.stringify(next) !== JSON.stringify(sel);
      if (next !== undefined) sel = next;
      if (text === get(key) && !moved) return;
      if (text !== get(key)) api.set(key, text, input || null);
      soon();
      if (next) focusSel();
    }
    // A field that commits when it loses focus does so on the mouse-down of the next click;
    // re-rendering then would swallow that click, so wait until the button is released.
    let pressed = false, owed = false;
    function soon() { if (pressed) owed = true; else render(); }
    window.addEventListener('pointerdown', () => { pressed = true; }, true);
    window.addEventListener('pointerup', () => { pressed = false; if (owed) setTimeout(() => { if (owed) { owed = false; render(); } }); }, true);
    const replaceItem = (id, i, vals, next, input) => commit(id, [put(id, i, encode(id, vals))], next, input);

    /* ── Rendering ── */
    root.innerHTML = `<div class="te"><aside class="te-rail" aria-label="Building blocks"></aside>
      <main class="te-main" tabindex="-1"></main><aside class="te-insp" aria-label="Inspector"></aside>
      <div class="te-trash" data-drop="trash" hidden>${icon('trash')} Drop here to remove</div></div>`;
    const shell = root.firstElementChild, rail = shell.children[0], main = shell.children[1], insp = shell.children[2];
    const signature = () => JSON.stringify([LABELS, ...SECTIONS].map(s => get(s.key))) + JSON.stringify(feats()) + api.isHpsg() + get('baseTypes') + get('name');
    const problems = () => api.errors().filter(e => e.section !== 'Model');
    const issueSection = e => ({ Grammar: 'grammar', Lexicon: api.isHpsg() ? 'hlex' : 'lexicon', Templates: 'templates', 'Variable types': 'vartypes',
      Composition: 'composition', Transformations: 'rewrite', Types: 'types', 'Lexical rules': 'lrules' })[e.section];
    function badLines() {
      const out = {};
      for (const e of problems()) { const s = issueSection(e); if (!s) continue; (out[s] ||= new Map()).set(e.line, e.msg); }
      return out;
    }
    let bad = {}, shownName = null;

    function render() {
      owed = false;
      load(); bad = badLines();
      if (sel && !resolve(sel)) sel = null;
      const focus = keepFocus(main) || keepFocus(rail);
      // a different theory starts at the top
      const top = get('name') === shownName ? main.scrollTop : 0;
      shownName = get('name');
      if (api.settings.parentElement?.closest('.te')) api.stash.append(api.settings);
      rail.innerHTML = railHTML();
      main.innerHTML = mainHTML();
      main.querySelector('.te-settings-slot')?.append(api.settings);
      main.scrollTop = top;
      focus?.();
      mark();
      syncSection();
      inspector();
      lastSig = signature(); lastErr = JSON.stringify(problems());
    }
    // Keep a half-typed "+" box or a text editor across a re-render.
    function keepFocus(scope) {
      const a = document.activeElement;
      if (!a || !scope.contains(a) || !a.matches('input,textarea')) return null;
      const key = a.dataset.add ? `[data-add="${a.dataset.add}"]` : a.dataset.text ? `[data-text="${a.dataset.text}"]` : a.type === 'search' ? 'input[type=search]' : null;
      if (!key) return null;
      const value = a.value, s = a.selectionStart, e = a.selectionEnd, keep = true;
      return () => { const b = root.querySelector(key); if (!b) return; if (keep) b.value = value; b.focus({ preventScroll: true }); try { b.setSelectionRange(s, e); } catch { /* not a text field */ } };
    }
    function mark() {
      const key = sel && selKey(sel);
      root.querySelectorAll('.sel').forEach(x => x.classList.remove('sel'));
      if (!key) return;
      root.querySelectorAll('[data-s]').forEach(x => { if (x.dataset.s === key) x.classList.add('sel'); });
    }
    const selKey = s => enc(...s);
    // Does the thing a selection points at still exist?
    function resolve(s) {
      const [k, a, b, c] = s, n = +a;
      switch (k) {
        case 'label': return !!it('labels', n);
        case 'btype': return get('baseTypes').split(/\s+/).includes(a);
        case 'word': return !!it('lexicon', n) && wordsOf(it('lexicon', n).data).includes(b);
        case 'tn': return !!it(a, +b) && !!nodeAt(a, +b, c, s[4]);
        case 'sym': return !!it('grammar', n) && !!altsOf(it('grammar', n).data[1])[+b]?.[+c];
        case 'lhs': return !!it('grammar', n);
        case 'trig': return !!it('templates', n);
        case 'name': return !!it(a, +b);
        case 'var': return !!it('vartypes', n) && varsOf(it('vartypes', n).data).includes(b);
        case 'dtr': return !!it('composition', n) && splitTop(it('composition', n).data[2])[+b] != null;
        case 'item': return !!it(a, +b);
      }
      return false;
    }

    function railHTML() {
      const labels = items.labels;
      const nav = shown().map(s => `<button data-jump="${s.id}">${s.title}<small>${count(s)}</small></button>`).join('') + '<button data-jump="settings">Settings</button>';
      const chip = (o, i) => `<button class="chip te-label" data-s="${enc('label', i)}" data-ix="${i}" style="--cc:${esc(api.categoryColour(o.data[0]) || 'var(--ink)')}"
        title="${esc(o.data[0])} — drag into a rule, onto a word or into a template">${esc(o.data[0])}</button>`;
      let html = `<div class="te-rail-head">Theory sections<button data-do="rail" aria-label="Close theory sections">${icon('close')}</button></div>
        <nav class="te-nav" aria-label="Sections">${nav}</nav>
        <section class="te-pal"><h3>Labels <span>drag anywhere</span></h3>
        <div class="te-chips" data-drop="labels">${labels.map(chip).join('')}<input class="te-add" data-add="label" placeholder="+ label" aria-label="Add labels" spellcheck="false" autocomplete="off"></div></section>`;
      if (feats().sem) {
        const base = get('baseTypes').split(/\s+/).filter(Boolean);
        const used = new Set();
        items.lexicon.forEach(o => { if (o.data[2] && o.data[2] !== 'vacuous') used.add(o.data[2]); });
        items.vartypes.forEach(o => used.add(o.data[1]));
        base.forEach(b => used.delete(b));
        html += `<section class="te-pal"><h3>Types <span>drag onto words, daughters, variables</span></h3>
          <div class="te-chips" data-drop="btypes">${base.map(b => `<button class="chip te-type" data-s="${enc('btype', b)}" data-drag="${enc('type', b)}" title="Base type ${esc(b)}">${typeHtml(b)}</button>`).join('')}<input class="te-add" data-add="btype" placeholder="+ base type" aria-label="Add a base type" spellcheck="false" autocomplete="off"></div>
          ${used.size ? `<div class="te-chips te-used">${[...used].filter(Boolean).slice(0, 24).map(t => `<span class="chip te-type" data-drag="${enc('type', t)}" title="Used in this theory">${typeHtml(t)}</span>`).join('')}</div>` : ''}</section>`;
      }
      if (feats().tx) {
        html += `<section class="te-pal"><h3>Pattern pieces <span>drop onto a node</span></h3><div class="te-chips">${PIECES.map(([k, l, t]) => `<span class="chip te-piece" data-drag="${enc('piece', k)}" title="${esc(t)}">${esc(l)}</span>`).join('')}</div></section>`;
      }
      return html;
    }
    const count = s => {
      if (s.id === 'lexicon') return items.lexicon.reduce((n, o) => n + wordsOf(o.data).length, 0);
      return items[s.id].length;
    };

    function mainHTML() {
      const errs = problems();
      const off = Object.keys(FEATURE_NAMES).filter(f => !feats()[f]);
      return `<header class="te-top">
          <h1><button data-do="rename-theory" title="Rename this theory">${esc(get('name') || 'Untitled theory')}</button></h1>
          <button class="te-issues" data-do="issues" ${errs.length ? '' : 'hidden'}>${plural(errs.length, 'issue')}</button>
          <label class="te-search">${icon('search')}<input type="search" placeholder="Find in theory" aria-label="Find in theory" value="${esc(query)}"></label>
          <button class="te-railbtn" data-do="rail" aria-expanded="${shell.classList.contains('rail-open')}">${icon('list')} Sections</button>
        </header>
        ${shown().map(sectionHTML).join('')}
        <section class="te-sec" id="te-settings"><header><h2>Settings</h2></header><div class="te-settings-slot"></div></section>
        ${off.length ? `<p class="te-more">More you can add: ${off.map(f => `<button data-do="enable" data-f="${f}">${FEATURE_NAMES[f]}</button>`).join('')}</p>` : ''}`;
    }
    function sectionHTML(s) {
      const text = textMode.has(s.id);
      const n = count(s);
      const errs = bad[s.id]?.size || 0;
      return `<section class="te-sec" id="te-${s.id}" data-sec="${s.id}">
        <header><h2>${s.title}</h2><small>${n || ''}</small>${errs ? `<span class="te-bad-n">${plural(errs, 'problem')}</span>` : ''}<span class="spacer"></span>
          <button class="te-mode" data-do="text" data-sec="${s.id}" aria-pressed="${text}" title="${text ? 'Back to the visual editor' : 'Edit as text'}">${text ? 'Visual' : 'Text'}</button></header>
        ${s.blurb && !text ? `<p class="te-blurb">${s.blurb}</p>` : ''}
        ${text ? textHTML(s) : body(s)}</section>`;
    }
    function textHTML(s) {
      const shared = s.key === 'signature' ? ' (the type hierarchy and shorthands share this text)' : s.key === 'hpsgLex' ? ' (the HPSG lexicon and irregular forms share this text)' : '';
      const errs = [...(bad[s.id] || new Map())].map(([l, m]) => `<li>Line ${l}: ${esc(m)}</li>`).join('');
      return `<textarea class="te-text" data-text="${s.id}" spellcheck="false" rows="${Math.min(24, Math.max(5, get(s.key).split('\n').length + 1))}" aria-label="${s.title} as text${shared}">${esc(get(s.key))}</textarea>
        ${shared ? `<p class="te-blurb">This text is shared${shared.slice(1, -1).replace(/^the/, ': the')}.</p>` : ''}${errs ? `<ul class="te-errs">${errs}</ul>` : ''}`;
    }
    const badAttr = (id, line) => { const m = bad[id]?.get(line); return m ? ` data-bad title="${esc(m)}"` : ''; };
    const addBox = (key, ph, label) => `<input class="te-add" data-add="${esc(key)}" placeholder="${esc(ph)}" aria-label="${esc(label || ph)}" spellcheck="false" autocomplete="off">`;
    const grip = (id, i) => `<span class="te-grip" data-drag="${enc('item', id, i)}" title="Drag to reorder">⠿</span>`;

    function body(s) {
      switch (s.id) {
        case 'templates': return templatesHTML();
        case 'lexicon': return lexiconHTML();
        case 'grammar': return grammarHTML();
        case 'composition': return compositionHTML();
        case 'vartypes': return varsHTML();
        case 'rewrite': return rewriteHTML();
        case 'types': return hierarchyHTML();
        case 'hlex': return hlexHTML();
        default: return rowsHTML(s);
      }
    }

    /* Templates: cards with an editable tree */
    function templatesHTML() {
      const cards = items.templates.map((o, i) => {
        const [name, trig, bodySrc] = o.data;
        if (!matches(name, trig, bodySrc)) return '';
        return `<div class="tp-card" data-s="${enc('item', 'templates', i)}" data-drag="${enc('item', 'templates', i)}" data-ix="${i}"${badAttr('templates', o.line)}>
          <button class="tp-name" data-s="${enc('name', 'templates', i)}">${esc(name) || '<i>unnamed</i>'}</button>
          <div class="mt-wrap">${treeHTML('templates', i, 'body', bodySrc)}</div>
          <button class="tp-trig" data-s="${enc('trig', i)}" data-drop="${enc('trig', i)}" title="Used on nodes labelled this. Drop a label here to change it.">${trig === '*' ? 'any label' : esc(trig)}</button></div>`;
      }).join('');
      return `<div class="tp-grid" data-drop="${enc('list', 'templates')}">${cards}
        <div class="tp-card tp-new" data-drop="tpnew"><span>New template</span><small>drop a label here, or</small>
          <button data-do="tpl-blank">start from two slots</button>${api.treePattern() ? '<button data-do="tpl-tree">copy the tree’s selected node</button>' : ''}</div></div>`;
    }
    function nodeLabel(l) {
      if (l === '_' || l === '') return { cls: 'hole', text: '' };
      if (/^\?.*\*$/.test(l)) return { cls: 'var seq', text: l };
      if (/^<.*>$/.test(l)) return { cls: 'var silent', text: '⟨' + l.slice(1, -1) + '⟩' };
      if (/^[?$]/.test(l)) return { cls: 'var', text: l };
      return { cls: '', text: l };
    }
    function treeHTML(sec, i, side, src) {
      let doc;
      try { doc = Tree.parseBracket(src || '_'); } catch (e) { return `<p class="mt-err">${esc(e.message)}</p>`; }
      const node = (n, path) => {
        const { cls, text } = nodeLabel(n.label);
        const s = enc('tn', sec, i, side, path);
        return `<li><button class="mt-n ${cls}" data-s="${s}" data-drop="${s}" style="${cls ? '' : `--cc:${esc(api.categoryColour(n.label) || 'var(--ink)')}`}">${esc(text)}</button>
          <span class="mt-add" data-drop="${enc('tnadd', sec, i, side, path)}" title="Drop to add a daughter">+</span>
          ${n.ch.length ? `<ul>${n.ch.map((c, k) => node(c, path + '.' + k)).join('')}</ul>` : ''}</li>`;
      };
      return `<ul class="mt">${doc.roots.map((r, k) => node(r, String(k))).join('')}</ul>`;
    }

    /* Lexicon: words grouped by category; each source line is a cluster sharing a type and meaning */
    function lexiconHTML() {
      const sem = feats().sem;
      const order = [];
      items.labels.forEach(o => order.push(o.data[0]));
      const byCat = new Map();
      items.lexicon.forEach((o, i) => { const c = o.data[1]; if (!byCat.has(c)) byCat.set(c, []); byCat.get(c).push(i); });
      pendingCats.forEach(c => { if (!byCat.has(c)) byCat.set(c, []); });
      const cats = [...byCat.keys()].sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999));
      const bucket = cat => {
        const lines = byCat.get(cat).map(i => {
          const o = it('lexicon', i), [, , type, term] = o.data;
          const words = wordsOf(o.data).filter(w => matches(w, cat, type, term));
          if (!words.length) return '';
          const meta = sem ? `<button class="lx-meta${type || term ? '' : ' empty'}" data-s="${enc('item', 'lexicon', i)}" data-drop="${enc('ltype', i)}" title="${type || term ? 'Type and meaning shared by these words. Drop a type here.' : 'No type yet — drop one here'}">${type ? typeHtml(type) : '·'}${term ? '<i>λ</i>' : ''}</button>` : '';
          return `<span class="lx-line" data-drop="${enc('lline', i)}"${badAttr('lexicon', o.line)}>${meta}${words.map(w =>
            `<button class="chip lx-word" data-s="${enc('word', i, w)}" data-drop="${enc('lword', i, w)}">${esc(w)}</button>`).join('')}</span>`;
        }).join('');
        if (query && !lines) return '';
        return `<div class="lx-bucket" data-drop="${enc('lcat', cat)}">
          <span class="chip lx-cat" style="--cc:${esc(api.categoryColour(cat) || 'var(--ink)')}">${esc(cat) || '?'}</span>
          <div class="lx-lines">${lines}${addBox(enc('word', cat), '+ ' + (cat || 'word'), 'Add ' + cat + ' words')}</div></div>`;
      };
      return `<div class="lx">${cats.map(bucket).join('')}
        <div class="lx-bucket lx-new" data-drop="lnew"><span class="te-hint">New category — drop a label here, or type <code>word : Category</code></span>${addBox('lexline', 'e.g. runs : V', 'Add a word with its category')}</div></div>`;
    }

    /* Phrase structure: one row per rule; each alternative a track of category chips */
    function grammarHTML() {
      const rows = items.grammar.map((o, i) => {
        const [lhs, rhs] = o.data;
        if (!matches(o.text)) return '';
        const alts = altsOf(rhs);
        if (pendingAlt === i) alts.push([]);
        const track = (alt, a) => `<span class="ps-alt" data-drop="${enc('alt', i, a)}">${alt.map((tok, p) => {
          const { s, q } = symOf(tok);
          return `<button class="chip ps-sym q${q === '?' ? 'opt' : q === '*' ? 'star' : q === '+' ? 'plus' : ''}" data-s="${enc('sym', i, a, p)}" data-ix="${p}" style="--cc:${esc(api.categoryColour(s) || 'var(--ink)')}"
            title="${q === '?' ? 'optional' : q === '*' ? 'any number' : q === '+' ? 'one or more' : ''}">${esc(s)}</button>`;
        }).join('')}${addBox(enc('alt', i, a), alt.length ? '+' : 'drop or type', 'Add categories to this expansion')}</span>`;
        return `<div class="ps-rule" data-ix="${i}"${badAttr('grammar', o.line)}>${grip('grammar', i)}
          <button class="chip ps-lhs" data-s="${enc('lhs', i)}" data-drop="${enc('lhs', i)}" style="--cc:${esc(api.categoryColour(lhs) || 'var(--ink)')}" title="${i ? 'Drop a label to change' : 'The start symbol'}">${esc(lhs)}</button>
          <span class="ps-arrow">→</span>${alts.map(track).join('<span class="ps-bar">|</span>')}
          <button class="ps-more" data-do="alt" data-i="${i}" title="Add another expansion">+ or</button>${i === 0 ? '<span class="ps-start">start</span>' : ''}</div>`;
      }).join('');
      const pending = pendingRule ? `<div class="ps-rule pending"><span class="te-grip"></span><span class="chip ps-lhs">${esc(pendingRule)}</span><span class="ps-arrow">→</span>
        <span class="ps-alt" data-drop="${enc('alt', 'new', 0)}">${addBox(enc('alt', 'new', 0), 'drop or type the expansion', 'Expansion of the new rule')}</span></div>` : '';
      return `<div class="ps" data-drop="${enc('list', 'grammar')}">${rows}${pending}</div>
        <div class="ps-new" data-drop="psnew"><span class="te-hint">New rule — drop a label here, or type</span>${addBox('rule', 'e.g. VP → V DP', 'Add a rule')}</div>`;
    }

    /* Composition: each rule drawn as a local tree, result on top */
    function compositionHTML() {
      const cards = items.composition.map((o, i) => {
        const [name, opts, pats, result] = o.data;
        if (!matches(o.text)) return '';
        const dtrs = splitTop(pats);
        const fixed = /(^|;)\s*fixed\s*(;|$)/.test(opts);
        return `<div class="cp-card" data-s="${enc('item', 'composition', i)}" data-drag="${enc('item', 'composition', i)}" data-ix="${i}"${badAttr('composition', o.line)}>
          <div class="cp-head"><span class="cp-n">${i + 1}</span><b>${esc(name)}</b>${fixed ? '<span class="cp-opt" title="Daughters must come in this order">in order</span>' : ''}</div>
          <div class="cp-tree"><div class="cp-res">${esc(result)}</div>
            <div class="cp-dtrs" data-drop="${enc('dtrs', i)}">${dtrs.map((d, k) => `<button class="chip cp-dtr" data-s="${enc('dtr', i, k)}" data-drop="${enc('dtr', i, k)}" data-ix="${k}" title="Daughter #${k}">${d === 'idx' ? 'index' : d === '*' ? 'anything' : typeHtml(d)}<sub>#${k}</sub></button>`).join('')}
            <span class="cp-plus" title="Drop a type here to add a daughter">+</span></div></div></div>`;
      }).join('');
      return `<div class="cp-grid" data-drop="${enc('list', 'composition')}">${cards}<button class="cp-card cp-new" data-do="comp-new">+ New rule</button></div>`;
    }

    /* Variables: one row per convention */
    function varsHTML() {
      const rows = items.vartypes.map((o, i) => {
        const [, type] = o.data;
        const vars = varsOf(o.data).filter(v => matches(v, type));
        if (!vars.length && query) return '';
        return `<div class="vt-row" data-drop="${enc('vline', i)}" data-ix="${i}"${badAttr('vartypes', o.line)}>
          <button class="chip te-type vt-type" data-s="${enc('item', 'vartypes', i)}" data-drop="${enc('vtype', i)}" title="Drop a type to change it">${typeHtml(type)}</button>
          <span class="vt-vars">${vars.map(v => `<button class="chip vt-var" data-s="${enc('var', i, v)}">${esc(v)}</button>`).join('')}${addBox(enc('var', i), '+', 'Add variables of type ' + type)}</span></div>`;
      }).join('');
      const pending = pendingVar ? `<div class="vt-row pending"><span class="chip te-type vt-type">${typeHtml(pendingVar)}</span><span class="vt-vars">${addBox(enc('var', 'new'), 'variable letters, e.g. x, y', 'Variables of type ' + pendingVar)}</span></div>` : '';
      return `<div class="vt">${rows}${pending}<div class="vt-row vt-new" data-drop="vnew"><span class="te-hint">New type — drop a type here, or type</span>${addBox('vline', 'e.g. x, y : e', 'Add a convention')}</div></div>`;
    }

    /* Transformations: pattern tree ⇒ result trees */
    function rewriteHTML() {
      const cards = items.rewrite.map((o, i) => {
        const [name, manual, lhs, rhs] = o.data;
        if (!matches(o.text)) return '';
        const n = api.rewriteMatches({ name, lhs, rhs });
        return `<div class="rw-card" data-s="${enc('item', 'rewrite', i)}" data-drag="${enc('item', 'rewrite', i)}" data-ix="${i}"${badAttr('rewrite', o.line)}>
          <div class="rw-head"><button class="rw-name" data-s="${enc('name', 'rewrite', i)}">${esc(name) || '<i>unnamed</i>'}</button>
            ${manual ? '<span class="cp-opt" title="Only applied when you ask">manual</span>' : ''}<span class="spacer"></span><small>${n ? `matches ${plural(n, 'node')} in the tree` : 'no match in the tree'}</small></div>
          <div class="rw-sides"><div class="mt-wrap">${treeHTML('rewrite', i, 'lhs', lhs)}</div><span class="rw-arrow">⇒</span><div class="mt-wrap">${treeHTML('rewrite', i, 'rhs', rhs)}</div></div></div>`;
      }).join('');
      return `<div class="rw" data-drop="${enc('list', 'rewrite')}">${cards}<button class="rw-card rw-new" data-do="rw-new">+ New transformation</button></div>`;
    }

    /* Type hierarchy as an outline */
    function hierarchyHTML() {
      const types = items.types.map((o, i) => ({ i, name: o.data[0], sups: supsOf(o.data), con: o.data[2] }));
      const by = new Map(types.map(t => [t.name, t]));
      const kids = new Map();
      types.forEach(t => t.sups.forEach(s => { if (by.has(s)) { if (!kids.has(s)) kids.set(s, []); kids.get(s).push(t); } }));
      const roots = types.filter(t => !t.sups.some(s => by.has(s)));
      const seen = new Set(), rows = [];
      const walk = (t, depth, parent) => {
        const again = seen.has(t.name);
        const ch = kids.get(t.name) || [];
        const open = !folded.has(t.name);
        if (matches(t.name, t.sups.join(' '), t.con) || !query) rows.push(`<div class="th-row${again ? ' again' : ''}" style="--d:${depth}"${badAttr('types', items.types[t.i].line)}>
          ${ch.length && !again ? `<button class="th-fold" data-do="fold" data-t="${esc(t.name)}" aria-expanded="${open}">${icon('down')}</button>` : '<span class="th-fold"></span>'}
          <button class="th-type" data-s="${enc('item', 'types', t.i)}" data-drag="${enc('htype', t.i)}" data-drop="${enc('htype', t.i)}" title="${again ? 'Also a subtype of ' + esc(parent) : esc(t.name)}">${esc(t.name)}</button>
          ${t.con ? '<span class="th-con" title="Has a constraint">[…]</span>' : ''}${again ? `<small>also under ${esc(parent)}</small>` : ch.length && !open ? `<small>${plural(ch.length, 'subtype')}</small>` : ''}</div>`);
        if (again) return;
        seen.add(t.name);
        if (open) ch.forEach(c => walk(c, depth + 1, t.name));
      };
      roots.forEach(t => walk(t, 0, ''));
      return `<div class="th" data-drop="htop">${rows.join('')}</div>${addBox('htype', '+ type, or name : supertype', 'Add a type')}`;
    }

    /* HPSG lexicon by lexical type */
    function hlexHTML() {
      const by = new Map();
      items.hlex.forEach((o, i) => { const t = supsOf(o.data)[0] || ''; if (!by.has(t)) by.set(t, []); by.get(t).push(i); });
      return `<div class="lx">${[...by].map(([type, list]) => {
        const chips = list.filter(i => matches(...items.hlex[i].data)).map(i => `<button class="chip lx-word" data-s="${enc('item', 'hlex', i)}" data-drag="${enc('hentry', i)}"${badAttr('hlex', items.hlex[i].line)}>${esc(items.hlex[i].data[0])}</button>`).join('');
        if (query && !chips) return '';
        return `<div class="lx-bucket" data-drop="${enc('hbucket', type)}"><span class="chip lx-cat te-type">${esc(type) || 'no type'}</span>
          <div class="lx-lines"><span class="lx-line">${chips}</span>${addBox(enc('hentry', type), '+ entry', 'Add an entry of type ' + type)}</div></div>`;
      }).join('')}</div>`;
    }

    /* Simple rows: shorthands, irregular forms, default feature structures, lexical rules */
    function rowsHTML(s) {
      const rows = items[s.id].map((o, i) => {
        if (!matches(o.text)) return '';
        const d = o.data;
        let inner;
        if (s.id === 'irregular') inner = `<b>${esc(d[0])}</b><span class="te-tag">${esc(d[1])}</span><span>→ ${esc(d[2])}</span>`;
        else if (s.id === 'aliases') inner = `<span class="te-tag">@${esc(d[0])}</span><code>${esc(d[1])}</code>`;
        else if (s.id === 'labelavms') inner = `<span class="chip" data-drop="${enc('lavm', i)}" style="--cc:${esc(api.categoryColour(d[0]) || 'var(--ink)')}">${esc(d[0])}</span><span class="te-avm">${api.avmSvg(d[1])}</span>`;
        else if (s.id === 'lrules') inner = `<b>${esc(d[0])}</b><span class="te-tag">${({ i: 'inflectional', d: 'derivational', p: 'post-inflectional' })[d[1]] || d[1]}${d[2] ? ' · ' + esc(d[2]) : ''}</span>
          <span class="lr-sides"><span class="te-avm">${api.avmSvg(d[3])}</span><span class="rw-arrow">⇒</span><span class="te-avm">${api.avmSvg(d[4])}</span></span>`;
        else inner = esc(o.text);
        return `<div class="te-row" data-s="${enc('item', s.id, i)}" data-drag="${enc('item', s.id, i)}" data-ix="${i}"${badAttr(s.id, o.line)}>${inner}</div>`;
      }).join('');
      return `<div class="te-rows te-rows-${s.id}" data-drop="${enc('list', s.id)}">${rows}</div><button class="te-addrow" data-do="add-row" data-sec="${s.id}">+ ${s.noun}</button>`;
    }

    /* ── Mini trees ── */
    function treeSrcOf(sec, i, side) {
      const d = it(sec, i).data;
      return sec === 'templates' ? d[2] : side === 'lhs' ? d[2] : d[3];
    }
    function nodeAt(sec, i, side, path) {
      try {
        const doc = Tree.parseBracket(treeSrcOf(sec, i, side) || '_');
        return locate(doc, path)?.node;
      } catch { return null; }
    }
    function locate(doc, path) {
      const ps = String(path).split('.').map(Number);
      let list = doc.roots, parent = null, node = null;
      for (const k of ps) { parent = node; node = list?.[k]; if (!node) return null; list = node.ch; }
      return { node, parent, index: ps[ps.length - 1], siblings: parent ? parent.ch : doc.roots };
    }
    // Change one tree; fn gets (doc, place) and returns the path to select afterwards.
    function treeEdit(sec, i, side, path, fn) {
      const doc = Tree.parseBracket(treeSrcOf(sec, i, side) || '_');
      const place = locate(doc, path);
      if (!place) return;
      const next = fn(doc, place);
      if (next === false) return;
      if (!doc.roots.length) return toast('A tree needs at least one node.');
      const text = Tree.toBracket(doc).replace(/\s{2,}/g, ' ').trim();
      const d = [...it(sec, i).data];
      if (sec === 'templates') d[2] = text; else d[side === 'lhs' ? 2 : 3] = text;
      if (sec === 'rewrite' && side === 'lhs' && doc.roots.length !== 1) return toast('A pattern must be a single tree.');
      if (sec === 'templates' && doc.roots.length !== 1) return toast('A template must be a single tree.');
      replaceItem(sec, i, d, ['tn', sec, String(i), side, next ?? path]);
    }
    // Relabel a node. In a transformation, renaming a variable renames it on both sides,
    // so the pattern and the result stay linked.
    function relabel(sec, i, side, path, label) {
      const old = nodeAt(sec, i, side, path)?.label;
      const isVar = l => /^\?[\p{L}\p{N}_']+\*?$|^\$[\p{L}\p{N}_']+$/u.test(l || '');
      if (sec === 'rewrite' && isVar(old) && isVar(label) && old !== label) {
        const d = [...it(sec, i).data];
        const name = l => l.replace(/\*$/, '');
        const re = new RegExp(`(^|[\\s\\[<])${reEsc(name(old))}(?=\\*?[\\s\\]>]|$)`, 'gu');
        const swap = t => t.replace(re, (m, pre) => pre + name(label));
        d[2] = swap(d[2]); d[3] = swap(d[3]);
        return replaceItem(sec, i, d, ['tn', sec, String(i), side, path]);
      }
      treeEdit(sec, i, side, path, (doc, p) => { p.node.label = label || '_'; });
    }
    const freshVar = (sec, i, kind) => {
      const used = new Set((treeSrcOf(sec, i, 'lhs') + ' ' + (sec === 'rewrite' ? treeSrcOf(sec, i, 'rhs') : '')).match(/[?$][\p{L}\p{N}_']+/gu) || []);
      if (kind === '$') { for (const l of ['X', 'Y', 'Z', 'W']) if (!used.has('$' + l)) return '$' + l; return '$X'; }
      for (const l of 'abcdefghijklmnopqrstuvwxyz') if (!used.has('?' + l)) return '?' + l + (kind === '?*' ? '*' : '');
      return '?z';
    };
    const pieceLabel = (sec, i, k) => k === '_' ? '_' : k === '<' ? '<' + freshVar(sec, i, '?') + '>' : freshVar(sec, i, k);

    /* ── Inspector ── */
    let inspFor = '';
    function inspector(force) {
      const key = sel ? selKey(sel) : '';
      const inside = insp.contains(document.activeElement) && document.activeElement !== insp;
      if (!force && key === inspFor && (inside || insp.querySelector('.ti-avm'))) { status(); return; }
      const focusName = inside ? document.activeElement.name : null;
      inspFor = key;
      const view = sel ? inspectorFor(sel) : overview();
      insp.innerHTML = `<div class="ti-head"><h2>${view.title}</h2>${sel ? `<button class="ti-x" data-do="deselect" title="Close (Esc)">${icon('close')}</button>` : ''}</div>
        ${view.html}<div class="ti-status" aria-live="polite"></div>
        ${view.actions ? `<div class="ti-actions">${view.actions}</div>` : ''}${api.datalists()}
        <datalist id="te-types">${api.typeNames().map(t => `<option value="${esc(t)}">`).join('')}</datalist>`;
      insp.querySelectorAll('[data-avm]').forEach(host => {
        const f = view.avms[host.dataset.avm];
        api.mountAvm(host, { get: f.get, set: v => f.set(v, host) });
      });
      currentView = view;
      status();
      if (focusName) insp.querySelector(`[name="${focusName}"]`)?.focus();
    }
    let currentView = null;
    function status() {
      const box = insp.querySelector('.ti-status');
      if (box) box.innerHTML = currentView?.status ? currentView.status() : '';
    }
    const F = {
      text: (label, name, value, o = {}) => `<label class="ti-f">${label}<input name="${name}" value="${esc(value)}" ${o.list ? `list="${o.list}"` : ''} placeholder="${esc(o.ph || '')}" ${o.mono ? 'class="mono"' : ''} ${o.commit ? 'data-commit' : ''} spellcheck="false" autocomplete="off"></label>`,
      area: (label, name, value, o = {}) => `<label class="ti-f">${label}<textarea name="${name}" rows="${o.rows || 2}" class="mono" placeholder="${esc(o.ph || '')}" ${o.commit ? 'data-commit' : ''} spellcheck="false">${esc(value)}</textarea></label>`,
      check: (label, name, on) => `<label class="ti-c"><input type="checkbox" name="${name}" ${on ? 'checked' : ''}>${label}</label>`,
      avm: (label, name) => `<div class="ti-f">${label}<div class="ti-avm" data-avm="${name}"></div></div>`,
      note: t => `<p class="ti-note">${t}</p>`,
    };
    const btn = (op, text, extra = '') => `<button data-do="${op}" ${extra}>${text}</button>`;
    const errorsFor = (id, line) => { const m = bad[id]?.get(line); return m ? `<p class="ti-err">${esc(m)}</p>` : ''; };

    function overview() {
      const errs = problems();
      return {
        title: esc(get('name') || 'Theory'),
        html: `${get('description') ? `<p class="ti-note">${esc(get('description'))}</p>` : ''}
          ${errs.length ? `<h3>Problems</h3>${errs.map((e, k) => `<button class="ti-problem" data-do="problem" data-k="${k}">${esc(e.section)}${e.line ? ' · line ' + e.line : ''}<span>${esc(e.msg)}</span></button>`).join('')}` : ''}
          <h3>How it works</h3><dl class="ti-keys">
            <dt>Drag</dt><dd>a label from the left into a rule, onto a word or a template node</dd>
            <dt>Click</dt><dd>anything to edit it here</dd>
            <dt>Type</dt><dd>in a “+” box to add; commas add several</dd>
            <dt>Double-click</dt><dd>a chip to rename it in place</dd>
            <dt>Delete</dt><dd>removes what is selected, or drag it to the bin</dd>
            <dt>⌘D · Alt ↑↓</dt><dd>duplicate · move up or down</dd>
            <dt>⌘Z</dt><dd>undo</dd></dl>`,
      };
    }

    function inspectorFor(s) {
      const [k, a, b, c, d] = s;
      if (k === 'label') return labelView(+a);
      if (k === 'btype') return baseTypeView(a);
      if (k === 'word') return wordView(+a, b);
      if (k === 'sym' || k === 'lhs') return ruleView(+a, k === 'sym' ? [+b, +c] : null);
      if (k === 'dtr') return compView(+a, +b);
      if (k === 'var') return varView(+a, b);
      if (k === 'tn') return a === 'templates' ? templateView(+b, [c, d]) : rewriteView(+b, [c, d]);
      if (k === 'trig' || (k === 'name' && a === 'templates')) return templateView(k === 'trig' ? +a : +b);
      if (k === 'name' && a === 'rewrite') return rewriteView(+b);
      if (k === 'item') {
        const i = +b;
        switch (a) {
          case 'templates': return templateView(i);
          case 'lexicon': return wordView(i, null);
          case 'grammar': return ruleView(i);
          case 'composition': return compView(i);
          case 'vartypes': return varView(i);
          case 'rewrite': return rewriteView(i);
          case 'types': return typeView(i);
          case 'hlex': return entryView(i);
          case 'aliases': return aliasView(i);
          case 'irregular': return irregView(i);
          case 'labelavms': return lavmView(i);
          case 'lrules': return lruleView(i);
        }
      }
      return overview();
    }
    // Each view: { title, html, actions, apply(name, value, el), avms, status }
    const removeBtn = (label = 'Delete') => btn('delete', label, 'class="ti-del"');

    function labelView(i) {
      const [name, colour] = it('labels', i).data;
      const n = api.labelCount(name);
      const swatches = ['', '#9d3d27', '#966817', '#2b7050', '#315b93', '#854c96', '#555555'];
      return {
        title: `Label <span class="chip" style="--cc:${esc(api.categoryColour(name) || 'var(--ink)')}">${esc(name)}</span>`,
        html: F.text('Name', 'name', name, { commit: 1 }) + F.note('Renaming also renames it in rules, the lexicon, templates and transformations.') +
          `<div class="ti-f">Colour<div class="ti-swatches">${swatches.map(c => `<button data-do="colour" data-c="${c}" style="--sw:${c || 'transparent'}" aria-pressed="${(colour || '') === c}" title="${c || 'Automatic'}"></button>`).join('')}</div></div>` +
          F.check('Show label colours on the tree', 'colours', api.coloursOn()) +
          F.note(n ? `Used on ${plural(n, 'node')} in the tree.` : 'Not used in the tree yet.'),
        actions: btn('use', 'Put on the selected node') + (n ? btn('locate', 'Select them in the tree') : '') + btn('dup', 'Duplicate') + removeBtn(),
        apply(f, v) {
          if (f === 'name') return renameLabel(i, v.trim());
          if (f === 'colours') { api.setColours(v); render(); }
        },
      };
    }
    function baseTypeView(t) {
      return {
        title: `Base type ${typeHtml(t)}`,
        html: F.text('Name', 'name', t, { commit: 1 }) + F.note('Base types are the building blocks of semantic types: ⟨e,t⟩ is made of e and t. A sort declared in a model needs its type here too.'),
        actions: removeBtn('Remove base type'),
        apply(f, v) { if (f === 'name') setBaseTypes(get('baseTypes').split(/\s+/).map(x => x === t ? v.trim() : x)); },
      };
    }

    function wordView(i, w) {
      const o = it('lexicon', i), [, cat, type, term] = o.data, words = wordsOf(o.data);
      const others = words.filter(x => x !== w);
      const sem = feats().sem;
      const shared = w && others.length;
      return {
        title: w ? `<em>${esc(w)}</em>` : esc(words.join(', ')),
        html: (w ? F.text('Word', 'word', w, { commit: 1 }) : F.text('Words', 'words', words.join(', '), { commit: 1 })) +
          F.text('Category', 'cat', cat, { list: 'twCats', commit: 1 }) +
          (sem ? `<div class="ti-group${shared ? ' shared' : ''}">${shared ? `<p class="ti-note">Shared with ${others.map(esc).join(', ')}. <button class="ti-link" data-do="split">Give <em>${esc(w)}</em> its own</button></p>` : ''}
            ${F.text('Type', 'type', type, { list: 'twTypes', mono: 1, ph: '<e,t>' })}
            ${F.area('Meaning (λ-term)', 'term', term, { ph: w ? `empty: the constant ${w}` : 'empty: each word is a constant', rows: 2 })}
            <p class="ti-note">Type <code>\\</code> for λ, <code>&amp;</code> ∧, <code>|</code> ∨, <code>~</code> ¬, <code>-&gt;</code> →, <code>forall</code>, <code>exists</code>.</p></div>` : ''),
        actions: btn('use', 'Insert into the tree') + (w ? '' : btn('dup', 'Duplicate')) + removeBtn(w ? 'Delete word' : 'Delete entry'),
        apply(f, v, el) {
          const cur = it('lexicon', i); if (!cur) return;
          const dd = [...cur.data];
          if (f === 'word') return renameWord(i, w, v.trim());
          if (f === 'words') { dd[0] = v.split(/[\s,]+/).filter(Boolean).join(', '); if (!dd[0]) return; return replaceItem('lexicon', i, dd); }
          if (f === 'cat') return w ? moveWordToCat(i, w, v.trim()) : replaceItem('lexicon', i, (dd[1] = v.trim(), dd));
          if (f === 'type') { dd[2] = v.trim(); return replaceItem('lexicon', i, dd, undefined, el); }
          if (f === 'term') { dd[3] = symbols(v.trim().replace(/\s*\n\s*/g, ' ')); return replaceItem('lexicon', i, dd, undefined, el); }
        },
        status() {
          const cur = it('lexicon', i); if (!cur) return '';
          const info = sem && api.lexInfo(cur.line);
          return errorsFor('lexicon', cur.line) + (info ? `<p class="ti-ok">Type checks: ${typeHtml(info)}</p>` : '');
        },
      };
    }
    // Type the ASCII forms and get the logical symbols.
    const symbols = s => s.replace(/\\/g, 'λ').replace(/->/g, '→').replace(/&/g, '∧').replace(/~/g, '¬').replace(/\bforall\s*/g, '∀').replace(/\bexists\s*/g, '∃').replace(/\biota\s*/g, 'ι');

    function ruleView(i, at) {
      const o = it('grammar', i), [lhs, rhs] = o.data;
      const alts = altsOf(rhs);
      let symHtml = '', symApply = null;
      if (at) {
        const sy = symOf(alts[at[0]][at[1]]);
        symHtml = `<div class="ti-group"><h3>Category <span class="chip" style="--cc:${esc(api.categoryColour(sy.s) || 'var(--ink)')}">${esc(sy.s)}</span></h3>
          ${F.text('Label', 'sym', sy.s, { list: 'twCats', commit: 1 })}
          <div class="ti-seg" role="radiogroup" aria-label="How many">${[['', 'exactly one'], ['?', 'optional'], ['*', 'any number'], ['+', 'one or more']].map(([q, t]) =>
            `<button data-do="quant" data-q="${q}" aria-pressed="${sy.q === q}">${t}</button>`).join('')}</div>
          <p class="ti-note">Keys: <kbd>?</kbd> optional · <kbd>*</kbd> any number · <kbd>+</kbd> one or more · <kbd>1</kbd> exactly one</p></div>`;
        symApply = v => { alts[at[0]][at[1]] = symTok({ ...sy, s: v.trim() || sy.s }); replaceItem('grammar', i, [lhs, altsText(alts)]); };
      }
      return {
        title: `Rule <span class="chip" style="--cc:${esc(api.categoryColour(lhs) || 'var(--ink)')}">${esc(lhs)}</span>`,
        html: symHtml + F.text('Category', 'lhs', lhs, { list: 'twCats', commit: 1 }) +
          F.text('Expansions', 'rhs', rhs, { mono: 1, ph: 'V | V DP', commit: 1 }) +
          F.note('Separate alternatives with |. (X) is optional, X* any number, X+ one or more.') + errorsFor('grammar', o.line),
        actions: (at ? btn('delete', 'Remove this category', 'class="ti-del"') : '') + btn('dup', 'Duplicate rule') + btn('delete-item', 'Delete rule', 'class="ti-del"'),
        apply(f, v) {
          if (f === 'sym') return symApply?.(v);
          if (f === 'lhs') return replaceItem('grammar', i, [v.trim() || lhs, rhs]);
          if (f === 'rhs') { if (!v.trim()) return; return replaceItem('grammar', i, [lhs, v.trim()]); }
        },
      };
    }

    function compView(i, k) {
      const o = it('composition', i), [name, opts, pats, result] = o.data;
      const dtrs = splitTop(pats);
      const fixed = /(^|;)\s*fixed\s*(;|$)/.test(opts);
      const rest = opts.split(';').map(x => x.trim()).filter(x => x && x !== 'fixed').join('; ');
      const setOpts = (fx, other) => [fx ? 'fixed' : '', other].filter(Boolean).join('; ');
      return {
        title: `Composition rule <b>${esc(name)}</b>`,
        html: (k != null ? `<div class="ti-group"><h3>Daughter #${k}</h3>${F.text('Type pattern', 'dtr', dtrs[k], { mono: 1, list: 'twTypes', commit: 1 })}
            ${F.note('A type such as <code>&lt;e,t&gt;</code>; letters like <code>a</code>, <code>b</code> match any type; <code>idx</code> matches an index node; <code>*</code> anything.')}</div>` : '') +
          F.text('Name', 'name', name, { commit: 1 }) +
          F.text('Daughters’ types', 'pats', pats, { mono: 1, ph: '<a,b>, a', commit: 1 }) +
          F.area('Result', 'result', result, { ph: '#0(#1)' }) +
          F.note('<code>#0</code>, <code>#1</code> are the daughters’ meanings, in the order above; <code>$i</code> is the index.') +
          F.check('Daughters must come in this order', 'fixed', fixed) +
          F.text('Other options', 'rest', rest, { mono: 1, ph: 'label=^VP$; desc=…', commit: 1 }) + errorsFor('composition', o.line),
        actions: (k != null ? btn('delete', 'Remove this daughter', 'class="ti-del"') : '') + btn('dup', 'Duplicate rule') + btn('delete-item', 'Delete rule', 'class="ti-del"'),
        apply(f, v, el) {
          const cur = [...it('composition', i).data];
          if (f === 'dtr') { const ds = splitTop(cur[2]); ds[k] = v.trim() || ds[k]; cur[2] = ds.join(', '); }
          if (f === 'name') cur[0] = v.trim() || cur[0];
          if (f === 'pats') cur[2] = v.trim();
          if (f === 'result') cur[3] = symbols(v.trim().replace(/\s*\n\s*/g, ' '));
          if (f === 'fixed') cur[1] = setOpts(v, rest);
          if (f === 'rest') cur[1] = setOpts(fixed, v.trim());
          replaceItem('composition', i, cur, undefined, f === 'result' ? el : null);
        },
      };
    }

    function varView(i, v) {
      const o = it('vartypes', i), [vars, type] = o.data;
      return {
        title: v ? `Variable <em>${esc(v)}</em>` : `Variables of type ${typeHtml(type)}`,
        html: (v ? F.text('Letter', 'var', v, { commit: 1 }) : '') + F.text('Type', 'type', type, { mono: 1, list: 'twTypes', commit: 1 }) +
          F.text('All the letters of this type', 'vars', vars, { mono: 1, commit: 1 }) +
          F.note('Numbered and primed forms count too: <code>x</code> covers <code>x1</code>, <code>x_2</code>, <code>x\'</code>. A pattern such as <code>/^w\\d*$/</code> also works.') + errorsFor('vartypes', o.line),
        actions: btn('dup', 'Duplicate') + removeBtn(v ? 'Remove this letter' : 'Delete'),
        apply(f, val) {
          const cur = [...it('vartypes', i).data];
          if (f === 'var') { const list = varsOf(cur).map(x => x === v ? val.trim() : x).filter(Boolean); cur[0] = list.join(', '); sel = ['var', String(i), val.trim()]; }
          if (f === 'type') cur[1] = val.trim() || cur[1];
          if (f === 'vars') { if (!val.trim()) return; cur[0] = val.trim(); }
          replaceItem('vartypes', i, cur);
        },
      };
    }

    function templateView(i, node) {
      const o = it('templates', i), [name, trig, bodySrc] = o.data;
      let nodeHtml = '';
      if (node) {
        const n = nodeAt('templates', i, node[0], node[1]);
        nodeHtml = `<div class="ti-group"><h3>Node</h3>${F.text('Label', 'node', n?.label === '_' ? '' : n?.label, { list: 'twCats', ph: 'empty slot', commit: 1 })}
          <p class="ti-note">Type to relabel · <kbd>Tab</kbd> add a daughter · <kbd>⇧Tab</kbd> add a sister · <kbd>Delete</kbd> remove · arrows move. <code>$X</code> stands for the head’s letter.</p>
          <div class="ti-row">${btn('tn-child', '+ daughter')}${btn('tn-sister', '+ sister')}${btn('tn-delete', 'Remove node', 'class="ti-del"')}</div></div>`;
      }
      return {
        title: `Template <b>${esc(name)}</b>`,
        html: nodeHtml + F.text('Name', 'name', name, { commit: 1 }) +
          F.text('Used on', 'trig', trig, { mono: 1, ph: '*', list: 'twCats', commit: 1 }) +
          F.note('A label such as <code>DP</code>; <code>$XP</code> matches any phrase and makes <code>$X</code> its head; <code>*</code> any label.') +
          F.area('As brackets', 'body', bodySrc, { rows: 2, commit: 1 }) + errorsFor('templates', o.line),
        actions: btn('use', 'Insert into the tree') + (api.treePattern() ? btn('from-tree', 'Copy the tree’s selected node') : '') + btn('dup', 'Duplicate') + btn('delete-item', 'Delete template', 'class="ti-del"'),
        apply(f, v) {
          const cur = [...it('templates', i).data];
          if (f === 'node') return treeEdit('templates', i, node[0], node[1], (doc, p) => { p.node.label = v.trim() || '_'; });
          if (f === 'name') cur[0] = v.trim() || cur[0];
          if (f === 'trig') cur[1] = v.trim() || '*';
          if (f === 'body') { try { if (Tree.parseBracket(v).roots.length !== 1) return toast('A template must be a single tree.'); } catch (e) { return toast(e.message); } cur[2] = v.trim(); }
          replaceItem('templates', i, cur, f === 'body' ? ['item', 'templates', String(i)] : undefined);
        },
      };
    }

    function rewriteView(i, node) {
      const o = it('rewrite', i), [name, manual, lhs, rhs] = o.data;
      let nodeHtml = '';
      if (node) {
        const n = nodeAt('rewrite', i, node[0], node[1]);
        nodeHtml = `<div class="ti-group"><h3>Node in the ${node[0] === 'lhs' ? 'pattern' : 'result'}</h3>${F.text('Label', 'node', n?.label === '_' ? '' : n?.label, { list: 'twCats', ph: 'anything', commit: 1 })}
          <p class="ti-note"><code>?a</code> any subtree · <code>?a*</code> any sisters · <code>$X</code> any label · empty: anything · <code>&lt;?a&gt;</code> silent copy.</p>
          <div class="ti-row">${btn('tn-child', '+ daughter')}${btn('tn-sister', '+ sister')}${btn('tn-delete', 'Remove node', 'class="ti-del"')}</div></div>`;
      }
      const n = api.rewriteMatches({ name, lhs, rhs });
      return {
        title: `Transformation <b>${esc(name)}</b>`,
        html: nodeHtml + F.text('Name', 'name', name, { commit: 1 }) + F.check('Only apply when asked', 'manual', !!manual) +
          F.area('Pattern', 'lhs', lhs, { commit: 1 }) + F.area('Result', 'rhs', rhs, { commit: 1 }) +
          F.note(n ? `Matches ${plural(n, 'node')} in the current tree.` : 'Matches nothing in the current tree.') + errorsFor('rewrite', o.line),
        actions: btn('dup', 'Duplicate') + btn('delete-item', 'Delete', 'class="ti-del"'),
        apply(f, v) {
          const cur = [...it('rewrite', i).data];
          if (f === 'node') return relabel('rewrite', i, node[0], node[1], v.trim());
          if (f === 'name') cur[0] = v.trim() || cur[0];
          if (f === 'manual') cur[1] = v ? '{manual}' : '';
          if (f === 'lhs' || f === 'rhs') { try { Tree.parseBracket(v); } catch (e) { return toast(e.message); } cur[f === 'lhs' ? 2 : 3] = v.trim(); }
          replaceItem('rewrite', i, cur);
        },
      };
    }

    function typeView(i) {
      const o = it('types', i), [name, sups, con] = o.data;
      const subs = items.types.map((x, j) => [x, j]).filter(([x]) => supsOf(x.data).includes(name));
      return {
        title: `Type <b>${esc(name)}</b>`,
        html: F.text('Name', 'name', name, { commit: 1 }) + F.note('Renaming changes it everywhere: hierarchy, lexicon and rules.') +
          F.text('Supertypes', 'sups', sups, { mono: 1, list: 'te-types', ph: 'sign & agr', commit: 1 }) +
          F.avm('Constraint', 'con') +
          `<h3>With everything it inherits</h3><div class="ti-svg">${api.expandedSvg(name) || '<span class="ti-note">—</span>'}</div>` +
          `<h3>Subtypes</h3><div class="ti-row">${subs.map(([x, j]) => `<button class="chip te-type" data-do="goto" data-s="${enc('item', 'types', j)}">${esc(x.data[0])}</button>`).join('') || '<span class="ti-note">none</span>'}</div>` + errorsFor('types', o.line),
        actions: btn('subtype', '+ Subtype') + btn('dup', 'Duplicate') + removeBtn(),
        avms: {
          con: { get: () => it('types', i)?.data[2] || '', set: (v, host) => { const cur = [...it('types', i).data]; cur[2] = v.trim(); replaceItem('types', i, cur, undefined, host); } },
        },
        apply(f, v) {
          const cur = [...it('types', i).data];
          if (f === 'name') return renameType(name, v.trim());
          if (f === 'sups') { cur[1] = v.split(/[\s&]+/).filter(Boolean).join(' & '); replaceItem('types', i, cur); }
        },
      };
    }
    function entryView(i) {
      const o = it('hlex', i), [name, sups] = o.data;
      const forms = api.words().filter(w => w.entry === name).map(w => w.form);
      return {
        title: `Entry <b>${esc(name)}</b>`,
        html: F.text('Name', 'name', name, { commit: 1 }) + F.text('Lexical type', 'sups', sups, { mono: 1, list: 'te-types', commit: 1 }) +
          F.avm('Feature structure', 'avm') + (forms.length ? `<h3>Word forms</h3><p class="ti-forms">${forms.map(esc).join(' · ')}</p>` : '') + errorsFor('hlex', o.line),
        actions: btn('dup', 'Duplicate') + removeBtn(),
        avms: { avm: { get: () => it('hlex', i)?.data[2] || '', set: (v, host) => { const cur = [...it('hlex', i).data]; cur[2] = v.trim(); replaceItem('hlex', i, cur, undefined, host); } } },
        apply(f, v) {
          const cur = [...it('hlex', i).data];
          if (f === 'name') cur[0] = v.trim() || cur[0];
          if (f === 'sups') cur[1] = v.split(/[\s&]+/).filter(Boolean).join(' & ');
          replaceItem('hlex', i, cur);
        },
      };
    }
    function aliasView(i) {
      const [dir, def] = it('aliases', i).data;
      return { title: 'Shorthand', html: F.text('Directive', 'a', dir, { mono: 1, commit: 1 }) + F.text('Definition', 'b', def, { mono: 1, commit: 1 }) +
        F.note('<code>@alias HEAD SYN|HEAD</code> lets you write HEAD for SYN|HEAD.'), actions: btn('dup', 'Duplicate') + removeBtn(),
        apply(f, v) { const cur = [...it('aliases', i).data]; cur[f === 'a' ? 0 : 1] = v.trim(); replaceItem('aliases', i, cur); } };
    }
    function irregView(i) {
      const [stem, form, spelling] = it('irregular', i).data;
      return { title: `Irregular <b>${esc(stem)}</b>`, html: F.text('Stem', 'a', stem, { commit: 1 }) + F.text('Form', 'b', form, { mono: 1, ph: 'past, psp, pl …', commit: 1 }) + F.text('Spelled', 'c', spelling, { commit: 1 }),
        actions: btn('dup', 'Duplicate') + removeBtn(),
        apply(f, v) { const cur = [...it('irregular', i).data]; cur['abc'.indexOf(f)] = v.trim(); replaceItem('irregular', i, cur); } };
    }
    function lavmView(i) {
      const [label] = it('labelavms', i).data;
      return { title: `Default for <b>${esc(label)}</b>`, html: F.text('Label', 'a', label, { list: 'twCats', commit: 1 }) + F.avm('Feature structure', 'avm') + F.note('Nodes with this label start with this feature structure.'),
        actions: btn('dup', 'Duplicate') + removeBtn(),
        avms: { avm: { get: () => it('labelavms', i)?.data[1] || '', set: (v, host) => { const cur = [...it('labelavms', i).data]; cur[1] = v.trim().replace(/\s*\n\s*/g, ' '); replaceItem('labelavms', i, cur, undefined, host); } } },
        apply(f, v) { const cur = [...it('labelavms', i).data]; cur[0] = v.trim() || cur[0]; replaceItem('labelavms', i, cur); } };
    }
    function lruleView(i) {
      const [name, kind, morph] = it('lrules', i).data;
      const res = api.ruleApplies(name);
      return {
        title: `Lexical rule <b>${esc(name)}</b>`,
        html: F.text('Name', 'a', name, { commit: 1 }) +
          `<div class="ti-seg" role="radiogroup" aria-label="Kind">${[['i', 'inflectional'], ['d', 'derivational'], ['p', 'post-inflectional']].map(([q, t]) => `<button data-do="kind" data-q="${q}" aria-pressed="${kind === q}">${t}</button>`).join('')}</div>` +
          F.text('Morphology', 'c', morph, { mono: 1, ph: 'pl, past, 3sg …', commit: 1 }) + F.avm('Input', 'in') + F.avm('Output', 'out'),
        actions: btn('dup', 'Duplicate') + removeBtn(),
        avms: {
          in: { get: () => it('lrules', i)?.data[3] || '', set: (v, host) => { const cur = [...it('lrules', i).data]; cur[3] = v.trim().replace(/\s*\n\s*/g, ' '); replaceItem('lrules', i, cur, undefined, host); } },
          out: { get: () => it('lrules', i)?.data[4] || '', set: (v, host) => { const cur = [...it('lrules', i).data]; cur[4] = v.trim().replace(/\s*\n\s*/g, ' '); replaceItem('lrules', i, cur, undefined, host); } },
        },
        apply(f, v) { const cur = [...it('lrules', i).data]; cur[f === 'a' ? 0 : 2] = v.trim(); replaceItem('lrules', i, cur); },
        status: () => `<p class="${res.err ? 'ti-err' : 'ti-ok'}">${esc(res.err || 'Applies to ' + (res.list.join(', ') || 'no entries yet'))}</p>`,
      };
    }

    /* ── Operations ── */
    function toast(m) { api.toast(m); }
    function setBaseTypes(list) {
      const text = [...new Set(list.filter(Boolean))].join(' ');
      api.set('baseTypes', text);
      sel = null; render();
    }
    function renameLabel(i, to) {
      const from = it('labels', i).data[0];
      if (!to || to === from) return;
      if (items.labels.some(o => o.data[0] === to)) return toast(`There is already a label ${to}.`);
      const tok = new RegExp(`(^|[\\s|(\\[])${reEsc(from)}(?=$|[\\s|)\\]?*+]|->|→|::=)`, 'g');
      const out = {}, counts = [];
      const cats = apply('labels', [put('labels', i, encode('labels', [to, it('labels', i).data[1]]))]);
      out.categories = cats;
      const swap = (key, fn, noun) => {
        const before = get(key); if (!before) return;
        let n = 0;
        const after = before.split('\n').map(line => /^\s*(#|;|\/\/)/.test(line) ? line : fn(line, () => n++)).join('\n');
        if (after !== before) { out[key] = after; counts.push(plural(n, noun)); }
      };
      swap('grammar', (l, hit) => l.replace(tok, (m, pre) => (hit(), pre + to)), 'rule use');
      swap('lexicon', (l, hit) => { const p = l.split(':'); if (p.length > 1 && p[1].trim() === from) { hit(); p[1] = p[1].replace(from, to); } return p.join(':'); }, 'word');
      swap('templates', (l, hit) => { const m = /^(.*?:\s*)(\S+)(\s*=>\s*)(.*)$/.exec(l); if (!m) return l; let [, a, t, b, body] = m; if (t === from) { t = to; hit(); } body = body.replace(tok, (x, pre) => (hit(), pre + to)); return a + t + b + body; }, 'template use');
      swap('rewrite', (l, hit) => l.replace(tok, (x, pre) => (hit(), pre + to)), 'transformation use');
      swap('labelAvms', (l, hit) => l.replace(new RegExp(`^(\\s*)${reEsc(from)}(\\s*:)`), (x, a, b) => (hit(), a + to + b)), 'default');
      api.setMany(out);
      sel = ['label', String(i)];
      render();
      if (counts.length) toast(`Renamed ${from} to ${to}: ${counts.join(', ')}.`);
    }
    function renameType(from, to) {
      if (!to || to === from) return;
      if (/\s/.test(to)) return toast('A type name cannot contain spaces.');
      if (items.types.some(o => o.data[0] === to)) return toast('This type already exists.');
      const rename = s => s.replace(/"[^"]*"|;[^\n]*|[\p{L}\p{N}_+*-]+/gu, t => t === from ? to : t);
      api.renameType(rename(get('signature')), rename(get('hpsgLex')), rename(get('hpsgRules')));
      render();
    }
    function renameWord(i, w, to) {
      if (!to || to === w) return;
      const d = [...it('lexicon', i).data];
      d[0] = wordsOf(d).map(x => x === w ? to : x).join(', ');
      replaceItem('lexicon', i, d, ['word', String(i), to]);
    }
    // Remove a word from its line; returns the change, and whether the line went away.
    const dropWord = (i, w) => {
      const d = [...it('lexicon', i).data], ws = wordsOf(d).filter(x => x !== w);
      if (!ws.length) return del('lexicon', i);
      d[0] = ws.join(', ');
      return put('lexicon', i, encode('lexicon', d));
    };
    function moveWordToCat(i, w, cat) {
      if (!cat) return;
      const d = it('lexicon', i).data;
      if (d[1] === cat) return;
      // join a line of that category with the same type and no special meaning, if there is one
      const target = items.lexicon.findIndex((o, j) => j !== i && o.data[1] === cat && !o.data[3] && !d[3] && o.data[2] === d[2]);
      if (target >= 0) return moveWordToLine(i, w, target);
      const lastOfCat = items.lexicon.reduce((n, o, j) => o.data[1] === cat ? j : n, -1);
      const line = encode('lexicon', [w, cat, d[2], d[3]]);
      const add = lastOfCat >= 0 ? after('lexicon', lastOfCat, line) : append('lexicon', line);
      unpend(cat);
      commit('lexicon', [dropWord(i, w), add], null);
      selectWord(w, cat);
    }
    function moveWordToLine(i, w, j) {
      if (i === j) return;
      const t = [...it('lexicon', j).data];
      if (wordsOf(t).includes(w)) return commit('lexicon', [dropWord(i, w)], null);
      t[0] = [...wordsOf(t), w].join(', ');
      commit('lexicon', [dropWord(i, w), put('lexicon', j, encode('lexicon', t))], null);
      selectWord(w, t[1]);
    }
    function selectWord(w, cat) {
      load();
      const j = items.lexicon.findIndex(o => o.data[1] === cat && wordsOf(o.data).includes(w));
      sel = j >= 0 ? ['word', String(j), w] : null;
      render();
    }
    function splitWord(i, w) {
      const d = it('lexicon', i).data;
      commit('lexicon', [dropWord(i, w), after('lexicon', i, encode('lexicon', [w, d[1], d[2], d[3]]))], null);
      load();
      const j = items.lexicon.findIndex((o, k) => k >= i && wordsOf(o.data).length === 1 && wordsOf(o.data)[0] === w);
      sel = ['word', String(j), w]; render();
    }
    function addWords(cat, text) {
      const words = text.split(/[\s,]+/).filter(Boolean);
      if (!words.length) return;
      const lines = items.lexicon.map((o, j) => [o, j]).filter(([o]) => o.data[1] === cat);
      const known = new Set(lines.flatMap(([o]) => wordsOf(o.data)));
      const fresh = words.filter(w => !known.has(w));
      if (!fresh.length) return toast(`Already in ${cat}.`);
      const host = lines.find(([o]) => !o.data[3]);
      if (host) {
        const [o, j] = host, d = [...o.data];
        d[0] = [...wordsOf(d), ...fresh].join(', ');
        commit('lexicon', [put('lexicon', j, encode('lexicon', d))], ['word', String(j), fresh[fresh.length - 1]]);
      } else {
        const line = encode('lexicon', [fresh.join(', '), cat, '', '']);
        const last = lines.length ? lines[lines.length - 1][1] : -1;
        commit('lexicon', [last >= 0 ? after('lexicon', last, line) : append('lexicon', line)], null);
        unpend(cat);
        selectWord(fresh[fresh.length - 1], cat);
      }
    }
    function unpend(cat) { const k = pendingCats.indexOf(cat); if (k >= 0) pendingCats.splice(k, 1); }
    function setLineType(i, type) { const d = [...it('lexicon', i).data]; d[2] = type; replaceItem('lexicon', i, d); }

    function addSyms(i, a, text) {
      const toks = text.split(/[\s,]+/).filter(Boolean);
      if (!toks.length) return;
      if (i === 'new') { const lhs = pendingRule; pendingRule = null; return commit('grammar', [append('grammar', encode('grammar', [lhs, toks.join(' ')]))], null); }
      const [lhs, rhs] = it('grammar', i).data, alts = altsOf(rhs);
      if (a >= alts.length) alts.push([]);
      alts[a].push(...toks);
      if (pendingAlt === i) pendingAlt = null;
      replaceItem('grammar', i, [lhs, altsText(alts)], ['sym', String(i), String(a), String(alts[a].length - 1)]);
    }
    function insertSym(i, a, p, tok) {
      if (i === 'new') return addSyms('new', 0, tok);
      const [lhs, rhs] = it('grammar', i).data, alts = altsOf(rhs);
      if (a >= alts.length) alts.push([]);
      alts[a].splice(p, 0, tok);
      if (pendingAlt === i) pendingAlt = null;
      replaceItem('grammar', i, [lhs, altsText(alts)], ['sym', String(i), String(a), String(p)]);
    }
    function moveSym([i, a, p], [j, b, q]) {
      if (j === 'new') return toast('Drop a label there to start the rule.');
      if (i === j) {
        const [lhs, rhs] = it('grammar', i).data, alts = altsOf(rhs);
        if (b >= alts.length) alts.push([]);
        const [tok] = alts[a].splice(p, 1);
        if (a === b && p < q) q--;
        alts[b].splice(q, 0, tok);
        if (pendingAlt === i) pendingAlt = null;
        const empty = alts.map((x, k) => x.length ? null : k).filter(k => k != null && k < b).length;
        return replaceItem('grammar', i, [lhs, altsText(alts)], ['sym', String(i), String(b - empty), String(q)]);
      }
      const src = it('grammar', i).data, dst = it('grammar', j).data;
      const sa = altsOf(src[1]), da = altsOf(dst[1]);
      const [tok] = sa[a].splice(p, 1);
      if (b >= da.length) da.push([]);
      da[b].splice(q, 0, tok);
      if (pendingAlt === j) pendingAlt = null;
      const changes = [put('grammar', j, encode('grammar', [dst[0], altsText(da)]))];
      changes.push(altsText(sa) ? put('grammar', i, encode('grammar', [src[0], altsText(sa)])) : del('grammar', i));
      commit('grammar', changes, null);
    }
    function removeSym(i, a, p) {
      const [lhs, rhs] = it('grammar', i).data, alts = altsOf(rhs);
      alts[a].splice(p, 1);
      if (!altsText(alts)) { commit('grammar', [del('grammar', i)], null); return toast(`Removed the ${lhs} rule: it had nothing left.`); }
      replaceItem('grammar', i, [lhs, altsText(alts)], null);
    }
    function setQuant(i, a, p, q) {
      const [lhs, rhs] = it('grammar', i).data, alts = altsOf(rhs);
      alts[a][p] = symTok({ s: symOf(alts[a][p]).s, q });
      replaceItem('grammar', i, [lhs, altsText(alts)]);
    }
    function addRule(text) {
      const m = /^(\S+)\s*(?:->|→|::=|:)?\s*(.*)$/.exec(text.trim());
      if (!m) return;
      if (!m[2]) { pendingRule = m[1]; render(); return focusAdd(enc('alt', 'new', 0)); }
      commit('grammar', [append('grammar', encode('grammar', [m[1], m[2]]))], null);
    }

    function dtrEdit(i, fn, next) {
      const d = [...it('composition', i).data], ds = splitTop(d[2]);
      fn(ds); d[2] = ds.join(', ');
      replaceItem('composition', i, d, next);
    }
    function addVars(i, text) {
      const vs = text.split(/[\s,]+/).filter(Boolean);
      if (!vs.length) return;
      if (i === 'new') { const type = pendingVar; pendingVar = null; return commit('vartypes', [append('vartypes', encode('vartypes', [vs.join(', '), type]))], null); }
      const d = [...it('vartypes', i).data];
      d[0] = [...new Set([...varsOf(d), ...vs])].join(', ');
      replaceItem('vartypes', i, d);
    }
    function moveVar(i, v, j) {
      if (i === j) return;
      const src = [...it('vartypes', i).data], dst = [...it('vartypes', j).data];
      const rest = varsOf(src).filter(x => x !== v);
      dst[0] = [...varsOf(dst), v].join(', ');
      const changes = [put('vartypes', j, encode('vartypes', dst))];
      changes.push(rest.length ? put('vartypes', i, encode('vartypes', [rest.join(', '), src[1]])) : del('vartypes', i));
      commit('vartypes', changes, null);
    }
    function removeVar(i, v) {
      const d = [...it('vartypes', i).data], rest = varsOf(d).filter(x => x !== v);
      if (!rest.length) return commit('vartypes', [del('vartypes', i)], null);
      d[0] = rest.join(', '); replaceItem('vartypes', i, d, null);
    }
    function reparent(i, target, add) {
      const d = [...it('types', i).data], name = d[0];
      if (target === name) return;
      // no cycles: the target must not be below the dragged type
      const below = new Set([name]);
      let grew = true;
      while (grew) { grew = false; for (const o of items.types) if (!below.has(o.data[0]) && supsOf(o.data).some(s => below.has(s))) { below.add(o.data[0]); grew = true; } }
      if (target && below.has(target)) return toast(`${target} is below ${name}; it cannot also be above it.`);
      const sups = supsOf(d);
      d[1] = (target ? add ? [...new Set([...sups, target])] : [target] : []).join(' & ');
      replaceItem('types', i, d);
      toast(target ? `${name} is now ${add ? 'also ' : ''}a subtype of ${target}.` : `${name} is now at the top.`);
    }
    function addHlex(type, text) {
      const names = text.split(/[\s,]+/).filter(Boolean);
      if (!names.length) return;
      const model = items.hlex.find(o => supsOf(o.data)[0] === type);
      const phon = model && /PHON\s*</.test(model.data[2]);
      const lines = names.map(n => encode('hlex', [n, type, phon ? `[PHON <"${n}">]` : '']));
      const last = items.hlex.reduce((k, o, j) => supsOf(o.data)[0] === type ? j : k, -1);
      commit('hlex', [last >= 0 ? after('hlex', last, lines.join('\n')) : append('hlex', lines.join('\n'))], null);
    }
    function moveItem(id, i, j) {
      const list = items[id];
      if (i === j || j < 0 || j >= list.length) return;
      const order = list.map(o => o.text);
      order.splice(j, 0, order.splice(i, 1)[0]);
      // keep the comments and blank lines between entries where they are
      const changes = list.map((o, k) => ({ start: o.start, end: o.end, text: order[k] }));
      commit(id, changes, ['item', id, String(j)]);
    }
    function duplicate(id, i) { commit(id, [after(id, i, it(id, i).text)], ['item', id, String(i + 1)]); }
    function removeItem(id, i) { commit(id, [del(id, i)], null); }

    function newTemplate(trigger, bodySrc) {
      const name = trigger === '*' ? 'New template' : trigger;
      const line = bodySrc ? encode('templates', [name, trigger, bodySrc]) : encode('templates', [name, trigger, `[${trigger === '*' ? 'XP' : trigger} _ _]`]);
      commit('templates', [append('templates', line)], ['tn', 'templates', String(items.templates.length), 'body', '0']);
      focusSel();
    }

    /* Selection-based actions */
    function remove() {
      if (!sel) return;
      const [k, a, b, c, d] = sel;
      const s = sel; sel = null;
      switch (k) {
        case 'label': return removeItem('labels', +a);
        case 'btype': return setBaseTypes(get('baseTypes').split(/\s+/).filter(x => x !== a));
        case 'word': return commit('lexicon', [dropWord(+a, b)], null);
        case 'sym': return removeSym(+a, +b, +c);
        case 'lhs': return removeItem('grammar', +a);
        case 'var': return removeVar(+a, b);
        case 'dtr': return dtrEdit(+a, ds => ds.splice(+b, 1), null);
        case 'tn': return removeNode(a, +b, c, d);
        case 'trig': case 'name': return removeItem(a === 'rewrite' || a === 'templates' ? a : 'templates', +(k === 'trig' ? a : b));
        case 'item': return removeItem(a, +b);
      }
      sel = s;
    }
    function removeNode(sec, i, side, path) {
      treeEdit(sec, i, side, path, (doc, p) => {
        if (!p.parent && doc.roots.length === 1) { toast('The top node cannot be removed; delete the whole ' + (sec === 'templates' ? 'template' : 'transformation') + ' instead.'); return false; }
        p.siblings.splice(p.index, 1);
        return p.parent ? path.split('.').slice(0, -1).join('.') : '0';
      });
    }
    function addNode(sec, i, side, path, where, label = '_') {
      treeEdit(sec, i, side, path, (doc, p) => {
        const n = Tree.mk(label);
        if (where === 'child') { if (p.node.label === '_' && !p.node.ch.length) p.node.label = 'X'; p.node.ch.push(n); return path + '.' + (p.node.ch.length - 1); }
        if (!p.parent && !(sec === 'rewrite' && side === 'rhs')) { toast('The top of a tree cannot have a sister here.'); return false; }
        p.siblings.splice(p.index + 1, 0, n);
        return path.split('.').slice(0, -1).concat(p.index + 1).join('.');
      });
    }
    function selItem(s = sel) {
      if (!s) return null;
      const [k, a, b] = s;
      if (k === 'item' || k === 'tn' || k === 'name') return [a, +b];
      return { label: ['labels', +a], word: ['lexicon', +a], sym: ['grammar', +a], lhs: ['grammar', +a], dtr: ['composition', +a], var: ['vartypes', +a], trig: ['templates', +a] }[k] || null;
    }
    function duplicateSel() {
      if (!sel) return;
      const [k, a, b, c] = sel;
      if (k === 'sym') { const [lhs, rhs] = it('grammar', +a).data, alts = altsOf(rhs); alts[+b].splice(+c + 1, 0, alts[+b][+c]); return replaceItem('grammar', +a, [lhs, altsText(alts)], ['sym', a, b, String(+c + 1)]); }
      if (k === 'word' || k === 'var' || k === 'tn') return;
      const at = selItem(); if (at) duplicate(...at);
    }
    function moveSel(dir) {
      if (!sel) return;
      const [k, a, b] = sel;
      if (k === 'item') return moveItem(a, +b, +b + dir);
      if (k === 'label') { moveItem('labels', +a, +a + dir); sel = ['label', String(+a + dir)]; return render(); }
    }
    function use() {
      const [k, a, b] = sel;
      if (k === 'label') return api.useRow('categories', { label: it('labels', +a).data[0] }, it('labels', +a).line - 1);
      if (k === 'word' || (k === 'item' && a === 'lexicon')) {
        const i = k === 'word' ? +a : +b, o = it('lexicon', i);
        return api.useRow('lexicon', { words: k === 'word' ? b : wordsOf(o.data)[0], cat: o.data[1] }, o.line - 1);
      }
      const [, i] = selItem();
      api.useRow('templates', {}, it('templates', i).line - 1);
    }

    /* ── Inline renaming in place ── */
    function inline(el, value, done, { replace = false } = {}) {
      const old = shell.querySelector('.te-inline');
      if (old) { old.blur(); if (old.isConnected) old.remove(); }
      if (!el.isConnected) el = selectedEl() || el;
      const input = document.createElement('input');
      input.className = 'te-inline'; input.value = value; input.spellcheck = false;
      const place = () => {
        const r = el.getBoundingClientRect(), box = shell.getBoundingClientRect();
        input.style.cssText = `left:${r.left - box.left}px;top:${r.top - box.top}px;min-width:${Math.max(r.width, 60)}px;height:${r.height}px`;
      };
      place();
      shell.append(input);
      input.focus();
      if (replace) input.setSelectionRange(input.value.length, input.value.length); else input.select();
      let gone = false;
      const follow = () => { if (el.isConnected) place(); };
      main.addEventListener('scroll', follow);
      const finish = ok => { if (gone) return; gone = true; main.removeEventListener('scroll', follow); const v = input.value.trim(); input.remove(); if (ok && v !== value) done(v); else focusSel(); };
      input.onkeydown = e => {
        e.stopPropagation();
        if (e.key === 'Enter') { e.preventDefault(); finish(true); }
        if (e.key === 'Escape') { e.preventDefault(); finish(false); }
        if (e.key === 'Tab' && el.classList.contains('mt-n')) { e.preventDefault(); const v = input.value.trim(); gone = true; input.remove(); treeTab(e.shiftKey, v !== value ? v : null); }
      };
      input.onblur = () => finish(true);
    }
    function rename(el) {
      const [k, a, b, c, d] = dec(el.dataset.s);
      const text = el.textContent.trim();
      switch (k) {
        case 'label': return inline(el, it('labels', +a).data[0], v => renameLabel(+a, v));
        case 'btype': return inline(el, a, v => setBaseTypes(get('baseTypes').split(/\s+/).map(x => x === a ? v : x)));
        case 'word': return inline(el, b, v => renameWord(+a, b, v));
        case 'sym': return inline(el, symOf(altsOf(it('grammar', +a).data[1])[+b][+c]).s, v => { const alts = altsOf(it('grammar', +a).data[1]); alts[+b][+c] = symTok({ ...symOf(alts[+b][+c]), s: v }); replaceItem('grammar', +a, [it('grammar', +a).data[0], altsText(alts)]); });
        case 'lhs': return inline(el, it('grammar', +a).data[0], v => replaceItem('grammar', +a, [v, it('grammar', +a).data[1]]));
        case 'var': return inline(el, b, v => { const dd = [...it('vartypes', +a).data]; dd[0] = varsOf(dd).map(x => x === b ? v : x).join(', '); replaceItem('vartypes', +a, dd, ['var', a, v]); });
        case 'dtr': return inline(el, splitTop(it('composition', +a).data[2])[+b], v => dtrEdit(+a, ds => { ds[+b] = v; }));
        case 'trig': return inline(el, it('templates', +a).data[1], v => { const dd = [...it('templates', +a).data]; dd[1] = v || '*'; replaceItem('templates', +a, dd); });
        case 'name': return inline(el, it(a, +b).data[0], v => { const dd = [...it(a, +b).data]; dd[0] = v || dd[0]; replaceItem(a, +b, dd); });
        case 'tn': { const n = nodeAt(a, +b, c, d); return inline(el, n?.label === '_' ? '' : n?.label || '', v => relabel(a, +b, c, d, v)); }
        case 'item':
          if (a === 'types') return inline(el, it('types', +b).data[0], v => renameType(it('types', +b).data[0], v));
          if (a === 'hlex') return inline(el, it('hlex', +b).data[0], v => { const dd = [...it('hlex', +b).data]; dd[0] = v; replaceItem('hlex', +b, dd); });
          if (a === 'vartypes') return inline(el, it('vartypes', +b).data[1], v => { const dd = [...it('vartypes', +b).data]; dd[1] = v; replaceItem('vartypes', +b, dd); });
      }
      return text;
    }
    // Tab in a tree: add a daughter (or with Shift a sister) and start typing its label.
    function treeTab(shift, label) {
      if (!sel || sel[0] !== 'tn') return;
      const [, sec, i, side, path] = sel;
      if (label != null) treeEdit(sec, +i, side, path, (doc, p) => { p.node.label = label || '_'; });
      addNode(sec, +i, side, sel[4], shift ? 'sister' : 'child');
      requestAnimationFrame(() => { const el = selectedEl(); if (el) inline(el, '', v => treeEdit(sec, +i, side, sel[4], (doc, p) => { p.node.label = v || '_'; })); });
    }
    const selectedEl = () => sel && [...root.querySelectorAll('[data-s]')].find(x => x.dataset.s === selKey(sel));
    function focusSel() {
      requestAnimationFrame(() => {
        if (shell.querySelector('.te-inline') || document.activeElement?.matches?.('input,textarea,select')) return;
        selectedEl()?.focus({ preventScroll: false });
      });
    }
    function focusAdd(key) { requestAnimationFrame(() => { const el = root.querySelector(`[data-add="${key}"]`); el?.focus(); el?.scrollIntoView({ block: 'nearest' }); }); }
    let picked = null;
    function select(s, { focus = true, click = false } = {}) {
      picked = click && s ? { key: selKey(s), at: Date.now() } : null;
      sel = s; mark(); inspector(true);
      if (s && matchMedia('(max-width: 760px)').matches) setRail(false, false);
      if (focus) focusSel();
    }

    /* ── Drag and drop ── */
    let drag = null, skipClick = false;
    const caret = document.createElement('div'); caret.className = 'te-caret'; caret.hidden = true; shell.append(caret);
    const trash = shell.querySelector('.te-trash');
    const REMOVABLE = new Set(['label', 'word', 'sym', 'var', 'dtr', 'tn', 'item', 'htype', 'hentry', 'btype']);
    function payloadOf(el) { return dec(el.dataset.drag || el.dataset.s); }
    // What a drop would do, or null. test=true only asks.
    function dropAction(p, t, info) {
      const [pk] = p, [tk, x, y, z, w] = t;
      if (tk === 'trash') return REMOVABLE.has(pk) && !(pk === 'item' && p[1] === 'labels') ? () => { sel = pk === 'type' ? null : (pk === 'htype' ? ['item', 'types', p[1]] : pk === 'hentry' ? ['item', 'hlex', p[1]] : p); remove(); } : null;
      const label = pk === 'label' ? it('labels', +p[1])?.data[0] : null;
      const type = pk === 'type' ? p[1] : null;
      switch (tk) {
        case 'labels': return pk === 'label' ? () => { const i = +p[1]; let j = info.index; if (j > i) j--; if (j !== i) { moveItem('labels', i, j); sel = ['label', String(j)]; render(); } } : null;
        case 'btypes': return null;
        case 'lcat': return pk === 'word' ? () => moveWordToCat(+p[1], p[2], x) : null;
        case 'lnew': return pk === 'label' ? () => { if (!pendingCats.includes(label)) pendingCats.push(label); render(); focusAdd(enc('word', label)); } : null;
        case 'lline': return pk === 'word' ? () => moveWordToLine(+p[1], p[2], +x) : type ? () => setLineType(+x, type) : null;
        case 'ltype': return type ? () => setLineType(+x, type) : pk === 'word' ? () => moveWordToLine(+p[1], p[2], +x) : null;
        case 'lword':
          if (label) return () => moveWordToCat(+x, y, label);
          if (type) return () => { const d = it('lexicon', +x).data; if (wordsOf(d).length === 1) return setLineType(+x, type); splitWord(+x, y); load(); const j = items.lexicon.findIndex(o => wordsOf(o.data).length === 1 && wordsOf(o.data)[0] === y && o.data[1] === d[1]); if (j >= 0) setLineType(j, type); };
          if (pk === 'word') return () => moveWordToLine(+p[1], p[2], +x);
          return null;
        case 'lhs': return label ? () => replaceItem('grammar', +x, [label, it('grammar', +x).data[1]]) : null;
        case 'alt':
          if (label) return () => insertSym(x === 'new' ? 'new' : +x, +y, info.index, label);
          if (pk === 'sym') return () => moveSym([+p[1], +p[2], +p[3]], [x === 'new' ? 'new' : +x, +y, info.index]);
          return null;
        case 'psnew': return label ? () => { pendingRule = label; render(); focusAdd(enc('alt', 'new', 0)); } : null;
        case 'dtrs':
          if (type) return () => dtrEdit(+x, ds => ds.splice(info.index ?? ds.length, 0, type), ['dtr', x, String(info.index ?? splitTop(it('composition', +x).data[2]).length)]);
          if (pk === 'dtr' && p[1] === x) return () => dtrEdit(+x, ds => { const [m] = ds.splice(+p[2], 1); let j = info.index ?? ds.length; if (j > +p[2]) j--; ds.splice(j, 0, m); });
          return null;
        case 'dtr':
          if (type) return () => dtrEdit(+x, ds => { ds[+y] = type; }, ['dtr', x, y]);
          if (pk === 'dtr' && p[1] === x && p[2] !== y) return () => dtrEdit(+x, ds => { const [m] = ds.splice(+p[2], 1); ds.splice(+y, 0, m); }, ['dtr', x, y]);
          return null;
        case 'vline': return pk === 'var' ? () => moveVar(+p[1], p[2], +x) : null;
        case 'vtype': return pk === 'var' ? () => moveVar(+p[1], p[2], +x) : type ? () => { const d = [...it('vartypes', +x).data]; d[1] = type; replaceItem('vartypes', +x, d); } : null;
        case 'vnew': return type ? () => { pendingVar = type; render(); focusAdd(enc('var', 'new')); } : null;
        case 'tn':
          if (label || pk === 'piece') return () => relabel(x, +y, z, w, label || pieceLabel(x, +y, p[1]));
          return null;
        case 'tnadd':
          if (label || pk === 'piece') return () => addNode(x, +y, z, w, 'child', label || pieceLabel(x, +y, p[1]));
          if (pk === 'tn' && p[1] === x && p[2] === y && p[3] === z && !(w + '.').startsWith(p[4] + '.')) return () => moveNode(p, w);
          return null;
        case 'trig': return label ? () => { const d = [...it('templates', +x).data]; d[1] = label; replaceItem('templates', +x, d); } : null;
        case 'tpnew': return label ? () => newTemplate(label) : null;
        case 'lavm': return label ? () => { const d = [...it('labelavms', +x).data]; d[0] = label; replaceItem('labelavms', +x, d); } : null;
        case 'htype': return pk === 'htype' ? () => reparent(+p[1], it('types', +x).data[0], info.shift) : null;
        case 'htop': return pk === 'htype' ? () => reparent(+p[1], '', false) : null;
        case 'hbucket': return pk === 'hentry' ? () => { const d = [...it('hlex', +p[1]).data]; const s = supsOf(d); s[0] = x; d[1] = s.join(' & '); replaceItem('hlex', +p[1], d, ['item', 'hlex', p[1]]); } : null;
        case 'list': return pk === 'item' && p[1] === x ? () => { const i = +p[2]; let j = info.index; if (j > i) j--; moveItem(x, i, j); } : null;
        // a type from the hierarchy dropped into a feature structure in the inspector
        case 'avm': return pk === 'htype' && y !== 'row' ? () => info.el?.closest('.ave')?.__ave?.dropType(x, y, it('types', +p[1]).data[0]) : null;
      }
      return null;
    }
    function moveNode(p, toPath) {
      const [, sec, i, side, from] = p;
      treeEdit(sec, +i, side, from, (doc, pl) => {
        if (!pl.parent) { toast('Drag a node, not the top of the tree.'); return false; }
        const target = locate(doc, toPath);
        pl.siblings.splice(pl.index, 1);
        target.node.ch.push(pl.node);
        // the target's path shifts if it came after the moved node among the same sisters
        const fp = from.split('.').map(Number), tp = toPath.split('.').map(Number), n = fp.length - 1;
        if (tp.length > n && fp.slice(0, n).every((v, k) => v === tp[k]) && tp[n] > fp[n]) tp[n]--;
        return [...tp, target.node.ch.length - 1].join('.');
      });
    }
    // Where in a row of chips the drop would land.
    function slot(container, x, y) {
      const kids = [...container.querySelectorAll(':scope > [data-ix], :scope > * > [data-ix]')].filter(k => k.closest('[data-drop]') === container || k.parentElement === container);
      if (!kids.length) return { index: 0, rect: null };
      let best = null, bd = Infinity;
      for (const k of kids) {
        const r = k.getBoundingClientRect();
        const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0, dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
        const dist = dx + dy * 3;
        if (dist < bd) { bd = dist; best = { k, r }; }
      }
      const vertical = best.r.width > container.getBoundingClientRect().width * .6;
      const afterIt = vertical ? y > best.r.top + best.r.height / 2 : x > best.r.left + best.r.width / 2;
      return { index: +best.k.dataset.ix + (afterIt ? 1 : 0), rect: best.r, after: afterIt, vertical };
    }
    function showCaret(s) {
      if (!s?.rect) { caret.hidden = true; return; }
      const box = shell.getBoundingClientRect(), r = s.rect;
      caret.hidden = false;
      caret.classList.toggle('h', !!s.vertical);
      if (s.vertical) caret.style.cssText = `left:${r.left - box.left}px;top:${(s.after ? r.bottom : r.top) - box.top - 2}px;width:${r.width}px;height:3px`;
      else caret.style.cssText = `left:${(s.after ? r.right + 2 : r.left - 3) - box.left}px;top:${r.top - box.top}px;width:3px;height:${r.height}px`;
    }
    root.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('input,textarea,select,.ti-avm,.te-inline')) return;
      const el = e.target.closest('[data-drag],[data-s]');
      if (!el || !rail.contains(el) && !main.contains(el)) return;
      const payload = payloadOf(el);
      if (!['label', 'type', 'piece', 'word', 'sym', 'var', 'dtr', 'tn', 'item', 'htype', 'hentry'].includes(payload[0])) return;
      drag = { el, payload, x: e.clientX, y: e.clientY, on: false, target: null, action: null };
    });
    window.addEventListener('pointermove', e => {
      if (!drag) return;
      if (!drag.on) {
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
        drag.on = true;
        drag.ghost = document.createElement('div');
        drag.ghost.className = 'te-ghost';
        drag.ghost.textContent = drag.el.classList.contains('tp-card') || drag.el.classList.contains('te-grip') ? (drag.el.closest('[data-ix]')?.querySelector('b,.tp-name,.chip')?.textContent || 'item') : drag.el.textContent.trim().slice(0, 40);
        document.body.append(drag.ghost);
        document.body.classList.add('te-dragging');
        trash.hidden = !REMOVABLE.has(drag.payload[0]) || (drag.payload[0] === 'item' && drag.payload[1] === 'labels');
        // show where it can go
        root.querySelectorAll('[data-drop]').forEach(t => { if (dropAction(drag.payload, dec(t.dataset.drop), { index: 0, test: true })) t.classList.add('te-can'); });
        root.querySelector('.te-inline')?.blur();
      }
      drag.ghost.style.left = e.clientX + 'px'; drag.ghost.style.top = e.clientY + 'px';
      const under = document.elementFromPoint(e.clientX, e.clientY);
      let t = under?.closest('[data-drop]'), action = null, s = null;
      const info = { shift: e.shiftKey };
      while (t && root.contains(t)) {
        s = ['alt', 'dtrs', 'labels', 'list'].includes(dec(t.dataset.drop)[0]) ? slot(t, e.clientX, e.clientY) : null;
        info.index = s?.index ?? 0; info.el = t;
        action = dropAction(drag.payload, dec(t.dataset.drop), info);
        if (action) break;
        t = t.parentElement?.closest('[data-drop]');
      }
      showCaret(action ? s : null);
      if (drag.target !== t) { drag.target?.classList.remove('te-over'); if (action) t.classList.add('te-over'); }
      drag.target = action ? t : null; drag.action = action;
      // scroll the page near its edges
      const mr = main.getBoundingClientRect();
      drag.scroll = e.clientX > mr.left && e.clientX < mr.right ? (e.clientY < mr.top + 50 ? -1 : e.clientY > mr.bottom - 50 ? 1 : 0) : 0;
      if (drag.scroll && !drag.raf) { const step = () => { if (!drag?.scroll) { if (drag) drag.raf = null; return; } main.scrollTop += drag.scroll * 12; drag.raf = requestAnimationFrame(step); }; drag.raf = requestAnimationFrame(step); }
    });
    const endDrag = cancel => {
      if (!drag) return;
      const d = drag; drag = null;
      if (!d.on) return;
      d.ghost.remove(); caret.hidden = true; trash.hidden = true;
      document.body.classList.remove('te-dragging');
      root.querySelectorAll('.te-can,.te-over').forEach(x => x.classList.remove('te-can', 'te-over'));
      skipClick = true; setTimeout(() => { skipClick = false; });
      if (!cancel && d.action) d.action();
    };
    window.addEventListener('pointerup', () => endDrag(false));
    window.addEventListener('pointercancel', () => endDrag(true));
    window.addEventListener('keydown', e => { if (drag?.on && e.key === 'Escape') { e.preventDefault(); endDrag(true); } }, true);

    /* ── Clicks, keys, typing ── */
    root.addEventListener('click', e => {
      if (skipClick) return;
      const b = e.target.closest('[data-do],[data-jump],[data-s]');
      if (!b || b.closest('.ti-avm')) {
        if (!b && main.contains(e.target) && !e.target.closest('input,textarea,select,.te-settings-slot') && sel) select(null, { focus: false });
        return;
      }
      if (b.dataset.jump) return jump(b.dataset.jump);
      if (b.dataset.do) return act(b.dataset.do, b);
      if (insp.contains(b)) return;
      const s = dec(b.dataset.s);
      if (sel && selKey(sel) === b.dataset.s && picked?.key === b.dataset.s && Date.now() - picked.at > 450 && b.matches('.chip,.mt-n,.th-type,.tp-trig,.tp-name,.rw-name')) return rename(b);
      if (sel && selKey(sel) === b.dataset.s) return;
      select(s, { click: true });
    });
    root.addEventListener('dblclick', e => {
      const b = e.target.closest('[data-s]');
      if (!b || insp.contains(b) || b.closest('.tp-card,.rw-card,.cp-card,.te-row') === b) return;
      e.preventDefault(); select(dec(b.dataset.s), { focus: false }); rename(b);
    });
    function act(op, b) {
      const [k, a, bb, c, d] = sel || [];
      switch (op) {
        case 'deselect': select(null, { focus: false }); return main.focus({ preventScroll: true });
        case 'rename-theory': return inline(b, get('name'), v => { api.setName(v); render(); });
        case 'issues': return nextProblem();
        case 'problem': return gotoProblem(problems()[+b.dataset.k]);
        case 'rail': return setRail(!shell.classList.contains('rail-open'));
        case 'enable': return api.enable(b.dataset.f);
        case 'text': { const id = b.dataset.sec; if (textMode.has(id)) textMode.delete(id); else textMode.add(id); render(); if (textMode.has(id)) root.querySelector(`[data-text="${id}"]`)?.focus(); return; }
        case 'fold': { const t = b.dataset.t; if (folded.has(t)) folded.delete(t); else folded.add(t); return render(); }
        case 'alt': pendingAlt = +b.dataset.i; render(); return focusAdd(enc('alt', b.dataset.i, altsOf(it('grammar', +b.dataset.i).data[1]).length));
        case 'tpl-blank': return newTemplate('*');
        case 'tpl-tree': { const t = api.treePattern(); if (t) newTemplate(t.trigger, t.body); return; }
        case 'comp-new': return commit('composition', [append('composition', encode('composition', ['New rule', '', 'a', '#0']))], ['item', 'composition', String(items.composition.length)]);
        case 'rw-new': return commit('rewrite', [append('rewrite', encode('rewrite', ['New transformation', '', '[S ?a ?b]', '[S ?b ?a]']))], ['item', 'rewrite', String(items.rewrite.length)]);
        case 'add-row': return addRow(b.dataset.sec);
        case 'goto': return select(dec(b.dataset.s));
        // inspector actions
        case 'delete': return remove();
        case 'delete-item': { const at = selItem(); sel = null; return at && removeItem(...at); }
        case 'dup': return duplicateSel();
        case 'use': return use();
        case 'locate': return api.locate(it('labels', +a).data[0]);
        case 'colour': { const o = it('labels', +a); replaceItem('labels', +a, [o.data[0], b.dataset.c]); if (b.dataset.c) api.setColours(true); return inspector(true); }
        case 'split': return splitWord(+a, bb);
        case 'quant': return setQuant(+a, +bb, +c, b.dataset.q);
        case 'kind': { const cur = [...it('lrules', +bb).data]; cur[1] = b.dataset.q; return replaceItem('lrules', +bb, cur); }
        case 'subtype': { const name = it('types', +bb).data[0]; let n = 1; while (items.types.some(o => o.data[0] === `${name}-${n}`)) n++; return commit('types', [after('types', +bb, encode('types', [`${name}-${n}`, name, '']))], ['item', 'types', String(+bb + 1)]); }
        case 'from-tree': { const t = api.treePattern(); const [, i] = selItem(); const cur = [...it('templates', i).data]; cur[1] = t.trigger; cur[2] = t.body; return replaceItem('templates', i, cur); }
        case 'tn-child': return addNode(a, +bb, c, d, 'child');
        case 'tn-sister': return addNode(a, +bb, c, d, 'sister');
        case 'tn-delete': return removeNode(a, +bb, c, d);
      }
    }
    function addRow(id) {
      const blank = { aliases: '@alias NAME PATH', irregular: '@irreg stem form spelling', labelavms: 'XP : [phrase]', lrules: 'New rule (i): [lexeme] => [word]' }[id];
      commit(id, [append(id, blank)], ['item', id, String(items[id].length)]);
    }
    function nextProblem() {
      const list = problems();
      if (!list.length) return;
      nextProblem.k = ((nextProblem.k ?? -1) + 1) % list.length;
      gotoProblem(list[nextProblem.k]);
    }
    function gotoProblem(e) {
      if (!e) return;
      const id = issueSection(e);
      if (!id || !items[id]) { jump('settings'); return; }
      if (!visible(secOf(id))) textMode.add(id);
      const i = items[id].findIndex(o => o.line === e.line);
      if (i < 0) { textMode.add(id); render(); return jump(id); }
      const s = id === 'lexicon' ? ['word', String(i), wordsOf(items.lexicon[i].data)[0]] : ['item', id, String(i)];
      select(s);
      requestAnimationFrame(() => selectedEl()?.scrollIntoView({ block: 'center' }));
    }
    function jump(id) {
      const el = root.querySelector(id === 'settings' ? '#te-settings' : '#te-' + id);
      if (!el) return;
      el.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
      setRail(false);
    }

    function setRail(open, focus = true) {
      shell.classList.toggle('rail-open', open);
      root.querySelector('.te-railbtn')?.setAttribute('aria-expanded', String(open));
      if (focus) (open ? rail.querySelector('[data-do=rail]') : root.querySelector('.te-railbtn'))?.focus({ preventScroll: true });
    }
    function syncSection() {
      const sections = [...main.querySelectorAll('.te-sec')];
      const top = main.getBoundingClientRect().top + 80;
      const active = sections.filter(s => s.getBoundingClientRect().top <= top).at(-1) || sections[0];
      rail.querySelectorAll('[data-jump]').forEach(b => {
        if (b.dataset.jump === active?.id.replace('te-', '')) b.setAttribute('aria-current', 'location');
        else b.removeAttribute('aria-current');
      });
    }
    let scrollFrame;
    main.addEventListener('scroll', () => { cancelAnimationFrame(scrollFrame); scrollFrame = requestAnimationFrame(syncSection); });
    root.addEventListener('pointerdown', e => {
      if (shell.classList.contains('rail-open') && !rail.contains(e.target) && !e.target.closest('[data-do=rail]')) setRail(false, false);
    });

    root.addEventListener('keydown', onKey);
    // keys pressed while nothing has focus (after a drop, say) still act on the selection
    document.addEventListener('keydown', e => { if ((e.target === document.body || e.target === document.documentElement) && root.offsetParent && sel && !e.defaultPrevented) onKey(e); });
    function onKey(e) {
      const t = e.target;
      if (e.key === 'Escape' && shell.classList.contains('rail-open')) {
        e.preventDefault(); e.stopPropagation(); setRail(false); return;
      }
      if (t.matches('.te-add')) return addKey(e);
      if (t.matches('[data-text]')) return;
      if (insp.contains(t)) {
        if (t.matches('input:not([type=checkbox])') && e.key === 'Enter') { e.preventDefault(); t.dispatchEvent(new Event('change', { bubbles: true })); t.blur(); focusSel(); }
        if (e.key === 'Escape' && !t.closest('.ti-avm')) { t.blur(); focusSel(); }
        return;
      }
      if (t.matches('input,textarea,select')) return;
      const mod = e.metaKey || e.ctrlKey;
      if (!sel) return;
      const k = sel[0];
      const stop = () => { e.preventDefault(); e.stopPropagation(); };
      if (e.key === 'Escape') { stop(); return select(k === 'tn' ? ['item', sel[1], sel[2]] : null, { focus: k === 'tn' }); }
      if (e.key === 'Delete' || e.key === 'Backspace') { stop(); return remove(); }
      if (mod && e.key.toLowerCase() === 'd') { stop(); return duplicateSel(); }
      if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { stop(); return moveSel(e.key === 'ArrowUp' ? -1 : 1); }
      if (k === 'sym' && ['?', '*', '+', '1'].includes(e.key) && !mod) { stop(); return setQuant(+sel[1], +sel[2], +sel[3], e.key === '1' ? '' : e.key); }
      if (k === 'tn') {
        const [, sec, i, side, path] = sel;
        if (e.key === 'Tab') { stop(); return treeTab(e.shiftKey, null); }
        if (e.key.startsWith('Arrow') && !e.altKey) {
          stop();
          const ps = path.split('.').map(Number);
          let next = null;
          if (e.key === 'ArrowUp' && ps.length > 1) next = ps.slice(0, -1);
          if (e.key === 'ArrowDown' && nodeAt(sec, +i, side, path)?.ch.length) next = [...ps, 0];
          if (e.key === 'ArrowLeft' && ps[ps.length - 1] > 0) next = [...ps.slice(0, -1), ps[ps.length - 1] - 1];
          if (e.key === 'ArrowRight' && nodeAt(sec, +i, side, [...ps.slice(0, -1), ps[ps.length - 1] + 1].join('.'))) next = [...ps.slice(0, -1), ps[ps.length - 1] + 1];
          if (!next && side === 'lhs' && e.key === 'ArrowRight' && ps.length === 1 && sec === 'rewrite') return select(['tn', sec, i, 'rhs', '0']);
          if (!next && side === 'rhs' && e.key === 'ArrowLeft' && ps.length === 1 && ps[0] === 0) return select(['tn', sec, i, 'lhs', '0']);
          if (next) return select(['tn', sec, i, side, next.join('.')]);
          return;
        }
        if (e.key.length === 1 && !mod && !e.altKey) { stop(); const el = selectedEl(); if (el) { inline(el, e.key, v => relabel(sec, +i, side, path, v), { replace: true }); } return; }
      }
      if ((e.key === 'Enter' || e.key === 'F2') && !e.repeat) { const el = t.matches?.('[data-s]') && !t.matches('[data-do]') ? t : selectedEl(); if (el) { stop(); return rename(el); } }
    }
    function addKey(e) {
      const t = e.target;
      if (e.key === 'Escape') { t.value = ''; t.blur(); return; }
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const v = t.value.trim(), key = t.dataset.add;
      if (!v) return;
      t.value = '';
      const [k, a, b] = dec(key);
      switch (k) {
        case 'label': {
          const names = v.split(/[\s,]+/).filter(Boolean).filter(n => !items.labels.some(o => o.data[0] === n));
          if (!names.length) return toast('Those labels already exist.');
          commit('labels', [append('labels', names.join('\n'))], null);
          return focusAdd('label');
        }
        case 'btype': setBaseTypes([...get('baseTypes').split(/\s+/), ...v.split(/[\s,]+/)]); return focusAdd('btype');
        case 'word': addWords(a, v); return focusAdd(enc('word', a));
        case 'lexline': {
          const m = /^(.+?)\s*:\s*([^:]+?)(?:\s*:\s*(.*))?$/.exec(v);
          if (!m) return toast('Type the word, a colon and its category, e.g. runs : V');
          const rest = m[3] ? m[3].split(':') : [];
          commit('lexicon', [append('lexicon', encode('lexicon', [m[1].split(/[\s,]+/).filter(Boolean).join(', '), m[2], (rest[0] || '').trim(), rest.slice(1).join(':').trim()]))], null);
          return focusAdd('lexline');
        }
        case 'alt': addSyms(a === 'new' ? 'new' : +a, +b, v); return focusAdd(key);
        case 'rule': addRule(v.replace(/→/g, '->')); return focusAdd('rule');
        case 'var': addVars(a === 'new' ? 'new' : +a, v); return focusAdd(a === 'new' ? 'vline' : key);
        case 'vline': {
          const m = /^(.+?)\s*:\s*(\S+)$/.exec(v);
          if (!m) { pendingVar = v; render(); return focusAdd(enc('var', 'new')); }
          commit('vartypes', [append('vartypes', encode('vartypes', [m[1], m[2]]))], null);
          return focusAdd('vline');
        }
        case 'htype': {
          const m = /^(\S+?)\s*(?::=?|<|⊑)\s*(.*)$/.exec(v) || [null, v, ''];
          if (items.types.some(o => o.data[0] === m[1])) return toast('That type already exists.');
          commit('types', [append('types', encode('types', [m[1], m[2].split(/[\s&,]+/).filter(Boolean).join(' & '), '']))], null);
          return focusAdd('htype');
        }
        case 'hentry': addHlex(a, v); return focusAdd(key);
      }
    }
    // Inspector edits
    let timer = null;
    insp.addEventListener('input', e => {
      const t = e.target;
      if (!t.name || t.closest('.ti-avm') || t.hasAttribute('data-commit') || t.type === 'checkbox') return;
      clearTimeout(timer);
      const view = currentView;
      timer = setTimeout(() => view?.apply?.(t.name, t.value, t), 160);
    });
    insp.addEventListener('change', e => {
      const t = e.target;
      if (!t.name || t.closest('.ti-avm')) return;
      clearTimeout(timer);
      currentView?.apply?.(t.name, t.type === 'checkbox' ? t.checked : t.value, t);
    });
    root.addEventListener('input', e => {
      const t = e.target;
      if (t.type === 'search') { query = t.value.trim(); render(); return; }
      if (t.dataset.text) {
        clearTimeout(timer);
        const s = secOf(t.dataset.text);
        timer = setTimeout(() => { api.set(s.key, t.value, t); }, 250);
      }
    });

    /* ── Mount API ── */
    let stale = false;
    api.settings.addEventListener('focusout', () => { if (stale) setTimeout(() => { if (!api.settings.contains(document.activeElement)) { stale = false; render(); } }); });
    function refresh() {
      if (!main.isConnected) return;
      if (api.settings.contains(document.activeElement) && root.contains(api.settings)) { stale = true; return; }
      const sigNow = signature(), errNow = JSON.stringify(problems());
      if (sigNow !== lastSig || errNow !== lastErr) {
        // a text editor being typed in keeps its own content
        const typing = document.activeElement?.dataset?.text;
        if (typing && sigNow !== lastSig && errNow === lastErr) { lastSig = sigNow; return; }
        render();
      } else status();
    }
    return {
      show(id) { render(); if (id) requestAnimationFrame(() => jump(id)); },
      refresh,
      repaint() { inspFor = ''; render(); inspector(true); },
      focusSearch() { const s = root.querySelector('input[type=search]'); s?.focus(); s?.select(); },
      reset() { sel = null; query = ''; folded.clear(); textMode.clear(); pendingCats.length = 0; pendingAlt = pendingRule = pendingVar = null; },
      commands() {
        const cmd = (t, run) => ({ grp: 'Theory', t, run });
        return [cmd('Find in theory', () => this.focusSearch()), cmd('Theory settings', () => jump('settings')),
          cmd('Add a label', () => focusAdd('label')),
          ...shown().flatMap(s => [cmd('Go to ' + s.title, () => jump(s.id)), cmd((textMode.has(s.id) ? 'Edit visually: ' : 'Edit as text: ') + s.title, () => { if (textMode.has(s.id)) textMode.delete(s.id); else textMode.add(s.id); render(); jump(s.id); })])];
      },
    };
  }
  return { mount };
})();
