'use strict';
// The notebook is a projection of the source. Each edit replaces one source range.
// Untouched declarations (including whitespace and comments) never get reserialized.
const GrammarBook = (() => {
  const { esc, icon, tool, sheet, field, area } = EditorUI;
  const sections = [
    ['labels','Labels','categories','label'],
    ['templates','Templates','templates','template'],
    ['lexicon','Lexicon','lexicon','entry'],
    ['grammar','Phrase structure','grammar','rule','gram'],
    ['composition','Composition','composition','rule','sem'],
    ['vartypes','Variable types','varTypes','convention','sem'],
    ['rewrite','Transformations','rewrite','transformation','tx'],
    ['types','Type hierarchy','signature','type','avm'],
    ['aliases','Shorthands','signature','shorthand','avm'],
    ['labelavms','Default feature structures','labelAvms','default','hpsg'],
    ['hlex','HPSG lexicon','hpsgLex','entry','hpsg'],
    ['irregular','Irregular forms','hpsgLex','form','hpsg'],
    ['lrules','Lexical rules','hpsgRules','rule','hpsg']
  ].map(([id, title, key, noun, feature]) => ({ id, title, key, noun, feature }));

  function entries(section, src) {
    const { id, key } = section;
    const result = [];
    function push(start, end, line) {
      const text = src.slice(start, end);
      result.push({ start, end, line, text, data: decode(id, text) });
    }
    if (key === 'signature' || key === 'hpsgLex') {
      for (const st of TFS.splitStatements(src)) {
        if (st.s.startsWith('@') !== ['aliases','irregular'].includes(id)) continue;
        push(st.start, st.end, st.line);
      }
    } else {
      let offset = 0;
      src.split('\n').forEach((line, i) => {
        const text = line.replace(/\s+\/\/.*$/, '').trim();
        if (text && !/^(#|;|\/\/)/.test(text)) {
          const start = offset + line.indexOf(text);
          push(start, start + text.length, i + 1);
        }
        offset += line.length + 1;
      });
    }
    return result;
  }
  function decode(id, text) {
    const patterns = {
      labels: /^(.+?)(?:\s+(#[a-f\d]{3,8}))?$/i,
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
      const raw = text.replace(/\s;[^\n]*/g, '').replace(/\.$/,'').trim();
      const [name, rhs = ''] = raw.split(/\s*:=\s*/);
      const at = rhs.search(/[\[<{"]/);
      return [name, at < 0 ? rhs : rhs.slice(0,at).replace(/\s*&\s*$/,''), at < 0 ? '' : rhs.slice(at)];
    }
    return text.match(patterns[id])?.slice(1).map(s => s?.trim() || '') || [text];
  }
  function encode(id, [a,b,c,d,e]) {
    switch (id) {
      case 'labels': return a + (b ? ' ' + b : '');
      case 'templates': return `${a}: ${b || '*'} => ${c}`;
      case 'lexicon': return `${a} : ${b}` + (c || d ? ' : ' + c : '') + (d ? ' : ' + d : '');
      case 'grammar': return a + ' -> ' + b;
      case 'vartypes': case 'labelavms': return a + ' : ' + b;
      case 'composition': return `${a}${b ? ' {' + b + '}' : ''}: ${c} => ${d}`;
      case 'rewrite': return `${a}${b ? ' {manual}' : ''}: ${c} => ${d}`;
      case 'lrules': return `${a} (${b}${c ? ', ' + c : ''}): ${d} => ${e}`;
      case 'aliases': return '@' + a.replace(/^@/,'') + ' ' + b;
      case 'irregular': return `@irreg ${a} ${b} ${c}`;
      case 'types': case 'hlex': return a + (b || c ? ' := ' + [b,c].filter(Boolean).join(' & ') : '') + '.';
    }
  }
  const controls = {
    labels: [['Label','NP'],['Custom colour','#983c28']],
    templates: [['Name','Noun phrase'],['Trigger','$XP'],['Structure','[$XP [$X _] _]','long']],
    lexicon: [['Words','cat, dog'],['Category','N','twCats'],['Semantic type','<e,t>','twTypes'],['Meaning','λx.cat(x)','long']],
    grammar: [['Category','VP','twCats'],['Expansions','V | V DP | V DP PP','long']],
    composition: [['Name','FA'],['Options','fixed'],['Daughter types','<a,b>, a'],['Result','#0(#1)','long']],
    vartypes: [['Variables','x, y, z'],['Type','e','twTypes']],
    rewrite: [['Name','Topicalize'],['Apply manually','','manual'],['Pattern','[S ?a ?b]','long'],['Replacement','[S ?b ?a]','long']],
    labelavms: [['Label','NP','twCats'],['Feature structure','[phrase HEAD noun]','avm']],
    types: [['Type','noun'],['Inherits from','pos & agr-cat','book-types'],['Constraint','[CASE case]','avm']],
    aliases: [['Directive','alias'],['Definition','HEAD SYN|HEAD']],
    hlex: [['Entry name','kim'],['Lexical type','pn-lxm','book-types'],['Feature structure','[PHON <"Kim">]','avm']],
    irregular: [['Stem','give'],['Form','past'],['Spelling','gave']],
    lrules: [['Name','Plural noun'],['Kind','','kind'],['Morphology','pl'],['Input','[cn-lxm]','avm'],['Output','[word AGR|NUM pl]','avm']]
  };

  function mount(root, api) {
    let chapters = [], query = '', current, top = 0;
    const folded = new Set();
    const book = () => root.querySelector('.book-scroll');
    const ids = () => sections.filter(s => !s.feature || (s.feature === 'hpsg' ? api.isHpsg() : api.features()[s.feature]));
    const section = id => chapters.find(s => s.id === id);
    const issues = () => api.errors().filter(e => e.section !== 'Model');
    const issueSection = e => ({ 'Grammar':'grammar','Lexicon':api.isHpsg() ? 'hlex' : 'lexicon','Templates':'templates',
      'Variable types':'vartypes','Composition':'composition','Transformations':'rewrite','Types':'types','Lexical rules':'lrules' })[e.section];

    function refresh() {
      if (!root.querySelector('.book-status')) return;
      if (ids().map(s => s.id).join() !== chapters.map(s => s.id).join()) return paint();
      const errors = issues();
      const status = root.querySelector('.book-status');
      status.hidden = !errors.length;
      status.textContent = errors.length + (errors.length === 1 ? ' issue' : ' issues');
      root.querySelectorAll('[data-entry].invalid').forEach(b => b.classList.remove('invalid'));
      for (const e of errors) {
        const sec = section(issueSection(e));
        const i = sec?.items.findIndex(o => o.line === e.line);
        if (i >= 0) root.querySelector(`[data-entry="${sec.id}:${i}"]`)?.classList.add('invalid');
      }
    }

    function entryHTML(sec, item, i) {
      const [a,b,c,d] = item.data;
      const attr = `data-entry="${sec.id}:${i}" draggable="true"`;
      const label = `<strong>${esc(a)}</strong>`;
      const tail = s => s ? `<span class="book-tail">${esc(s)}</span>` : '';
      let display;
      switch (sec.id) {
        case 'labels': {
          const n = api.labelCount(a);
          const colour = api.categoryColour(a);
          return `<button ${attr} class="book-label" title="${esc(a)} · ${n} in tree"><span style="color:${esc(colour || 'inherit')}">${esc(a)}</span></button>`;
        }
        case 'templates':
          return `<button ${attr} class="book-template"><span>${api.templateMini(c || '',b) || '—'}</span>${esc(a)}</button>`;
        case 'lexicon': display = `<em>${esc(a)}</em>${tail(b)}${tail(c)}${tail(d)}`; break;
        case 'grammar': display = label + ' → ' + esc(b); break;
        case 'composition': case 'rewrite': display = label + tail(b) + `<span>${esc(c)} <i>⇒</i> ${esc(d)}</span>`; break;
        case 'types': case 'hlex': display = label + (b ? `<span><i>⊑</i> ${esc(b)}</span>` : '') + tail(c); break;
        case 'irregular': display = label + tail(b) + ' → ' + esc(c); break;
        case 'lrules': display = label + tail(c || b) + `<span>${esc(d)} <i>⇒</i> ${esc(item.data[4])}</span>`; break;
        default: display = label + tail(b);
      }
      return `<button ${attr} class="book-line">${display}</button>`;
    }

    function renderChapters() {
      let hits = 0;
      book().querySelector('article').innerHTML = chapters.map(sec => {
        const rows = sec.items.map((o,i) => (!query || o.text.toLowerCase().includes(query.toLowerCase())) ? entryHTML(sec,o,i) : '').join('');
        if (query && !rows) return '';
        hits++;
        const open = query || !folded.has(sec.id);
        return `<section class="book-section" id="book-${sec.id}">
          <header><h2><button data-fold-book="${sec.id}" aria-expanded="${!!open}">${icon('down')}${sec.title}</button></h2>
          <small>${sec.items.length}</small><span class="spacer"></span>
          ${tool('source-'+sec.id,'code','Edit '+sec.title+' as text')}
          ${tool('add-'+sec.id,'add','Add '+sec.noun,'Add '+sec.noun)}</header>
          <div class="book-items book-${sec.id}" ${open ? '' : 'hidden'}>${rows || `<button class="book-empty" data-do="add-${sec.id}">Add the first ${sec.noun}</button>`}</div></section>`;
      }).join('') || `<p class="book-empty">No matches for “${esc(query)}”.</p>`;
      root.querySelector('.book-jump').hidden = !hits;
      refresh();
    }
    function paint() {
      chapters = ids().map(sec => ({ ...sec, items: entries(sec, api.get(sec.key)) }));
      root.innerHTML = `<div class="book-scroll"><div class="book-page">
        <header class="book-title"><h1>${esc(api.get('name') || 'Untitled theory')}</h1>
          <button class="book-status" data-do="issues" hidden></button>
          <label class="book-search">${icon('search')}<input type="search" aria-label="Search theory" placeholder="Search theory" value="${esc(query)}"></label>
          ${tool('settings','settings','Theory settings','Settings')}</header>
        <div class="book-layout"><nav aria-label="Contents" class="book-jump">
          ${chapters.map(s => `<button data-jump="${s.id}">${s.title}</button>`).join('')}
        </nav><article></article></div>
      </div></div>`;
      renderChapters();
      book().scrollTop = top;
      const track = () => {
        top = book().scrollTop;
        const sections = [...root.querySelectorAll('.book-section')];
        const active = sections.filter(s => s.getBoundingClientRect().top <= book().getBoundingClientRect().top + 72).pop() || sections[0];
        current = active?.id.slice(5);
        root.querySelectorAll('[data-jump]').forEach(b => b.setAttribute('aria-current', b.dataset.jump === current));
      };
      book().onscroll = track;
      track();
    }
    function jump(id) {
      if (id === 'settings') return settings();
      if (!section(id)) return;
      query = ''; folded.delete(id);
      root.querySelector('input[type=search]').value = '';
      renderChapters();
      root.querySelector('#book-'+id).scrollIntoView({block:'start'});
    }
    function write(sec, text, index) {
      api.set(sec.key,text);
      query = ''; folded.delete(sec.id);
      paint();
      root.querySelector(`[data-entry="${sec.id}:${index}"]`)?.focus();
    }
    function source(sec, line) {
      const fullName = sec.key === 'signature' ? 'Type signature' : sec.key === 'hpsgLex' ? 'HPSG lexicon' : sec.title;
      const src = api.get(sec.key);
      const d = sheet(fullName, area('Source','source',src,'',18), {
        wide:true, apply: values => write(sec, values.source)
      });
      if (line) {
        const t = d.querySelector('textarea');
        const start = src.split('\n').slice(0,line-1).reduce((n,s) => n+s.length+1,0);
        t.setSelectionRange(start,src.indexOf('\n',start) < 0 ? src.length : src.indexOf('\n',start));
        t.scrollTop = Math.max(0, (line-4)*parseFloat(getComputedStyle(t).lineHeight));
      }
    }
    function settings() {
      sheet('Theory settings','', {
        setup: d => d.querySelector('.eu-body').append(api.settings),
        cleanup: () => { api.stash.append(api.settings); paint(); }
      });
    }

    function move(sec, i, j) {
      if (i === j || !sec.items[j]) return;
      const order = sec.items.map(o => o.text);
      order.splice(j, 0, order.splice(i,1)[0]);
      // Keep the original separators, comments and line breaks between definitions.
      let text = api.get(sec.key);
      for (let k = order.length-1; k >= 0; --k) {
        const o = sec.items[k];
        text = text.slice(0,o.start) + order[k] + text.slice(o.end);
      }
      write(sec,text,j);
    }
    function edit(sec, i, initial) {
      const {id,key,noun} = sec;
      const item = sec.items[i], values = initial || item?.data || [];
      const src = api.get(key);
      const inputs = controls[id].map(([title,hint,kind], n) => {
        const name = 'v'+n, value = values[n] || '';
        if (kind === 'manual') return `<label class="eu-check"><input name="${name}" type="checkbox" ${value ? 'checked' : ''}>${title}</label>`;
        if (kind === 'kind') return `<label class="eu-field">Kind<select name="${name}">${['Inflectional','Derivational','Post-inflectional'].map(s => `<option value="${s[0].toLowerCase()}" ${s[0].toLowerCase() === value ? 'selected' : ''}>${s}</option>`).join('')}</select></label>`;
        if (kind === 'avm') return `<div class="book-avm">${area(title,name,value,hint,3)}<div class="avm-ed"></div></div>`;
        if (kind === 'long') return area(title,name,value,hint,2);
        return field(title,name,value,hint,(kind ? `list="${kind}" ` : '') + (!n ? 'required' : ''));
      }).join('');
      let related = '';
      if (id === 'labels') {
        const count = api.labelCount(values[0]);
        related = `<div class="book-colours">${['','#9d3d27','#966817','#2b7050','#315b93','#854c96','#555555'].map(c =>
          `<button data-colour="${c}" style="--swatch:${c || 'transparent'}" title="${c || 'Automatic'}" aria-label="${c || 'Automatic'}"></button>`).join('')}</div>
          <label class="eu-check"><input type="checkbox" name="colours" ${api.coloursOn() ? 'checked' : ''}>Show category colours on the tree</label>
          ${item && count ? `<button data-do="locate">Select ${count} matching node${count === 1 ? '' : 's'}</button>` : ''}`;
      }
      if (id === 'templates') {
        const pick = api.treePattern();
        related = `<div class="pattern-tools">
          <button data-do="start-pattern">Start with two slots</button>
          ${pick ? '<button data-do="from-tree">Use current tree</button>' : ''}
        </div><div class="pattern-view"></div>
        <p>Select a label or an empty slot to edit it. Use $X for the head and * to match any label.</p>`;
      }
      if (id === 'lexicon') related = '<p>Separate words with commas. An empty meaning uses the word itself as a constant.</p>';
      if (id === 'grammar') related = '<p>Separate alternatives with | and put optional categories in parentheses.</p>';
      if (id === 'composition') related = '<p>Use #0 and #1 for daughters and $i for the index. Rules apply in document order.</p>';
      if (id === 'rewrite') related = '<p>Use ?x to capture a subtree and ?x* for a sequence of sisters.</p>';
      if (item && id === 'types') {
        const subs = sec.items.filter(o => o.data[1].split(/\s*&\s*/).includes(values[0]));
        related = `<h3>Inherited constraints</h3><div class="avm-svg-wrap">${api.expandedSvg(values[0])}</div>
          <h3>Subtypes</h3>${subs.map(o => `<button data-sub="${sec.items.indexOf(o)}">${esc(o.data[0])}</button>`).join(' ')}
          <button data-do="subtype">+ Add subtype</button>`;
      }
      if (item && id === 'lrules') {
        const res = api.ruleApplies(values[0]);
        related = `<p>${esc(res.err || 'Applies to ' + (res.list.join(', ') || 'no entries yet'))}</p>`;
      }
      if (item && id === 'hlex') related = `<p>${esc(api.words().filter(w => w.entry === values[0]).map(w => w.form).join(' · '))}</p>`;
      const use = ['labels','templates','lexicon'].includes(id);
      const errors = item ? issues().filter(e => issueSection(e) === id && e.line === item.line) : [];
      const body = inputs + related + (use ? `<label class="eu-check"><input name="insert" type="checkbox">Insert in tree after saving</label>
        <select class="pick-word" aria-label="Word to insert" hidden></select>` : '') +
        errors.map(e => `<p class="err">${esc(e.msg)}</p>`).join('') + api.datalists() +
        `<datalist id="book-types">${api.typeNames().map(t => `<option value="${esc(t)}">`).join('')}</datalist>`;
      const extra = item ? `<button class="eu-remove" data-do="delete">Delete</button>${tool('copy','copy','Duplicate')}
        ${i ? tool('up','up','Move earlier') : ''}${i < sec.items.length-1 ? tool('down','down','Move later') : ''}` : '';
      const read = (d,n) => d.querySelector('[name=v'+n+']');
      sheet((item ? 'Edit ' : 'Add ') + noun,body,{
        wide: id === 'templates' || !!controls[id].find(f => f[2] === 'avm'), extra, action: item ? 'Save' : 'Add '+noun,
        setup(d,close) {
          const update = () => {
            if (id === 'lexicon') {
              const pick = d.querySelector('.pick-word'), old = pick.value;
              const words = read(d,0).value.split(',').map(w => w.trim()).filter(Boolean);
              pick.innerHTML = words.map(w => `<option>${esc(w)}</option>`).join('');
              if (words.includes(old)) pick.value = old;
              pick.hidden = words.length < 2 || !d.querySelector('[name=insert]').checked;
            }
          };
          if (id === 'templates') patternEditor(d,read(d,1),read(d,2),api.treePattern());
          update(); d.addEventListener('input',update);
          d.querySelectorAll('.book-avm').forEach(box => {
            const t = box.querySelector('textarea');
            const mount = () => {
              const host = document.createElement('div'); host.className = 'avm-ed';
              box.querySelector('.avm-ed').replaceWith(host);
              api.mountAvm(host,{get:()=>t.value,set:v=>{ t.value = v; }});
            };
            t.onchange = mount; mount();
          });
          d.addEventListener('click',e => {
            const b = e.target.closest('button'); if (!b) return;
            const op = b.dataset.do;
            if (b.hasAttribute('data-colour')) {
              read(d,1).value = b.dataset.colour;
              if (b.dataset.colour) d.querySelector('[name=colours]').checked = true;
            }
            if (op === 'locate') { close(); api.locate(values[0]); }
            if (op === 'delete') { close(); write(sec,src.slice(0,item.start)+src.slice(item.end),Math.max(0,i-1)); }
            if (op === 'copy') { close(); edit(sec,undefined,values); }
            if (op === 'up' || op === 'down') { close(); move(sec,i,i+(op === 'up' ? -1 : 1)); }
            if (op === 'subtype') { close(); edit(sec,undefined,['',values[0]]); }
            if (b.hasAttribute('data-sub')) { close(); edit(sec,+b.dataset.sub); }
          });
        },
        apply(v,d) {
          const vals = controls[id].map(([, , kind],n) => {
            const value = v['v'+n];
            if (typeof value !== 'string') return value;
            return kind === 'avm' && ['types','hlex'].includes(id) ? value.trim() : value.trim().replace(/\s*\n\s*/g,' ');
          });
          const [a,b,c] = vals;
          if (!a || /^[#;]/.test(a)) return 'Enter a name for the definition.';
          if (id === 'labels' && b && !/^#(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(b)) return 'Use a hex colour such as #983c28.';
          const text = encode(id, vals);
          if (id === 'templates') {
            const p = Tree.parseTemplates(text);
            if (!p.list.length) return p.errors[0]?.msg || 'Enter a complete tree.';
          }
          if (id === 'grammar' && !b) return 'Enter at least one expansion.';
          if (id === 'hlex' && !b && !c) return 'Enter a lexical type or feature structure.';
          if (id === 'labels') api.setColours(v.colours);
          const unchanged = item && vals.every((v,n) => (v || '') === (values[n] || '') || (id === 'rewrite' && n === 1 && !!v === !!values[n]));
          const after = unchanged ? src : item ? src.slice(0,item.start)+text+src.slice(item.end) : src + (src && !src.endsWith('\n') ? '\n' : '') + text;
          const index = item ? i : sec.items.length;
          if (id === 'types' && item && a !== values[0]) {
            if (sec.items.some(o => o.data[0] === a)) return 'This type already exists.';
            if (/\s/.test(a)) return 'A type name cannot contain spaces.';
            const from = values[0];
            const rename = s => s.replace(/"[^"]*"|;[^\n]*|[\p{L}\p{N}_+*-]+/gu, t => t === from ? a : t);
            api.renameType(rename(after),rename(api.get('hpsgLex')),rename(api.get('hpsgRules')));
            paint();
          } else write(sec,after,index);
          if (v.insert) {
            const word = d.querySelector('.pick-word')?.value || a;
            api.useRow(key, {label:a, words:word, cat:b}, entries(sec,after)[index].line-1);
          }
        }
      });
    }

    function problems() {
      const list = issues();
      sheet('Theory issues',list.map((e,i) => `<button class="book-error" data-problem="${i}">${esc(e.section)} ${e.line || ''} · ${esc(e.msg)}</button>`).join(''),{
        setup(d,close) {
          d.querySelectorAll('[data-problem]').forEach(b => b.onclick = () => {
            close();
            const e = list[b.dataset.problem], sec = section(issueSection(e));
            if (sec) source(sec,e.line); else settings();
          });
        }
      });
    }
    function focusSearch() { const t = root.querySelector('input[type=search]'); t.focus(); t.select(); }
    root.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const {jump:target, entry, foldBook, do:op} = b.dataset;
      if (target) return jump(target);
      if (entry) { const [id,index] = entry.split(':'); return edit(section(id),+index); }
      if (foldBook) {
        if (folded.has(foldBook)) folded.delete(foldBook); else folded.add(foldBook);
        renderChapters();
        root.querySelector(`[data-fold-book="${foldBook}"]`).focus({preventScroll:true});
      }
      if (op === 'settings') settings();
      if (op === 'issues') problems();
      if (op?.startsWith('add-')) edit(section(op.slice(4)));
      if (op?.startsWith('source-')) source(section(op.slice(7)));
    });
    root.addEventListener('input',e => {
      if (e.target.type !== 'search') return;
      query = e.target.value.trim(); renderChapters(); book().scrollTop = 0;
    });
    root.addEventListener('keydown',e => {
      const key = e.target.dataset.entry;
      if (!key) return;
      const [id,index] = key.split(':'), sec = section(id);
      if (e.altKey && ['ArrowUp','ArrowDown'].includes(e.key)) {
        e.preventDefault(); move(sec,+index,+index+(e.key === 'ArrowDown' ? 1 : -1));
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault(); edit(sec,undefined,sec.items[index].data);
      }
    });
    let drag;
    root.ondragstart = e => { drag = e.target.closest('[data-entry]')?.dataset.entry; if (drag) e.dataTransfer.setData('text/plain',drag); };
    root.ondragover = e => { if (drag && e.target.closest('[data-entry]')) e.preventDefault(); };
    root.ondragend = () => { drag = null; };
    root.ondrop = e => {
      const dest = e.target.closest('[data-entry]')?.dataset.entry;
      if (!drag || !dest) return;
      e.preventDefault();
      const [id,i] = drag.split(':'), [other,j] = dest.split(':');
      if (id === other) move(section(id),+i,+j);
      drag = null;
    };
    return {
      show(id) { paint(); if (id) jump(id); }, refresh, repaint:paint, focusSearch,
      reset() { query = ''; folded.clear(); top = 0; },
      commands() {
        const cmd = (t,run) => ({grp:'Theory',t,run});
        return [cmd('Search theory',focusSearch),cmd('Theory settings',settings),
          ...chapters.flatMap(s => [cmd('Go to '+s.title,()=>jump(s.id)),cmd('Add '+s.noun+' to '+s.title,()=>edit(s)),cmd('Edit '+s.title+' source',()=>source(s))])];
      }
    };
  }
  return { mount };
})();

// The bracket string and the branching diagram share one draft.
function patternEditor(dialog, trigger, source, currentTree) {
  const {esc} = EditorUI;
  const host = dialog.querySelector('.pattern-view');
  let doc, selected;
  function load() {
    host.replaceChildren();
    if (!source.value.trim()) return;
    try {
      doc = Tree.parseBracket(source.value);
      if (doc.roots.length !== 1) throw Error('A template needs a single root.');
      selected = doc.roots[0].id;
      display();
    } catch(e) { host.textContent = e.message; }
  }
  function display() {
    const node = Tree.find(doc,selected).node;
    function branch(n) {
      return `<li><button data-branch="${n.id}" aria-pressed="${n.id === selected}" title="Edit this position">${n.label === '_' || !n.label ? '·' : esc(n.label)}</button>
        ${n.ch.length ? '<ul>'+n.ch.map(branch).join('')+'</ul>' : ''}</li>`;
    }
    host.innerHTML = `<div class="pattern-tree"><ul>${branch(doc.roots[0])}</ul></div>
      <div class="pattern-tools">
        <input aria-label="Template node" value="${esc(node.label === '_' ? '' : node.label)}" placeholder="Empty slot" spellcheck="false">
        <button data-do="child">+ Child</button>
        <button data-do="sibling" ${node === doc.roots[0]?'disabled':''}>+ Sister</button>
        <button data-do="prune" ${node === doc.roots[0]?'disabled':''}>Remove</button>
      </div>`;
    const label = host.querySelector('input');
    label.oninput = () => {
      node.label = label.value || '_';
      host.querySelector('[aria-pressed=true]').textContent = label.value || '·';
      source.value = Tree.toBracket(doc);
    };
    label.onkeydown = e => {
      if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) { e.preventDefault(); source.focus(); }
    };
  }
  dialog.addEventListener('click',e=>{
    const b = e.target.closest('button'); if (!b) return;
    const {do:op,branch} = b.dataset;
    if (op === 'from-tree') {
      trigger.value = currentTree.trigger; source.value = currentTree.body; load(); return;
    }
    if (op === 'start-pattern') {
      source.value = '['+(trigger.value.trim() && trigger.value !== '*' ? trigger.value.trim() : '$0')+' _ _]';
      load(); return;
    }
    if (!branch && !['child','sibling','prune'].includes(op)) return;
    const {node,parent} = Tree.find(doc,selected);
    if (branch) selected = branch;
    else if (op === 'prune') { parent.ch.splice(parent.ch.indexOf(node),1); selected = parent.id; }
    else {
      const slot = Tree.mk('_');
      if (op === 'child') {
        if (node.label === '_') node.label = 'X';
        node.ch.push(slot);
      } else parent.ch.splice(parent.ch.indexOf(node)+1,0,slot);
      selected = slot.id;
    }
    if (!branch) source.value = Tree.toBracket(doc);
    display();
    const input = host.querySelector('input'); input.focus(); input.select();
  });
  source.oninput = load;
  load();
}
