'use strict';
/* Treditor — the feature-structure (AVM) editor.
   It looks like the printed AVM, and you build it by pointing rather than typing:
     click a value or a type      → a picker with the types the signature allows there (subtypes of
                                    what the feature expects), shapes ([ ] ⟨ ⟩ { }), tags to share with,
                                    and a box that also takes any value in the text syntax
     click a feature              → rename it, move it, remove it
     “+CASE” under a matrix       → add a feature the type allows (“fill all” adds every one)
     drag a value onto another    → structure-share them (one tag, the value written once);
                                    hold Alt to copy instead
     drag a feature or list item  → move it, within its matrix or list or to another
     keys                         → arrows move, Enter opens, typing starts the picker, Delete clears,
                                    [ < { make a matrix, list or set, # tags, Alt+↑↓ moves a row
   The text syntax stays the source of truth (see avm.js), so nothing is ever lost.                  */
const AvmEditor = (() => {
  const { parse, str, fullySpecify, blankOf, tagColor } = AVM;
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const clone = v => JSON.parse(JSON.stringify(v));
  const memo = { text: null, sel: null, folded: [], open: null }; // survives the host re-mounting the editor after a save
  let drag = null, pick = null; // one drag and one picker at a time, whichever editor they belong to
  function closePicker() { pick?.box.remove(); pick = null; }
  window.addEventListener('pointermove', e => drag?.ed.dragMove(e));
  window.addEventListener('pointerup', () => drag?.ed.dragEnd());
  document.addEventListener('pointerdown', e => { if (pick && !pick.box.contains(e.target) && !pick.el.contains(e.target)) closePicker(); }, true);

  function mount(el, api) {
    // api: { get() → text, set(text), signature() → { types, typeNames, featDefs, featsOf }, autoFill(), text: false to hide the text box }
    const st = { root: null, err: null };
    let sel = null, folded = new Set(), textOpen = false;
    const sig = () => { try { return api.signature() || {}; } catch { return {}; } };
    const load = () => {
      const t = api.get() || '';
      try { st.root = t.trim() ? parse(t) : null; st.err = null; } catch (e) { st.root = null; st.err = e.message; }
      if (memo.text === t.trim()) { sel = memo.sel; folded = new Set(memo.folded); }
    };

    /* ── the structure ── */
    function at(p) {
      const parts = p.split('.').slice(1);
      let parent = null, key = null, cur = st.root;
      for (const s of parts) {
        if (!cur) return null;
        parent = cur;
        if (s[0] === 'f') { key = ['feats', +s.slice(1)]; cur = cur.feats?.[+s.slice(1)]; }
        else if (s === 'v') { key = ['v']; cur = cur.v; }
        else { key = ['items', +s]; cur = cur.items?.[+s]; }
      }
      return {
        cur, parent, key,
        set(nv) { if (!parent) st.root = nv; else if (key[0] === 'v') parent.v = nv; else parent[key[0]][key[1]] = nv; },
        remove() { if (!parent) st.root = null; else if (key[0] !== 'v') parent[key[0]].splice(key[1], 1); },
      };
    }
    const value = p => at(p)?.cur;
    const parentOf = p => p.replace(/\.[^.]+$/, '');
    const rowOf = p => (/\.f\d+\.v$/.test(p) ? p.slice(0, -2) : null);
    function walk(v, p, fn) {
      if (!v) return;
      fn(v, p);
      if (v.k === 'avm') v.feats.forEach((r, k) => walk(r.v, `${p}.f${k}.v`, fn));
      if (v.k === 'list' || v.k === 'set') v.items.forEach((x, k) => walk(x, `${p}.${k}`, fn));
    }
    const tagsIn = () => { const out = new Map(); walk(st.root, 'r', (v, p) => { if (v.tag) { if (!out.has(v.tag)) out.set(v.tag, []); out.get(v.tag).push(p); } }); return out; };
    const nextTag = () => { const used = tagsIn(); let n = 1; while (used.has(String(n))) n++; return String(n); };
    const hasContent = v => v && !(v.k === 'none' && !v.def);
    const clean = v => {
      if (!v) return v;
      if (v.k === 'avm') return { ...v, feats: v.feats.filter(r => r.f).map(r => ({ ...r, v: clean(r.v) })) };
      if (v.k === 'list' || v.k === 'set') return { ...v, items: v.items.map(clean) };
      return v;
    };
    // theory files keep each structure on one line; the tree's own text box may wrap
    const oneLine = t => t.replace(/\n\s*/g, ', ').replace(/\[([^\s,[\]<>]+), /g, '[$1 ');
    function save() {
      const raw = st.root ? str(clean(st.root)) : '';
      const text = api.compact ? oneLine(raw) : raw;
      memo.text = text.trim(); memo.sel = sel; memo.folded = [...folded];
      api.set(text);
      paint();
    }

    /* ── the signature ── */
    function types() { const s = sig(); return s.types instanceof Map ? s.types : new Map(); }
    const supsOf = T => (T ? (T.sups || (T.sup ? [T.sup] : [])) : []);
    function subsMap() {
      const m = new Map();
      for (const [name, T] of types()) for (const s of supsOf(T)) { if (!m.has(s)) m.set(s, []); m.get(s).push(name); }
      return m;
    }
    const featDefs = t => { try { return t ? sig().featDefs?.(t) || [] : []; } catch { return []; } };
    // The type a slot expects, from the feature it fills.
    function slotType(p) {
      const row = rowOf(p);
      if (!row) {
        const list = parentOf(p);
        if (list !== p && /\.\d+$/.test(p)) { const lv = value(list); if (lv && (lv.k === 'list' || lv.k === 'set')) return null; }
        return null;
      }
      const m = value(parentOf(row)), r = value(row);
      return featDefs(m?.type).find(d => d.f === r?.f)?.t || null;
    }
    // Types to offer: the expected type and everything below it, else the whole hierarchy.
    function offer(base, q) {
      const subs = subsMap(), all = types(), out = [], seen = new Set();
      const visit = (t, d) => {
        if (seen.has(t) || out.length > 400) return; seen.add(t);
        if (t !== '*top*') out.push({ t, d });
        (subs.get(t) || []).forEach(c => visit(c, d + 1));
      };
      if (base && all.has(base)) visit(base, 0);
      else {
        const tops = [...all.keys()].filter(t => !supsOf(all.get(t)).some(s => all.has(s)));
        tops.forEach(t => visit(t, 0));
      }
      const ql = q.toLowerCase();
      let list = q ? out.filter(o => o.t.toLowerCase().includes(ql)) : out;
      if (q && base) list = list.concat([...all.keys()].filter(t => !seen.has(t) && t.toLowerCase().includes(ql)).map(t => ({ t, d: 0, other: true })));
      if (q) list.sort((a, b) => (b.t.toLowerCase() === ql) - (a.t.toLowerCase() === ql) || (b.t.toLowerCase().startsWith(ql)) - (a.t.toLowerCase().startsWith(ql)));
      return list.slice(0, 80);
    }
    const allFeatures = () => {
      const out = new Set();
      for (const t of types().keys()) featDefs(t).forEach(d => out.add(d.f));
      walk(st.root, 'r', v => (v.feats || []).forEach(r => out.add(r.f)));
      return [...out].filter(Boolean).sort();
    };

    /* ── drawing ── */
    const on = (p, k) => `data-ap="${p}" data-ak="${k}" data-drop="avm|${p}|${k}"`;
    function val(v, p) {
      if (!v) v = { k: 'none' };
      const tag = v.tag ? `<span class="ave-tag" ${on(p, 'tag')} style="--tc:${tagColor(v.tag)}" title="Shared value ${esc(v.tag)} — drag it onto another value to share it there too">${esc(v.tag)}${v.tagSub ? `<sub>${esc(v.tagSub)}</sub>` : ''}</span>` : '';
      let body;
      if (v.k === 'avm') body = matrix(v, p);
      else if ((v.k === 'list' || v.k === 'set') && !v.def) body = seq(v, p);
      else if (v.k === 'none') body = v.tag ? '' : `<span class="ave-v ave-none" ${on(p, 'val')} title="Unspecified — click to give it a value">·</span>`;
      else if (v.k === 'atom' && !v.avm) body = v.q ? `<span class="ave-v ave-atom ave-str" ${on(p, 'val')} title="A string">“${esc(v.v)}”</span>`
        : `<span class="ave-v ave-atom${/^[a-z](_?[\p{L}\p{N}]+)?'*$/u.test(v.v) ? ' var' : ''}" ${on(p, 'val')}>${esc(v.v)}</span>`;
      else body = `<span class="ave-v ave-text" ${on(p, 'val')} title="Click to change">${esc(str({ ...v, tag: undefined, tagSub: undefined, def: undefined }))}</span>`;
      const def = v.def ? `<span class="ave-def" title="Default">/ ${esc(str(v.def))}</span>` : '';
      return `<span class="ave-val" data-vp="${p}">${tag}${body}${def}</span>`;
    }
    function matrix(v, p) {
      const typeEl = `<span class="ave-type${v.type ? '' : ' empty'}" ${on(p, 'type')} title="Click to choose the type">${v.type ? esc(v.type) : 'type'}</span>`;
      if (folded.has(p)) return `<span class="ave-m folded"><span class="ave-brk" data-ap="${p}" data-ak="fold" title="Unfold">[</span>${typeEl}<button class="ave-more" data-ap="${p}" data-ak="fold">… ${v.feats.length}</button><span class="ave-brk r">]</span></span>`;
      const have = new Set(v.feats.map(r => r.f));
      const missing = featDefs(v.type).map(d => d.f).filter(f => !have.has(f));
      const rows = v.feats.map((r, k) => `<span class="ave-row" data-rp="${p}.f${k}"><span class="ave-f" ${on(`${p}.f${k}`, 'row')}>${esc(r.f)}</span><span class="ave-cell">${val(r.v, `${p}.f${k}.v`)}</span></span>`).join('');
      return `<span class="ave-m" data-mp="${p}"><span class="ave-brk" data-ap="${p}" data-ak="fold" title="Fold">[</span>
        <span class="ave-body">${typeEl}${rows}<span class="ave-foot">${missing.slice(0, 16).map(f => `<button data-ap="${p}" data-ak="addf" data-f="${esc(f)}" title="${esc(v.type)} allows ${esc(f)}">+${esc(f)}</button>`).join('')}${missing.length > 1 ? `<button class="ave-fill" data-ap="${p}" data-ak="fill" title="Add every feature the type allows, all the way down">fill all</button>` : ''}<button class="ave-plus" data-ap="${p}" data-ak="addrow" title="Add a feature">+ feature</button></span></span><span class="ave-brk r">]</span></span>`;
    }
    function seq(v, p) {
      const [o, c] = v.k === 'list' ? ['⟨', '⟩'] : ['{', '}'];
      const items = v.items.map((x, k) => `<span class="ave-item${x.opt ? ' opt' : ''}" data-ip="${p}.${k}">${x.opt ? '(' : ''}${val(x, `${p}.${k}`)}${x.opt ? ')' : ''}</span>`);
      return `<span class="ave-seq" data-sp="${p}"><span class="ave-ang" data-ap="${p}" data-ak="seq">${o}</span>${items.join('<span class="ave-comma">,</span>')}${v.open ? '<span class="ave-comma">, …</span>' : ''}<button class="ave-plus" data-ap="${p}" data-ak="additem" title="Add an item">+</button><span class="ave-ang" data-ap="${p}" data-ak="seq">${c}</span></span>`;
    }
    function paint() {
      el.classList.add('ave');
      el.tabIndex = 0;
      const text = api.text === false ? '' : `<div class="ave-tools"><button data-ak="text" aria-pressed="${textOpen}">Text</button></div>${textOpen ? `<textarea class="ave-src" spellcheck="false" rows="4">${esc(api.get() || '')}</textarea>` : ''}`;
      if (st.err) {
        el.innerHTML = `<div class="ave-err">This feature structure has a mistake: ${esc(st.err)}.</div><textarea class="ave-src" spellcheck="false" rows="4">${esc(api.get() || '')}</textarea><div class="ave-tools"><button data-ak="apply">Apply</button></div>`;
        return;
      }
      el.innerHTML = `<div class="ave-root">${st.root ? val(st.root, 'r') : `<span class="ave-v ave-none ave-start" ${on('r', 'val')}>· click to start</span>`}</div>${text}`;
      mark();
    }
    function mark() {
      el.querySelectorAll('.sel,.hot').forEach(x => x.classList.remove('sel', 'hot'));
      if (!sel) return;
      const node = el.querySelector(`[data-ap="${sel.p}"][data-ak="${sel.k}"]`) || (sel.k === 'val' ? el.querySelector(`[data-vp="${sel.p}"] > [data-ak]`) : null);
      node?.classList.add('sel');
      const v = value(sel.p);
      if (v?.tag) el.querySelectorAll('.ave-tag').forEach(t => { if (value(t.dataset.ap)?.tag === v.tag) t.classList.add('hot'); });
    }
    const elOf = s => s && (el.querySelector(`[data-ap="${s.p}"][data-ak="${s.k}"]`) || el.querySelector(`[data-vp="${s.p}"] [data-ak]`));

    /* ── edits ── */
    function setValue(p, nv) {
      const r = at(p); if (!r) return;
      const old = r.cur;
      if (old?.tag && !nv.tag) { nv.tag = old.tag; if (old.tagSub) nv.tagSub = old.tagSub; }
      if (old?.opt) nv.opt = true;
      r.set(nv);
    }
    function chooseType(p, k, t) {
      const auto = api.autoFill?.();
      if (k === 'type') {
        const m = value(p); m.type = t || null;
        if (t && auto) fullySpecify(m, sig());
      } else {
        const defs = featDefs(t);
        setValue(p, defs.length ? (auto ? fullySpecify({ k: 'avm', type: t, feats: [] }, sig()) : { k: 'avm', type: t, feats: [] }) : { k: 'atom', v: t });
      }
      sel = { p, k: k === 'type' ? 'type' : 'val' };
      save();
    }
    function shape(p, kind) {
      const empty = { avm: { k: 'avm', type: null, feats: [] }, list: { k: 'list', items: [] }, set: { k: 'set', items: [] }, none: { k: 'none' } }[kind];
      const old = value(p);
      if (kind === 'avm' && old?.k === 'atom' && !old.avm) empty.type = old.v;
      setValue(p, empty);
      sel = { p, k: kind === 'avm' ? 'type' : 'val' };
      save();
    }
    function share(from, to, copy) {
      if (from === to || to.startsWith(from + '.') || from.startsWith(to + '.')) return toast('A value cannot be shared with part of itself.');
      const a = value(from), b = value(to);
      if (!a || !b) return;
      if (copy) { const c = clone(a); delete c.tag; delete c.tagSub; setValue(to, c); if (b.tag) value(to).tag = b.tag; sel = { p: to, k: 'val' }; return save(); }
      const tag = a.tag || b.tag || nextTag();
      if (!hasContent(a) && hasContent(b)) { a.tag = tag; b.tag = tag; }
      else {
        if (hasContent(b) && JSON.stringify({ ...b, tag: 0 }) !== JSON.stringify({ ...a, tag: 0 })) toast(`Shared as ${tag}; the value that was there is replaced.`);
        a.tag = tag;
        const keep = b.opt;
        at(to).set({ k: 'none', tag });
        if (keep) value(to).opt = true;
      }
      sel = { p: to, k: 'tag' };
      save();
    }
    function unshare(p) {
      const v = value(p); if (!v?.tag) return;
      const holder = [...(tagsIn().get(v.tag) || [])].map(value).find(hasContent);
      const copy = holder && holder !== v ? clone({ ...holder }) : clone(v);
      delete copy.tag; delete copy.tagSub;
      at(p).set(copy.k ? copy : { k: 'none' });
      sel = { p, k: 'val' };
      save();
    }
    function addFeature(p, f, then = true) {
      const m = value(p); if (!m || m.k !== 'avm' || !f) return;
      if (m.feats.some(r => r.f === f)) return toast(`${f} is already here.`);
      const d = featDefs(m.type).find(x => x.f === f);
      m.feats.push({ f, v: d?.t && api.autoFill?.() ? blankOf(d.t, sig(), 0) : { k: 'none' } });
      const order = featDefs(m.type).map(x => x.f);
      if (order.includes(f)) m.feats.sort((a, b) => (order.indexOf(a.f) + 1 || 999) - (order.indexOf(b.f) + 1 || 999));
      const k = m.feats.findIndex(r => r.f === f);
      sel = { p: `${p}.f${k}.v`, k: 'val' };
      save();
      if (then && !hasContent(value(sel.p))) thenOpen(sel);
    }
    function moveRow(from, toMatrix, index) {
      const src = value(parentOf(from)), row = value(from), dst = value(toMatrix);
      if (!src || !row || !dst || dst.k !== 'avm') return;
      if (toMatrix === from || toMatrix.startsWith(from + '.')) return toast('A feature cannot move inside itself.');
      if (dst !== src && dst.feats.some(r => r.f === row.f)) return toast(`${row.f} is already there.`);
      const i = src.feats.indexOf(row);
      src.feats.splice(i, 1);
      if (dst === src && index > i) index--;
      dst.feats.splice(index, 0, row);
      sel = { p: `${toMatrix}.f${dst.feats.indexOf(row)}`, k: 'row' };
      save();
    }
    function moveItem(from, toSeq, index) {
      const src = value(parentOf(from)), item = value(from), dst = value(toSeq);
      if (!src || !item || !dst || !(dst.k === 'list' || dst.k === 'set')) return;
      if (toSeq === from || toSeq.startsWith(from + '.')) return toast('An item cannot move inside itself.');
      const i = src.items.indexOf(item);
      src.items.splice(i, 1);
      if (dst === src && index > i) index--;
      dst.items.splice(index, 0, item);
      sel = { p: `${toSeq}.${dst.items.indexOf(item)}`, k: 'val' };
      save();
    }
    function remove(s = sel) {
      if (!s) return;
      const r = at(s.p); if (!r) return;
      if (s.k === 'row') { const m = parentOf(s.p), k = +s.p.match(/f(\d+)$/)[1]; r.remove(); const n = value(m).feats.length; sel = n ? { p: `${m}.f${Math.min(k, n - 1)}`, k: 'row' } : { p: m, k: 'type' }; return save(); }
      if (s.k === 'tag') { delete r.cur.tag; delete r.cur.tagSub; sel = { p: s.p, k: 'val' }; return save(); }
      if (s.k === 'type') { r.cur.type = null; return save(); }
      const list = parentOf(s.p), lv = value(list);
      if (/\.\d+$/.test(s.p) && lv && (lv.k === 'list' || lv.k === 'set')) { r.remove(); sel = lv.items.length ? { p: `${list}.${Math.max(0, +s.p.split('.').pop() - 1)}`, k: 'val' } : { p: list, k: 'val' }; return save(); }
      if (!hasContent(r.cur) && !r.cur.tag && rowOf(s.p)) return remove({ p: rowOf(s.p), k: 'row' });
      r.set(r.cur.tag ? { k: 'none', tag: r.cur.tag, tagSub: r.cur.tagSub } : { k: 'none' });
      save();
    }
    function thenOpen(s) {
      memo.open = s;
      requestAnimationFrame(() => { if (el.isConnected && memo.open === s) { memo.open = null; openPicker(s); } });
    }
    function toast(m) {
      const t = document.createElement('div'); t.className = 'ave-toast'; t.textContent = m;
      el.append(t); setTimeout(() => t.remove(), 2600);
    }

    /* ── the picker ── */
    function openPicker(s, typed = '') {
      closePicker();
      const v = value(s.p);
      const anchor = elOf(s) || el;
      const k = s.k === 'tag' && v && !hasContent(v) ? 'val' : s.k;
      if (s.k === 'row') return openRow(s, anchor);
      // offer what the feature expects; for a matrix with no such slot, the family its type belongs to
      let base = slotType(s.p);
      if (!base && k === 'type' && v?.type && types().has(v.type)) {
        let t = v.type; const seen = new Set();
        for (;;) { const up = supsOf(types().get(t)).find(x => types().has(x) && x !== '*top*'); if (!up || seen.has(up)) break; seen.add(up); t = up; }
        base = t;
      }
      const tags = [...tagsIn().keys()].filter(t => t !== v?.tag);
      const box = document.createElement('div');
      box.className = 'ave-pick';
      const shared = v?.tag ? (tagsIn().get(v.tag) || []).length : 0;
      box.innerHTML = `${v?.tag ? `<div class="ave-pk-tag"><span class="ave-tag" style="--tc:${tagColor(v.tag)}">${esc(v.tag)}</span> shared in ${shared} ${shared === 1 ? 'place' : 'places'}
          <button data-pk="unshare">Unshare here</button><button data-pk="untag">Remove tag</button></div>` : ''}
        <input class="ave-q" placeholder="${k === 'type' ? 'type' : 'pick, or type a value'}" spellcheck="false" autocomplete="off" value="${esc(typed)}">
        <div class="ave-opts" role="listbox"></div>
        ${k !== 'type' ? `<div class="ave-shapes"><button data-pk="avm" title="A matrix of features">[ ]</button><button data-pk="list" title="A list">⟨ ⟩</button><button data-pk="set" title="A set">{ }</button><button data-pk="none" title="Unspecified">·</button>
          ${tags.length ? `<span class="ave-pk-l">share with</span>${tags.slice(0, 12).map(t => `<button class="ave-tag" data-pk="tag" data-t="${esc(t)}" style="--tc:${tagColor(t)}">${esc(t)}</button>`).join('')}` : ''}
          ${v?.tag ? '' : `<button data-pk="newtag" title="Give it a tag so you can share it">+ tag</button>`}</div>` : `<div class="ave-shapes"><button data-pk="notype">no type</button></div>`}
        <div class="ave-pk-err"></div>`;
      document.body.append(box);
      const r = anchor.getBoundingClientRect();
      const w = 260, left = Math.min(Math.max(8, r.left), innerWidth - w - 8);
      const below = r.bottom + 6, h = 320;
      box.style.cssText = `left:${left}px;top:${below + h > innerHeight ? Math.max(8, r.top - h - 6) : below}px;width:${w}px`;
      const q = box.querySelector('.ave-q'), opts = box.querySelector('.ave-opts'), err = box.querySelector('.ave-pk-err');
      let list = [], hi = 0;
      const fill = () => {
        list = offer(base, q.value.trim());
        hi = q.value.trim() ? 0 : -1;
        if (!q.value.trim() && k === 'val' && v?.k === 'atom') hi = list.findIndex(o => o.t === v.v);
        if (!q.value.trim() && k === 'type' && v?.type) hi = list.findIndex(o => o.t === v.type);
        opts.innerHTML = list.length ? list.map((o, i) => `<button role="option" data-i="${i}" class="${i === hi ? 'hi' : ''}${o.other ? ' other' : ''}" style="--d:${Math.min(o.d, 6)}">${esc(o.t)}${featDefs(o.t).length ? '<small>[ ]</small>' : ''}</button>`).join('')
          : `<p>${base ? `Nothing below ${esc(base)} matches.` : types().size ? 'No type matches.' : 'This theory has no type hierarchy.'} Press Enter to use what you typed.</p>`;
        opts.querySelector('.hi')?.scrollIntoView({ block: 'nearest' });
      };
      fill();
      pick = { box, s, el };
      q.focus(); q.setSelectionRange(q.value.length, q.value.length);
      const commitText = () => {
        const t = q.value.trim();
        if (!t) return closePicker();
        if (k === 'type') return (closePicker(), chooseType(s.p, 'type', t.replace(/^\[|\]$/g, '')));
        try {
          const nv = parse(t);
          closePicker();
          setValue(s.p, nv); sel = { p: s.p, k: 'val' }; save();
        } catch (e) { err.textContent = e.message; }
      };
      q.oninput = () => { err.textContent = ''; fill(); };
      q.onkeydown = e => {
        e.stopPropagation();
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault(); if (!list.length) return;
          hi = (hi + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
          opts.querySelectorAll('button').forEach((b, i) => b.classList.toggle('hi', i === hi));
          opts.querySelector('.hi')?.scrollIntoView({ block: 'nearest' });
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          const t = q.value.trim();
          const exact = list.find(o => o.t === t);
          if (hi >= 0 && list[hi] && (!t || list[hi].t.toLowerCase().includes(t.toLowerCase())) && !/[\s[<{#"⊕&/]/.test(t)) { const c = list[hi].t; closePicker(); return chooseType(s.p, k, c); }
          if (exact) { closePicker(); return chooseType(s.p, k, exact.t); }
          commitText();
        }
        if (e.key === 'Escape') { e.preventDefault(); closePicker(); el.focus(); }
        if (e.key === 'Tab') { e.preventDefault(); closePicker(); el.focus(); step(e.shiftKey ? -1 : 1); }
      };
      box.addEventListener('mousedown', e => { if (e.target !== q) e.preventDefault(); });
      box.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.i != null) { const c = list[+b.dataset.i].t; closePicker(); return chooseType(s.p, k, c); }
        const a = b.dataset.pk;
        closePicker();
        if (a === 'avm' || a === 'list' || a === 'set' || a === 'none') return shape(s.p, a);
        if (a === 'notype') return chooseType(s.p, 'type', '');
        if (a === 'tag') { const src = tagsIn().get(b.dataset.t).map(value).find(hasContent) ? tagsIn().get(b.dataset.t)[0] : tagsIn().get(b.dataset.t)[0]; return share(src, s.p, false); }
        if (a === 'newtag') { value(s.p).tag = nextTag(); sel = { p: s.p, k: 'tag' }; return save(); }
        if (a === 'unshare') return unshare(s.p);
        if (a === 'untag') return remove({ p: s.p, k: 'tag' });
      });
    }
    // A feature: rename it, move it, remove it.
    function openRow(s, anchor) {
      const row = value(s.p);
      const box = document.createElement('div');
      box.className = 'ave-pick ave-pick-row';
      const feats = allFeatures();
      box.innerHTML = `<input class="ave-q" value="${esc(row.f)}" list="ave-feats" spellcheck="false" autocomplete="off" aria-label="Feature name"><datalist id="ave-feats">${feats.map(f => `<option value="${esc(f)}">`).join('')}</datalist>
        <div class="ave-shapes"><button data-pk="up" title="Move up (Alt+↑)">↑</button><button data-pk="down" title="Move down (Alt+↓)">↓</button><button data-pk="del" class="ave-del">Remove ${esc(row.f)}</button></div>`;
      document.body.append(box);
      const r = anchor.getBoundingClientRect();
      box.style.cssText = `left:${Math.min(Math.max(8, r.left), innerWidth - 240)}px;top:${r.bottom + 6}px;width:230px`;
      pick = { box, s, el };
      const q = box.querySelector('input');
      q.focus(); q.select();
      const rename = () => { const f = q.value.trim().toUpperCase().replace(/\s+/g, '-'); closePicker(); if (f && f !== row.f) { row.f = f; save(); } else el.focus(); };
      q.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); rename(); } if (e.key === 'Escape') { e.preventDefault(); closePicker(); el.focus(); } };
      box.addEventListener('mousedown', e => { if (e.target !== q) e.preventDefault(); });
      box.addEventListener('click', e => {
        const a = e.target.closest('button')?.dataset.pk; if (!a) return;
        closePicker();
        if (a === 'del') return remove(s);
        moveRowBy(s, a === 'up' ? -1 : 1);
      });
    }
    function moveRowBy(s, d) {
      const m = parentOf(s.p), k = +s.p.match(/f(\d+)$/)[1], fs = value(m).feats, j = k + d;
      if (j < 0 || j >= fs.length) return;
      [fs[k], fs[j]] = [fs[j], fs[k]];
      sel = { p: `${m}.f${j}`, k: 'row' };
      save();
    }
    function addRowAsk(p, anchor) {
      closePicker();
      const box = document.createElement('div');
      box.className = 'ave-pick ave-pick-row';
      const m = value(p), have = new Set(m.feats.map(r => r.f));
      const feats = allFeatures().filter(f => !have.has(f));
      box.innerHTML = `<input class="ave-q" placeholder="FEATURE" list="ave-feats2" spellcheck="false" autocomplete="off" aria-label="New feature"><datalist id="ave-feats2">${feats.map(f => `<option value="${esc(f)}">`).join('')}</datalist><p class="ave-pk-hint">A path such as <code>HEAD|CASE</code> works too.</p>`;
      document.body.append(box);
      const r = anchor.getBoundingClientRect();
      box.style.cssText = `left:${Math.min(Math.max(8, r.left), innerWidth - 240)}px;top:${r.bottom + 6}px;width:230px`;
      pick = { box, s: { p, k: 'type' }, el };
      const q = box.querySelector('input'); q.focus();
      q.onkeydown = e => {
        e.stopPropagation();
        if (e.key === 'Enter') { e.preventDefault(); const f = q.value.trim().toUpperCase().replace(/\s+/g, '-'); closePicker(); if (f) addFeature(p, f); }
        if (e.key === 'Escape') { e.preventDefault(); closePicker(); el.focus(); }
      };
    }

    /* ── pointer: click to open, drag to share or move ── */
    let skip = false;
    el.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('textarea,input,.ave-tools')) return;
      const h = e.target.closest('[data-ak]');
      if (!h || !['val', 'tag', 'row', 'type'].includes(h.dataset.ak)) return;
      e.stopPropagation(); // the theory editor around it must not start a drag of its own
      drag = { ed: inst, p: h.dataset.ap, k: h.dataset.ak, x: e.clientX, y: e.clientY, on: false };
    });
    function dragMove(e) {
      if (!drag.on) {
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
        drag.on = true; closePicker();
        drag.ghost = document.createElement('div'); drag.ghost.className = 'te-ghost ave-ghost';
        const v = value(drag.p);
        drag.ghost.textContent = drag.k === 'row' ? v.f : v?.tag ? '#' + v.tag + (hasContent(v) ? ' ' + str({ ...v, tag: undefined }).slice(0, 24) : '') : str(v || { k: 'none' }).slice(0, 30) || '·';
        document.body.append(drag.ghost); document.body.classList.add('te-dragging');
        el.classList.add('dragging', drag.k === 'row' ? 'drag-row' : 'drag-val');
      }
      drag.ghost.style.left = e.clientX + 'px'; drag.ghost.style.top = e.clientY + 'px';
      drag.alt = e.altKey;
      el.querySelectorAll('.over,.gap-before,.gap-after').forEach(x => x.classList.remove('over', 'gap-before', 'gap-after'));
      drag.to = target(e.clientX, e.clientY);
      if (drag.to?.el) drag.to.el.classList.add(drag.to.gap ? 'gap-' + drag.to.gap : 'over');
      drag.ghost.dataset.op = drag.to ? drag.to.op === 'share' ? (drag.alt ? 'copy' : 'share') : 'move' : '';
    }
    function dragEnd() {
      const d = drag; drag = null;
      if (!d.on) return;
      d.ghost.remove(); document.body.classList.remove('te-dragging');
      el.classList.remove('dragging', 'drag-row', 'drag-val');
      el.querySelectorAll('.over,.gap-before,.gap-after').forEach(x => x.classList.remove('over', 'gap-before', 'gap-after'));
      skip = true; setTimeout(() => { skip = false; });
      const t = d.to; if (!t) return;
      if (t.op === 'share') share(d.k === 'type' ? d.p : d.p, t.p, d.alt);
      if (t.op === 'row') moveRow(d.p, t.m, t.index);
      if (t.op === 'item') moveItem(d.p, t.s, t.index);
    }
    const inst = { dragMove, dragEnd };
    // What is under the pointer for the thing being dragged.
    function target(x, y) {
      const under = document.elementFromPoint(x, y);
      if (!under || !el.contains(under)) return null;
      if (drag.k === 'row') {
        const row = under.closest('.ave-row');
        if (row && !row.dataset.rp.startsWith(drag.p + '.') && row.dataset.rp !== drag.p) {
          const r = row.getBoundingClientRect(), after = y > r.top + r.height / 2;
          const k = +row.dataset.rp.match(/f(\d+)$/)[1];
          return { op: 'row', m: parentOf(row.dataset.rp), index: k + (after ? 1 : 0), el: row, gap: after ? 'after' : 'before' };
        }
        const m = under.closest('.ave-m');
        if (m?.dataset.mp && !m.dataset.mp.startsWith(drag.p + '.')) return { op: 'row', m: m.dataset.mp, index: value(m.dataset.mp).feats.length, el: m };
        return null;
      }
      // a list item dropped between items moves; dropped on a value it shares
      const item = under.closest('.ave-item'), isItem = /\.\d+$/.test(drag.p) && ['list', 'set'].includes(value(parentOf(drag.p))?.k);
      const h = under.closest('[data-ak]');
      if (isItem && item && (!h || h.dataset.ak === 'seq' || under === item)) {
        const r = item.getBoundingClientRect(), after = x > r.left + r.width / 2;
        return { op: 'item', s: parentOf(item.dataset.ip), index: +item.dataset.ip.split('.').pop() + (after ? 1 : 0), el: item, gap: after ? 'after' : 'before' };
      }
      if (isItem && under.closest('.ave-seq') && h?.dataset.ak === 'seq') { const sp = under.closest('.ave-seq').dataset.sp; return { op: 'item', s: sp, index: value(sp).items.length, el: under.closest('.ave-seq') }; }
      if (h && ['val', 'tag', 'type'].includes(h.dataset.ak)) {
        const p = h.dataset.ap;
        if (p === drag.p || p.startsWith(drag.p + '.') || drag.p.startsWith(p + '.')) return null;
        return { op: 'share', p, el: h };
      }
      return null;
    }
    el.addEventListener('click', e => {
      if (skip) return;
      const h = e.target.closest('[data-ak]');
      if (!h) { if (e.target === el || e.target.closest('.ave-root')) { sel = null; mark(); closePicker(); } return; }
      const { ap: p, ak: k } = h.dataset;
      if (k === 'text') { textOpen = !textOpen; return paint(); }
      if (k === 'apply') { const t = el.querySelector('.ave-src').value; try { parse(t); api.set(t); load(); paint(); } catch (er) { el.querySelector('.ave-err').textContent = er.message; } return; }
      if (k === 'fold') { if (folded.has(p)) folded.delete(p); else folded.add(p); memo.folded = [...folded]; return paint(); }
      if (k === 'addf') return addFeature(p, h.dataset.f);
      if (k === 'fill') { fullySpecify(value(p), sig()); sel = { p, k: 'type' }; return save(); }
      if (k === 'addrow') return addRowAsk(p, h);
      if (k === 'additem') { const l = value(p); l.items.push({ k: 'none' }); sel = { p: `${p}.${l.items.length - 1}`, k: 'val' }; save(); return thenOpen(sel); }
      if (k === 'seq') { sel = { p, k: 'val' }; mark(); return; }
      sel = { p, k }; mark();
      el.focus({ preventScroll: true });
      openPicker(sel);
    });
    el.addEventListener('change', e => {
      if (!e.target.matches('.ave-src') || st.err) return;
      try { parse(e.target.value); api.set(e.target.value); load(); paint(); } catch (er) { e.target.setCustomValidity(er.message); e.target.reportValidity(); }
    });
    el.addEventListener('mouseover', e => {
      const t = e.target.closest('.ave-tag'); if (!t) return;
      const tag = value(t.dataset.ap)?.tag;
      el.querySelectorAll('.ave-tag').forEach(x => x.classList.toggle('hot', tag && value(x.dataset.ap)?.tag === tag));
    });
    el.addEventListener('mouseout', e => { if (e.target.closest('.ave-tag')) mark(); });

    /* ── keyboard ── */
    // every selectable thing in reading order, for Tab and the arrows
    const stops = () => [...el.querySelectorAll('[data-ak="type"],[data-ak="row"],[data-ak="val"],[data-ak="tag"]')].map(x => ({ p: x.dataset.ap, k: x.dataset.ak, x }));
    function step(d) {
      const list = stops(); if (!list.length) return;
      const i = sel ? list.findIndex(s => s.p === sel.p && s.k === sel.k) : -1;
      const n = list[(i + d + list.length) % list.length];
      sel = { p: n.p, k: n.k }; mark();
      n.x.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    el.addEventListener('keydown', e => {
      if (e.target.closest('textarea,input')) return;
      const mod = e.metaKey || e.ctrlKey;
      const stop = () => { e.preventDefault(); e.stopPropagation(); };
      if (!sel) {
        if (e.key === 'Tab' || e.key.startsWith('Arrow')) { stop(); step(1); }
        else if (e.key.length === 1 && !mod) { stop(); step(1); if (sel) openPicker(sel, e.key); }
        return;
      }
      if (e.key === 'Tab' || e.key === 'ArrowDown' || e.key === 'ArrowRight') { if (e.altKey && sel.k === 'row') { stop(); return moveRowBy(sel, 1); } if (e.key !== 'Tab' && e.altKey) return; stop(); return step(e.shiftKey && e.key === 'Tab' ? -1 : 1); }
      if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { if (e.altKey && sel.k === 'row') { stop(); return moveRowBy(sel, -1); } if (e.altKey) return; stop(); return step(-1); }
      if (e.key === 'Enter' || e.key === ' ') { stop(); return openPicker(sel); }
      if (e.key === 'Delete' || e.key === 'Backspace') { stop(); return remove(); }
      if (e.key === 'Escape') { stop(); sel = null; return mark(); }
      if (mod) return;
      if (sel.k === 'val' || sel.k === 'tag') {
        if (e.key === '[') { stop(); return shape(sel.p, 'avm'); }
        if (e.key === '<') { stop(); return shape(sel.p, 'list'); }
        if (e.key === '{') { stop(); return shape(sel.p, 'set'); }
        if (e.key === '#') { stop(); const v = value(sel.p); if (!v.tag) { v.tag = nextTag(); sel = { p: sel.p, k: 'tag' }; return save(); } return openPicker(sel); }
      }
      if (e.key.length === 1 && /[\p{L}\p{N}"*]/u.test(e.key)) { stop(); return openPicker(sel, e.key); }
    });

    load(); paint();
    if (memo.open && memo.text === (api.get() || '').trim()) { const s = memo.open; requestAnimationFrame(() => { if (memo.open === s && el.isConnected) { memo.open = null; openPicker(s); } }); }
    const editor = {
      refresh() { load(); paint(); },
      // a type dragged in from elsewhere (the theory's type hierarchy)
      dropType(p, k, t) { if (k === 'row') return; chooseType(p, k === 'type' ? 'type' : 'val', t); },
    };
    el.__ave = editor;
    return editor;
  }
  return { mount };
})();
AVM.mountEditor = AvmEditor.mount;
