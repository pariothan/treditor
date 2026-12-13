'use strict';
// Edit just the affected definitions. Comments, directives and opaque expressions
// stay in place, even when the visual canvas cannot represent them.
const WorldFile = (() => {
  const domainKey = /^(?:D|domain|D_e|De)$/i;
  const valid = s => /^[\p{L}_][\p{L}\p{N}_']*$/u.test(s);
  const fail = message => { throw new Error(message); };
  const setText = rows => '{' + rows.map(row => row.length > 1 ? '(' + row.join(', ') + ')' : row[0]).join(', ') + '}';
  class File {
    constructor(text, constants = new Map()) {
      this.lines = text ? text.split('\n') : [];
      this.symbols = new Map();
      this.people = [];
      this.sorts = Logic.readSorts(text).sorts;
      this.cumulative = new Set();
      this.sums = false;
      this.lines.forEach((raw,i) => {
        const line = raw.replace(/(^|\s)(#|\/\/).*$/, '').trim();
        if (!line) return;
        if (line === '@sums') { this.sums = true; return; }
        if (/^@cumulative\s/.test(line)) {
          line.slice(11).trim().split(/[\s,]+/).forEach(x=>this.cumulative.add(x)); return;
        }
        if (line.startsWith('@')) return;
        const m = line.match(/^([^=]+?)\s*=\s*(.+)$/) || line.match(/^(D|domain)\s*:\s*(.+)$/i);
        if (!m) return;
        const [, name, rhs] = m;
        if (domainKey.test(name)) {
          this.domainLine = i;
          this.people = Logic.splitTop(rhs.replace(/^[{[]|[}\]]$/g,''));
          return;
        }
        const sort = this.sorts.get(Logic.sortKey(name));
        if (sort) {
          sort.line = i;
          sort.members = Logic.splitTop(rhs.replace(/^[{[]|[}\]]$/g,''));
          return;
        }
        const symbol = {name, rhs, i, arity:0, rows:[]};
        if (rhs.startsWith('{') && rhs.endsWith('}')) {
          symbol.rows = Logic.splitTop(rhs.slice(1,-1)).map(value =>
            /^[(<⟨].*[)>⟩]$/.test(value) ? Logic.splitTop(value.slice(1,-1)) : [value]);
          let type = constants.get(name), n = 0;
          while (type?.f) { type = type.f[1]; n++; }
          symbol.arity = symbol.rows[0]?.length || Number(raw.match(/# arity=(\d+)/)?.[1]) || n || 1;
        }
        this.symbols.set(name, symbol);
      });
    }
    get text() { return this.lines.join('\n'); }
    get all() { return [...this.symbols.values()]; }
    get events() { return this.sorts.get('E').members; }
    get others() { return [...this.sorts.values()].flatMap(s => s.members); }
    sortOf(name) { return [...this.sorts.values()].find(s => s.members.includes(name)); }
    // a new name such as t3 or e2 belongs to the sort whose variable letter it starts with
    sortNamed(name) { return [...this.sorts.values()].find(s => s.vars.some(v => name.startsWith(v) && /^\d+$/.test(name.slice(v.length)))); }
    check(name, person = false) {
      if (!valid(name) || (!person && (domainKey.test(name) || this.sorts.has(Logic.sortKey(name))))) fail('Use a name beginning with a letter. D, E and the letters of other sorts are reserved for their domains.');
      if (this.symbols.has(name) || this.people.includes(name) || this.sortOf(name)) fail('“'+name+'” is already in use.');
    }
    // Add a line, keeping every remembered line number right.
    insert(at, text) {
      this.lines.splice(at,0,text);
      const shift = i => i != null && i >= at ? i+1 : i;
      this.symbols.forEach(s => { s.i = shift(s.i); });
      this.sorts.forEach(s => { s.line = shift(s.line); s.decl = shift(s.decl); });
      this.domainLine = shift(this.domainLine);
      return at;
    }
    replace(i, text) {
      if (i == null) { this.lines.push(text); return; }
      const old = this.lines[i];
      const comment = old.match(/\s+(?:#|\/\/).*$/)?.[0] || '';
      const keep = comment.replace(/^\s+# arity=\d+\s*$/, '');
      this.lines[i] = (old.match(/^\s*/)?.[0] || '') + text + keep;
    }
    domain(people) {
      this.people = people;
      const text = 'D = {'+people.join(', ')+'}';
      if (this.domainLine == null) {
        this.insert(0,text); this.domainLine = 0;
      } else this.replace(this.domainLine,text);
    }
    setMembers(sort, members) {
      sort.members = members;
      const text = members.length ? sort.key+' = {'+members.join(', ')+'}' : '';
      if (sort.line != null) return this.replace(sort.line,text);
      if (!text) return;
      const last = Math.max(this.domainLine ?? -1,...[...this.sorts.values()].map(s => s.line ?? -1));
      sort.line = this.insert((sort.decl ?? last)+1,text);
    }
    addMembers(sort, text) {
      const names = [...new Set(text.split(/[\s,]+/).filter(Boolean))];
      if (!names.length) fail('Enter at least one name.');
      names.forEach(x => this.check(x,true));
      this.setMembers(sort,sort.members.concat(names));
    }
    nextName(sort) {
      let k = 1;
      const used = x => this.people.includes(x) || this.symbols.has(x) || this.sortOf(x);
      while (used(sort.vars[0]+k)) k++;
      return sort.vars[0]+k;
    }
    setEvents(events) { this.setMembers(this.sorts.get('E'),events); }
    addEvents(text) { this.addMembers(this.sorts.get('E'),text); }
    nextEvent() { return this.nextName(this.sorts.get('E')); }
    // Declare a sort, or change one. `was` is the key it had before, if it existed.
    declareSort({key, type, name, vars, shape, sums}, was) {
      const old = was && this.sorts.get(was);
      if (!valid(key) || domainKey.test(key)) fail('Give the sort a letter of its own, such as T or W.');
      if (!valid(type) || type === 'e' || type === 't') fail('Give the sort a type of its own, such as i or s. (e and t are taken.)');
      if (key !== was && (this.sorts.has(key) || this.symbols.has(key) || this.people.includes(key) || this.sortOf(key))) fail('“'+key+'” is already in use.');
      const clash = [...this.sorts.values()].find(s => s !== old && s.type === type);
      if (clash) fail('Type '+type+' already belongs to the '+clash.name+'s.');
      if (!valid(name)) fail('Name the sort with one word, such as time.');
      vars = vars.filter(Boolean);
      if (!vars.length || !vars.every(valid)) fail('Give at least one variable letter, such as t.');
      const text = '@sort '+key+' : '+type+' '+name+' vars='+vars.join(',')+' shape='+shape+(sums ? ' sums' : '');
      const sort = old || {members:[]};
      if (old && old.decl != null) this.replace(old.decl,text);
      else {
        const last = Math.max(this.domainLine ?? -1,...[...this.sorts.values()].flatMap(s => [s.line ?? -1,s.decl ?? -1]));
        sort.decl = this.insert(old?.line ?? last+1,text);
      }
      if (old && key !== was) this.sorts.delete(was);
      Object.assign(sort,{key,type,name,vars,shape,sums});
      this.sorts.set(key,sort);
      if (old && key !== was) this.setMembers(sort,sort.members);
    }
    removeSort(sort) {
      for (const member of [...sort.members]) this.changePerson(member,null);
      if (sort.line != null) this.replace(sort.line,'');
      if (sort.decl != null) this.replace(sort.decl,'');
      this.sorts.delete(sort.key);
    }
    // One event with its type, its participants by role, and its place among other events.
    frame({name, types = [], roles = [], partOf, after}) {
      name = name || this.nextEvent();
      if (!this.events.includes(name)) this.addEvents(name);
      const unknown = list => [...new Set(list)].filter(x => x && !x.includes('⊕') && !this.people.includes(x) && !this.sortOf(x));
      const newEvents = unknown([partOf,after]);
      if (newEvents.length) this.addEvents(newEvents.join(' '));
      this.admit(unknown(roles.map(r => r[1])));
      const put = (key,args) => {
        let s = this.symbols.get(key);
        if (!s) { this.check(key); s = {name:key,arity:args.length,rows:[]}; }
        if (s.arity !== args.length) fail(key+' takes '+s.arity+(s.arity === 1 ? ' argument.' : ' arguments.'));
        if (!s.rows.some(r => r.join() === args.join())) s.rows.push(args);
        this.save(s);
      };
      types.forEach(t => put(t,[name]));
      roles.forEach(([role,who]) => put(role,[name,who]));
      if (partOf) put('part_of',[name,partOf]);
      if (after) put('precedes',[after,name]);
      return name;
    }
    addPeople(text) {
      const names = [...new Set(text.split(/[\s,]+/).filter(Boolean))];
      if (!names.length) fail('Enter at least one name.');
      names.forEach(x => this.check(x,true));
      this.domain(this.people.concat(names));
    }
    save(s) {
      const rhs = s.arity ? setText(s.rows) : s.rhs;
      const hint = s.arity > 1 && !s.rows.length ? ' # arity='+s.arity : '';
      this.replace(s.i,s.name+' = '+rhs+hint);
      s.i ??= this.lines.length - 1;
      this.symbols.set(s.name,s);
    }
    toggle(s, args) {
      const i = s.rows.findIndex(r => r.join() === args.join());
      if (i < 0) s.rows.push(args); else s.rows.splice(i,1);
      this.save(s);
    }
    changePerson(old, next, properties) {
      if (next && next !== old) this.check(next,true);
      const swap = list => list.flatMap(p => p !== old ? [p] : next ? [next] : []);
      const sort = this.sortOf(old);
      if (sort) this.setMembers(sort,swap(sort.members)); else this.domain(swap(this.people));
      for (const s of this.all) {
        const before = JSON.stringify(s.rows);
        const has = v => v.split('⊕').includes(old);
        s.rows = s.rows.flatMap(r => {
          if (!r.some(has)) return [r];
          if (!next) return [];
          return [r.map(v => v.split('⊕').map(x => x === old ? next : x).join('⊕'))];
        });
        if (s.arity === 1 && next) {
          const at = s.rows.findIndex(r => r[0] === next);
          if (at < 0 && properties.has(s.name)) s.rows.push([next]);
          if (at >= 0 && !properties.has(s.name)) s.rows.splice(at,1);
        }
        if (!s.arity && s.rhs === old) {
          if (!next) this.replace(s.i,'');
          else { s.rhs = next; this.save(s); }
        } else if (before !== JSON.stringify(s.rows)) this.save(s);
      }
    }
    setSums(enabled, names) {
      this.lines = this.lines.filter(l => !/^\s*@(sums|cumulative)(?:\s|$)/.test(l));
      if (enabled) this.lines.push('@sums');
      if (enabled && names.length) this.lines.push('@cumulative '+names.join(', '));
    }
    facts(input) {
      const lines = input.split('\n').map(l => l.trim()).filter(Boolean);
      if (!lines.length) fail('Enter a fact first.');
      const fresh = new Set();
      const changed = new Set();
      const person = term => {
        for (const x of term.split('⊕')) {
          if (!valid(x)) fail('Invalid individual “'+term+'”.');
          if (!this.people.includes(x) && !this.sortOf(x)) fresh.add(x);
        }
      };
      const add = (name,args) => {
        if (!valid(name) || !args.length || domainKey.test(name)) fail('Check the predicate and its arguments.');
        const s = this.symbols.get(name) || {name, arity:args.length, rows:[]};
        if (s.arity !== args.length) fail(name+' takes '+s.arity+' arguments.');
        args.forEach(person);
        if (!s.rows.some(row => row.join() === args.join())) s.rows.push(args);
        this.symbols.set(name,s); changed.add(s);
      };
      const cells = row => row.split(/[\s,]+/);
      if (lines.length > 1 && lines.slice(1).every(l => /^\S+[\s,]+(?:[01xX✓·-][\s,]*)+$/.test(l))) {
        const head = cells(lines.shift());
        if (head.length === cells(lines[0]).length) head.shift();
        head.forEach(person);
        lines.forEach(row => {
          const [name,...flags] = cells(row);
          if (flags.length !== head.length) fail('Check the number of columns in '+row);
          flags.forEach((flag,i) => { if (/^[1xX✓]$/.test(flag)) add(name,[head[i]]); });
          if (!this.symbols.has(name)) {
            this.check(name); const s = {name,arity:1,rows:[]}; this.symbols.set(name,s); changed.add(s);
          }
        });
      } else for (const line of lines) {
        const direct = line.match(/^(\S+?)\s*\(([^()]*)\)\.?$/);
        if (direct) { add(direct[1],Logic.splitTop(direct[2])); continue; }
        const list = line.match(/^([^\s:=]+)\s*[:=]\s*(.+)$/);
        if (!list) fail('Use sleeps(kim) or likes(kim, lee).');
        const items = Logic.splitTop(list[2].replace(/^\{|\}$/g,''));
        if (domainKey.test(list[1])) { items.forEach(person); continue; }
        const sort = this.sorts.get(Logic.sortKey(list[1]));
        if (sort) { const more = items.filter(x => !sort.members.includes(x)); if (more.length) this.addMembers(sort,more.join(' ')); continue; }
        if (!items.length) fail('Enter at least one argument.');
        items.forEach(it => add(list[1], /^\(.*\)$/.test(it) ? Logic.splitTop(it.slice(1,-1)) : [it]));
      }
      if ([...fresh].some(x => this.symbols.has(x))) fail('Use different names for individuals and predicates.');
      this.admit([...fresh]);
      changed.forEach(s => this.save(s));
    }
    // New names join the sort whose variable letter they start with (e2 an event, t3 a time); the rest are individuals.
    admit(names) {
      const groups = new Map();
      for (const x of names) {
        const sort = this.sortNamed(x) || null;
        groups.set(sort,(groups.get(sort) || []).concat(x));
      }
      for (const [sort,list] of groups) {
        if (sort) this.addMembers(sort,list.join(' ')); else this.addPeople(list.join(' '));
      }
    }
  }
  return { File };
})();

const ModelCanvas = (() => {
  const { esc, icon, tool, sheet, field, area } = EditorUI;
  const sample = 'D = {kim, lee, sam}\nreads = {kim, sam}\nsleeps = {lee}\nlikes = {(kim, lee), (lee, sam)}';
  const eventSample = 'D = {kim, lee, door}\nE = {e1, e2, e3}\nknock = {e1}\nopen = {e2}\nenter = {e3}\nagent = {(e1, kim), (e2, lee), (e3, kim)}\ntheme = {(e1, door), (e2, door)}\nprecedes = {(e1, e2), (e2, e3)}';
  const ROLES = ['agent','theme','experiencer','goal','source','instrument','location'];
  const ORDERS = ['precedes','part_of','causes'];
  function mount(root, api) {
    const get = sel => root.querySelector(sel);
    const model = () => api.models()[api.activeModel()];
    const parse = () => new WorldFile.File(model().text, api.constants());
    let mode = '', picked = [], world, version, layout = new WeakMap();
    let graph = null, zoom = 1, lastModel = null, fitted = true;
    let sel = null, hot = null, dragging = false, skipClick = false;
    // Relations are drawn either as a label on every arrow, or as one node per relation that
    // each of its arrows is tied to (a relation as the set of its tuples).
    let hubs = false;
    try { hubs = localStorage.getItem('arbor.modelHubs') === '1'; } catch { /* private mode */ }
    const positions = () => {
      if (!layout.has(model())) {
        const saved = model().positions;
        const pairs = Array.isArray(saved) ? saved.filter(pair=>Array.isArray(pair) && Number.isFinite(pair[1]?.x) && Number.isFinite(pair[1]?.y)) : [];
        layout.set(model(), new Map(pairs));
      }
      return layout.get(model());
    };
    function commit(file, nextMode = mode) {
      api.setModelText(file.text);
      mode = nextMode; picked = [];
      paint();
    }
    function change(fn, next = mode) {
      const file = parse(); fn(file); commit(file,next);
    }
    function people(input = '') {
      sheet('Add individuals',field('Names','people',input,'kim, lee, sam','required'),{
        action:'Add', apply: v => change(f => f.addPeople(v.people))
      });
    }
    const cap = text => text[0].toUpperCase()+text.slice(1);
    function members(sort) {
      const v = sort.vars[0];
      sheet('Add '+sort.name+'s',field('Names','names',world.nextName(sort),v+'1, '+v+'2','required'),{
        action:'Add', apply: v => change(f => f.addMembers(f.sorts.get(sort.key),v.names))
      });
    }
    // Sorts: the kinds of thing a model has domains for. Individuals and events are built in.
    function sortsSheet() {
      const rows = [{key:'D',type:'e',name:'individual',members:world.people,fixed:true},...world.sorts.values()];
      sheet('Sorts',`<p>Each sort has its own domain. A variable of its type, or one written with its variable letter, ranges over that domain and nothing else.</p>
        <div class="world-choices world-sorts">${rows.map(s=>`<button type="button" data-sort="${esc(s.key)}" ${s.fixed ? 'disabled' : ''}>
          <span>${esc(cap(s.name))}s</span><small>${esc(s.key)} : ${esc(s.type)} · ${s.members.length}${s.sums ? ' · sums' : ''}</small></button>`).join('')}</div>`,{
        extra:'<button data-do="new-sort">New sort</button>',
        setup(d,close) {
          d.addEventListener('click',e=>{
            const b = e.target.closest('[data-sort],[data-do=new-sort]');
            if (!b || b.disabled) return;
            close(); sortForm(b.dataset.sort ? world.sorts.get(b.dataset.sort) : null);
          });
        }
      });
    }
    function sortForm(sort) {
      const locked = sort?.builtin ? 'required readonly' : 'required';
      sheet(sort ? cap(sort.name)+'s' : 'New sort',
        field('Called (one word, singular)','name',sort?.name,'time','required') +
        `<div class="world-roles">${field('Domain letter','key',sort?.key,'T',locked)}${field('Type','type',sort?.type,'i','required')}${field('Variables','vars',sort?.vars.join(', '),'t','required')}</div>
        <label class="eu-field">Shape on the map<select name="shape">${Logic.SHAPES.map(x=>`<option ${x === (sort?.shape || 'diamond') ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
        <label class="eu-check"><input name="sums" type="checkbox" ${sort?.sums ? 'checked' : ''}>Members can be summed (⊕, ⊑), as plural individuals can</label>
        <p>In the model source this is one line, <code>@sort T : i time</code>, followed by <code>T = {t1, t2}</code>.</p>`,{
        action:sort ? 'Save' : 'Add sort',
        extra:sort && !sort.builtin ? '<button class="eu-remove" data-do="remove">Delete</button>' : '',
        setup(d,close) {
          const remove = d.querySelector('[data-do=remove]');
          if (remove) remove.onclick = () => {
            const n = sort.members.length;
            if (n && !confirm('Delete the '+sort.name+'s, with '+(n === 1 ? 'the one member' : 'all '+n+' members')+' and the facts about them?')) return;
            close(); change(f=>f.removeSort(f.sorts.get(sort.key)),'');
          };
        },
        apply(v) {
          const f = parse();
          f.declareSort({key:v.key.trim(),type:v.type.trim(),name:v.name.trim().toLowerCase(),vars:v.vars.split(/[\s,]+/),shape:v.shape,sums:v.sums},sort?.key);
          commit(f,'');
        }
      });
    }
    function eventSheet() {
      const options = (id,list) => `<datalist id="${id}">${list.map(x=>'<option value="'+esc(x)+'">').join('')}</datalist>`;
      const roles = [...new Set(ROLES.concat(world.all.filter(s=>s.arity === 2).map(s=>s.name)))];
      const row = (i,role) => `<div class="world-roles"><input name="role${i}" value="${role}" placeholder="role" list="role-names" aria-label="Role ${i+1}" spellcheck="false" autocomplete="off">
        <input name="who${i}" placeholder="${['kim','lee','',''][i]}" list="who-names" aria-label="Participant ${i+1}" spellcheck="false" autocomplete="off"></div>`;
      sheet('Add event',field('Event','name',world.nextEvent(),'e1','required') +
        field('What kind of event','types','','kiss') +
        '<h3>Participants</h3>' + ['agent','theme','',''].map((role,i)=>row(i,role)).join('') +
        (world.events.length ? field('Part of event','partOf','',world.events[0],'list="event-names"') + field('Happens after','after','',world.events[0],'list="event-names"') : '') +
        options('role-names',roles) + options('who-names',world.people) + options('event-names',world.events),{
        action:'Add event',
        apply(v) {
          const f = parse(), roles = [];
          for (let i = 0; i < 4; i++) {
            const role = v['role'+i].trim(), who = v['who'+i].trim();
            if (who && !role) return 'Name the role '+who+' plays.';
            if (who) roles.push([role,who]);
          }
          sel = f.frame({name:v.name.trim(),types:v.types.split(/[\s,]+/).filter(Boolean),roles,partOf:v.partOf?.trim(),after:v.after?.trim()});
          commit(f,'');
        }
      });
    }
    function person(name) {
      const props = world.all.filter(s => s.arity === 1);
      const editor = field('Name','person',name,'','required') +
        (props.length ? `<h3>Properties</h3><div class="eu-checks">${props.map((s,i) => `<label class="eu-check"><input name="p${i}" type="checkbox" ${s.rows.some(r=>r[0] === name) ? 'checked':''}>${esc(s.name)}</label>`).join('')}</div>` : '') +
        field('New properties','newProps','','e.g. runs, sleeps');
      sheet('Edit '+(world.sortOf(name)?.name || 'individual'),editor,{
        extra:'<button class="eu-remove" data-do="remove">Delete</button>',
        setup(d,close) {
          d.querySelector('[data-do=remove]').onclick = () => {
            if (!confirm('Remove '+name+' and its facts from this model?')) return;
            close(); change(f=>f.changePerson(name,null)); positions().delete(name); api.saveLayout(positions(),false);
          };
        },
        apply(v) {
          const next = v.person.trim();
          if (!next) return 'Enter a name.';
          const marked = new Set(props.filter((s,i)=>v['p'+i]).map(s=>s.name));
          const f = parse();
          f.changePerson(name,next,marked);
          for (const key of v.newProps.split(/[\s,]+/).filter(Boolean)) {
            f.check(key); f.save({name:key,arity:1,rows:[[next]]});
          }
          if (name !== next && positions().has(name)) {
            positions().set(next,positions().get(name)); positions().delete(name); api.saveLayout(positions(),false);
          }
          commit(f); api.saveLayout(positions(),false);
        }
      });
    }
    function define(arity, existing, suggested = '') {
      const kind = arity === 1 ? 'property' : arity ? 'relation' : 'value';
      const name = existing?.name || suggested;
      let html = field('Name','key',name,['rain','sleeps','likes'][arity] || 'gives','required');
      if (!arity) html += field('Value or individual','rhs',existing?.rhs,'true, 3, kim','required');
      if (arity === 1) html += '<p>On the map, drop an individual on this property to add it, or remove it the same way.</p>';
      if (arity >= 2) {
        if (!existing) html += field('Number of arguments','arity',arity,'','type="number" min="2" max="99" required');
        html += '<p>On the map, drop one individual on another to relate them.</p>';
      }
      if (arity && (existing || arity >= 2)) {
        html += area(arity === 1 ? 'Members' : 'Tuples, one per line','tuples',
          existing?.rows.map(r => r.join(', ')).join('\n'),arity === 1 ? 'kim' : 'kim, lee',3);
      }
      sheet((existing ? 'Edit ' : 'Add ')+kind,html,{
        action:existing ? 'Save' : 'Add '+kind,
        extra:existing ? '<button class="eu-remove" data-do="remove">Delete</button>' : '',
        setup(d,close) {
          const remove = d.querySelector('[data-do=remove]');
          if (remove) remove.onclick = () => {
            close(); change(f=>{
              f.replace(existing.i,'');
              if (f.cumulative.delete(name)) f.setSums(f.sums,[...f.cumulative]);
            },'');
          };
        },
        apply(v) {
          const f = parse(), key = v.key.trim(), n = Number(v.arity || arity);
          if (!existing || name !== key) f.check(key);
          const s = {name:key,arity:n,i:existing?.i,rows:[],rhs:v.rhs?.trim()};
          if (!n && !s.rhs) return 'Enter a value.';
          if (n && v.tuples) {
            const lines = v.tuples.split('\n').map(l => l.trim()).filter(Boolean);
            const members = new Set(f.people);
            s.rows = lines.map(l => {
              const tuple = Logic.splitTop(l.replace(/^\(|\)$/g,''));
              if (tuple.length !== n) throw Error('Each line needs '+n+' names.');
              for (const term of tuple) {
                for (const x of term.split('⊕')) {
                  if (!members.has(x)) { f.check(x,true); members.add(x); }
                }
              }
              return tuple;
            });
            if (members.has(key)) return 'Choose a different name from the individuals.';
            if (members.size !== f.people.length) {
              const shift = f.domainLine == null;
              f.domain([...members]);
              if (shift && existing) s.i++;
            }
          }
          f.save(s);
          if (name !== key && f.cumulative.delete(name)) f.setSums(f.sums,[...f.cumulative,key]);
          if (existing && name !== key && positions().has(name)) {
            positions().set(key,positions().get(name)); positions().delete(name); api.saveLayout(positions(),false);
          }
          commit(f,n === 1 || n === 2 ? key : '');
        }
      });
    }

    function manage() {
      const list = api.models();
      sheet('Models', `<div class="world-choices">${list.map((m,i)=>`<button data-index="${i}" aria-pressed="${i === api.activeModel()}">${esc(m.name)}${i === api.activeModel() ? icon('check') : ''}</button>`).join('')}</div>` +
        field('Active model name','title',model().name,'','required'),{
        extra:`<button data-do="new">New</button><button data-do="duplicate">Duplicate</button>
          <button class="eu-remove" data-do="delete" ${list.length < 2 ? 'disabled':''}>Delete</button>`,
        setup(d,close) {
          d.addEventListener('click',e=>{
            const op = e.target.closest('button')?.dataset;
            if (!op) return;
            if (op.index != null) { close(); api.setActive(+op.index); paint(); }
            if (['new','duplicate'].includes(op.do)) { close(); api.addModel(op.do === 'duplicate'); paint(); }
            if (op.do === 'delete' && confirm('Delete '+model().name+'?')) { close(); layout.delete(model()); api.deleteModel(); paint(); }
          });
        },
        apply(v) {
          const name = v.title.trim();
          if (!name || list.some(m=>m !== model() && m.name === name)) return 'Enter a unique name.';
          api.renameModel(api.activeModel(),name); paint();
        }
      });
    }
    function sums() {
      const props = world.all.filter(s=>s.arity === 1);
      sheet('Plural individuals',`<label class="eu-check"><input name="enabled" type="checkbox" ${world.sums?'checked':''}>Include sums of individuals</label>
        <p>Use ⊕ to write sums in a property or relation, such as kim⊕lee.</p>
        ${props.length ? '<h3>Cumulative properties</h3>' : ''}
        <div class="eu-checks">${props.map((s,i)=>`<label class="eu-check"><input name="c${i}" type="checkbox" ${world.cumulative.has(s.name)?'checked':''}>${esc(s.name)}</label>`).join('')}</div>`,{
        apply:v=>change(f=>f.setSums(v.enabled,props.filter((s,i)=>v['c'+i]).map(s=>s.name)))
      });
    }
    function source() {
      sheet('Model definition',area('Source','text',model().text,'D = {kim, lee}',15)+'<div class="source-errors"></div>',{
        wide:true,
        setup(d) {
          const input = d.querySelector('textarea');
          input.oninput = () => {
            const errors = Logic.parseModel(input.value,api.constants()).errors;
            d.querySelector('.source-errors').textContent = errors.map(e=>'Line '+e.line+' · '+e.msg).join('\n');
          };
          input.oninput();
        },
        apply:v=>{ api.setModelText(v.text); mode = ''; picked = []; paint(); }
      });
    }
    function paste() {
      sheet('Add facts',area('One fact per line, or paste a table of 1s and 0s','facts','','sleeps(kim)\nreads: sam, lee\nlikes(kim, lee)',9),{
        action:'Add facts', apply:v=>change(f=>f.facts(v.facts),'')
      });
    }
    function compare() {
      sheet('Evaluate in each model',`<div class="world-results"></div>
        <form class="test-form"><input aria-label="Formula" placeholder="sleeps(kim)" required spellcheck="false"><button class="accent">Evaluate</button></form>`,{
        wide:true,
        setup(d) {
          const box = d.querySelector('.world-results');
          const list = () => {
            const rows = api.compareRows();
            box.innerHTML = rows.length ? `<table><thead><tr><th>Expression</th>${api.models().map(m=>`<th>${esc(m.name)}</th>`).join('')}<th></th></tr></thead>
              <tbody>${rows.map((r,i)=>`<tr><td>${esc(r.label)}</td>${api.models().map((m,j)=>{
                const v = api.evalIn(r,j);
                return `<td class="${v.cls}">${esc(v.title || v.text)}</td>`;
              }).join('')}<td>${r.formula ? tool('remove-'+i,'close','Remove formula') : ''}</td></tr>`).join('')}</tbody></table>`
              : '<p>Add an expression to compare its value across your models.</p>';
            updateResult();
          };
          box.onclick = e=>{
            const op = e.target.closest('button')?.dataset.do;
            if (op) { api.removeFormula(+op.split('-')[1]); list(); }
          };
          const input = d.querySelector('input');
          input.autofocus = true;
          d.querySelector('form').onsubmit = e=>{
            e.preventDefault(); if (!input.value.trim()) return;
            api.addFormula(input.value.trim()); input.value = ''; list(); input.focus();
          };
          list();
        }
      });
    }
    function calculator() {
      sheet('Lambda calculator','',{
        wide:true,
        setup(d) { d.querySelector('.eu-body').append(api.calculator); api.calculate(); },
        cleanup() { api.stash.append(api.calculator); }
      });
    }
    function missing() {
      const out = [];
      for (const [name,type] of api.constants()) {
        if (world.people.includes(name) || world.sortOf(name) || world.symbols.has(name) || ['star','atom'].includes(name)) continue;
        const sorted = new Set(['e',...[...world.sorts.values()].map(s=>s.type)]);
        let t = type, n = 0;
        while (t?.f && sorted.has(t.f[0].b)) { n++; t = t.f[1]; }
        if (t?.b === 't' || (!n && t?.b === 'e')) out.push({name,n,individual:t.b === 'e'});
      }
      return out;
    }
    function importLexicon() {
      const list = missing();
      sheet('From the lexicon',`<div class="eu-checks">${list.map(({name,n,individual},i)=>
        `<label class="eu-check"><input name="symbol${i}" type="checkbox" checked>${esc(name)} <small>${individual?'individual':n===1?'property':n?'relation':'value'}</small></label>`).join('')}</div>`,{
        action:'Add selected',
        apply:v=>change(f=>{
          const chosen = list.filter((s,i)=>v['symbol'+i]);
          const names = chosen.filter(s=>s.individual).map(s=>s.name);
          if (names.length) f.domain([...f.people,...names]);
          for (const s of chosen) if (!s.individual) f.save({name:s.name,arity:s.n,rows:[],rhs:'false'});
        })
      });
    }

    function updateResult() {
      const result = get('.world-result');
      if (!result) return;
      const row = api.compareRows()[0];
      const v = row && api.evalIn(row,api.activeModel());
      result.innerHTML = row ? `${esc(row.label)} <b class="${v.cls}">${esc(v.text)}</b>` : '';
      result.title = v?.title || 'Compare results';
      result.hidden = !row;
    }
    // ── The map ──────────────────────────────────────────────────────────────
    // Everything in the model is a node: individuals (circles), plural sums, properties
    // (pills joined to their members), each relation fact (a label sitting on its arrow),
    // relations that have no facts yet, and plain values. All of them drag; dropping one
    // node on another links them.
    // 'ent' is a member of any sort other than the individuals: an event, a time, a world …
    const isTerm = n => n.kind === 'ind' || n.kind === 'sum' || n.kind === 'ent';
    const isRound = n => n.kind === 'ind' || n.kind === 'sum' || n.sort?.shape === 'circle';
    const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
    const HUES = [212, 24, 150, 322, 262, 88, 186, 2];
    // What can be added in place: individuals, members of each sort, properties, relations, values.
    const kinds = () => ({ person:['Individual','kim, lee'], event:['Event','e1  or  kiss(kim, lee)'],
      ...Object.fromEntries([...world.sorts.values()].filter(s=>!s.builtin).map(s=>['sort:'+s.key,[cap(s.name),s.vars[0]+'1, '+s.vars[0]+'2']])),
      property:['Property','sleeps'], relation:['Relation','likes'], value:['Value','rain = true'] });
    const sortOfKind = (kind,file = world) => kind === 'event' ? file.sorts.get('E') : kind.startsWith('sort:') ? file.sorts.get(kind.slice(5)) : null;

    function connect(from,to) {
      const event = key => world.events.includes(key);
      if (event(to) && !event(from)) [from,to] = [to,from];
      const sort = key => world.sortOf(key)?.key || 'D';
      const fits = s => !s.rows.length || (sort(s.rows[0][0]) === sort(from) && sort(s.rows[0][1]) === sort(to));
      const current = world.all.find(s=>s.arity === 2 && s.name === mode);
      if (current) return change(f=>f.toggle(f.symbols.get(mode),[from,to]));
      const links = world.all.filter(s=>s.arity === 2 && fits(s));
      const has = s => s.rows.some(([a,b])=>a === from && b === to);
      const taken = name => world.symbols.has(name) || world.people.includes(name) || event(name);
      const ideas = (event(from) ? event(to) ? ORDERS : world.sortOf(to) ? [] : ROLES : []).filter(name=>!taken(name));
      const chips = links.map(s=>`<button type="button" data-rel="${esc(s.name)}" aria-pressed="${has(s)}">${esc(s.name)}</button>`)
        .concat(ideas.map(name=>`<button type="button" class="idea" data-rel="${name}" aria-pressed="false">${name}</button>`));
      sheet(from+' → '+to,
        (chips.length ? `<div class="world-links">${chips.join('')}</div>` : '') +
        field(chips.length ? (event(from) && !event(to) ? 'Or another role' : 'Or a new relation') : 'Relation','name','','likes',chips.length ? '' : 'required'),{
        action:'Connect',
        setup(d,close) {
          d.querySelector('.world-links')?.addEventListener('click',e=>{
            const name = e.target.closest('[data-rel]')?.dataset.rel;
            if (!name) return;
            close(); change(f=>f.toggle(f.symbols.get(name) || {name,arity:2,rows:[]},[from,to]),'');
          });
        },
        apply(v) {
          const name = v.name.trim();
          if (!name) return 'Choose a relation or name a new one.';
          const f = parse();
          const s = f.symbols.get(name);
          if (s && s.arity !== 2) return 'Choose a two-place relation.';
          if (s && has(s)) return 'This connection already exists.';
          if (!s) f.check(name);
          f.toggle(s || {name,arity:2,rows:[]},[from,to]);
          commit(f,'');
        }
      });
    }
    function choose(key) {
      const s = world.symbols.get(mode);
      if (s.arity === 1) return change(f=>f.toggle(f.symbols.get(mode),[key]));
      picked.push(key);
      if (picked.length < s.arity) return draw();
      const args = picked;
      change(f=>f.toggle(f.symbols.get(mode),args));
    }
    function activate(s) {
      if (!s.arity) return define(0,s);
      mode = mode === s.name ? '' : s.name;
      picked = []; paint();
    }
    function edit(n) {
      if (n.kind === 'sum') return sums();
      if (n.kind === 'ent') return person(n.key);
      if (n.kind === 'ind') return n.ghost ? change(f=>f.domain([...f.people,n.key])) : person(n.key);
      define(n.sym.arity,n.sym);
    }
    function removeNode(n) {
      if (n.kind === 'fact') return change(f=>f.toggle(f.symbols.get(n.label),n.row));
      if (n.kind === 'ent' || (n.kind === 'ind' && !n.ghost)) {
        const used = world.all.some(s=>s.rhs === n.key || s.rows.some(r=>r.some(v=>v.split('⊕').includes(n.key))));
        if (used && !confirm('Remove '+n.key+' and its facts from this model?')) return;
        return change(f=>f.changePerson(n.key,null));
      }
      if (isTerm(n)) {
        // a sum, or a name that facts mention but D does not list: drop the facts that use it
        return change(f=>f.all.forEach(s=>{
          const keep = s.rows.filter(r=>!r.includes(n.key));
          if (keep.length !== s.rows.length) { s.rows = keep; f.save(s); }
        }));
      }
      const count = n.sym.rows.length;
      if (count && !confirm('Delete '+n.label+' and its '+count+(count === 1 ? ' fact?' : ' facts?'))) return;
      change(f=>{
        f.replace(n.sym.i,'');
        if (f.cumulative.delete(n.label)) f.setSums(f.sums,[...f.cumulative]);
      },'');
    }
    function removeSelected() {
      const target = sel; sel = null;
      if (!target) return;
      if (typeof target === 'string') { const n = graph?.by.get(target); if (n) removeNode(n); }
      else change(f=>f.toggle(f.symbols.get(target.prop),[target.term]));
    }
    function select(next) {
      sel = next; markSelection();
      if (sel) (typeof sel === 'string' ? graph.by.get(sel).el : get('.world-stage')).focus({preventScroll:true});
    }
    function markSelection() {
      const paper = get('.world-paper');
      if (!paper) return;
      paper.querySelectorAll('.sel').forEach(x=>x.classList.remove('sel'));
      paper.querySelector('.world-bar')?.remove();
      if (!sel) return;
      let x, y, editable = true;
      if (typeof sel === 'string') {
        const n = graph.by.get(sel);
        if (!n) { sel = null; return; }
        n.el.classList.add('sel');
        x = n.x; y = n.y-n.h/2-22;
        if (y < 18) y = n.y+n.h/2+22;
      } else {
        const a = graph.by.get(sel.term), b = graph.nodes.find(n=>n.kind === 'prop' && n.label === sel.prop);
        const line = a && b && paper.querySelector(`[data-edge="${a.i},${b.i}"]`);
        if (!line) { sel = null; return; }
        line.classList.add('sel');
        x = (a.x+b.x)/2; y = (a.y+b.y)/2; editable = false;
      }
      paper.insertAdjacentHTML('beforeend',`<div class="world-bar" style="left:${x}px;top:${y}px">${editable ? tool('edit-selected','edit','Edit') : ''}${tool('delete-selected','trash','Delete')}</div>`);
    }

    function build() {
      const nodes = [], by = new Map();
      const add = n => { n.i = nodes.length; nodes.push(n); by.set(n.key,n); return n; };
      const term = t => by.get(t) || add({key:t,label:t,kind:t.includes('⊕') ? 'sum' : 'ind',ghost:!t.includes('⊕')});
      world.people.forEach(name=>{ if (!by.has(name)) add({key:name,label:name,kind:'ind'}); });
      for (const sort of world.sorts.values()) sort.members.forEach(name=>{ if (!by.has(name)) add({key:name,label:name,kind:'ent',sort,related:new Set()}); });
      const symbols = world.all;
      symbols.forEach(s=>s.rows.forEach(r=>r.forEach(term)));
      // an event belongs with whatever takes part in it
      for (const s of symbols) if (s.arity > 1) for (const row of s.rows) {
        const args = row.map(r=>by.get(r));
        for (const a of args) if (a.kind === 'ent') args.forEach(o=>{ if (o !== a) a.related.add(o); });
      }
      nodes.filter(n=>n.kind === 'sum').forEach(n=>{ n.parts = [...new Set(n.key.split('⊕').map(x=>x.trim()).filter(Boolean).map(term))]; });
      let hue = 0;
      symbols.forEach(s=>{
        const key = by.has(s.name) ? s.name+'​' : s.name;
        if (!s.arity) {
          const target = by.get(s.rhs);
          return add({key,label:s.name,kind:'value',sym:s,target:target && isTerm(target) ? target : null});
        }
        const color = HUES[hue++ % HUES.length];
        if (s.arity === 1) return add({key,label:s.name,kind:'prop',sym:s,color,members:[...new Set(s.rows.map(r=>by.get(r[0])))]});
        const hub = hubs || !s.rows.length ? add({key,label:s.name,kind:'rel',sym:s,color,about:[...new Set(s.rows.flat().map(r=>by.get(r)))]}) : null;
        s.rows.forEach(row=>{
          const k = s.name+'('+row.join(', ')+')';
          if (!by.has(k)) add({key:k,label:s.name,kind:'fact',sym:s,color,row,hub,args:row.map(r=>by.get(r))});
        });
      });
      graph = {nodes,by};
    }
    function arrange(W,H,compact) {
      const {nodes} = graph, pos = positions(), cx = W/2, cy = H/2;
      Object.assign(graph,{W,H,compact});
      const round = compact ? 56 : 76;
      for (const n of nodes) {
        const len = n.label.length + (n.kind === 'value' && !n.target ? Math.min(String(n.sym.rhs).length,24)+3 : 0);
        if (n.kind === 'ent') { const [w,pad,h] = {square:[64,22,56],circle:[64,22,64],hexagon:[84,40,56],diamond:[96,52,72]}[n.sort.shape]; n.w = Math.max(w,len*10+pad); n.h = h; }
        else if (isTerm(n)) { n.w = Math.min(148,Math.max(round,len*10+16)); n.h = n.kind === 'sum' ? 62 : round; }
        else if (n.kind === 'fact') { n.w = n.hub ? 22 : len*8.5+16; n.h = n.hub ? 22 : 24; }
        else { n.w = Math.min(200,len*9.5+28); n.h = 34; }
      }
      const pin = n => {
        const p = pos.get(n.key);
        if (!p) return false;
        n.x = clamp(p.x*W,30,W-30); n.y = clamp(p.y*H,24,H-24);
        return true;
      };
      const outward = (x,y,d,k) => {
        let dx = x-cx, dy = y-cy, len = Math.hypot(dx,dy);
        if (len < 12) { const a = -Math.PI/2+k*2.4; dx = Math.cos(a); dy = Math.sin(a); len = 1; }
        return [x+dx/len*d,y+dy/len*d];
      };
      const mean = list => [list.reduce((a,n)=>a+n.x,0)/list.length,list.reduce((a,n)=>a+n.y,0)/list.length];
      // Nodes keep the place they were given. A new one takes the spot its kind suggests when that
      // is free, and otherwise the emptiest part of the map, so nothing already there has to move.
      const placed = [], free = new Set();
      const clear = (x,y,gap) => placed.every(o=>Math.hypot(o.x-x,o.y-y) >= gap);
      const spot = () => {
        let best = [cx,cy], top = -Infinity;
        for (let r = 1; r <= 7; r++) for (let c = 1; c <= 10; c++) {
          const x = 40+(W-80)*c/11, y = 30+(H-110)*r/8;
          const room = placed.reduce((d,o)=>Math.min(d,Math.hypot(o.x-x,(o.y-y)*1.25)),240);
          const score = room-Math.hypot(x-cx,y-cy)*.06;
          if (score > top) { top = score; best = [x,y]; }
        }
        return best;
      };
      const solid = nodes.filter(n=>n.kind !== 'fact');
      const atoms = nodes.filter(n=>n.kind === 'ind'), count = atoms.length;
      const crowded = solid.length > count;
      for (const n of solid) if (pin(n)) placed.push(n);
      const fresh = !placed.length && (count > 6 || nodes.filter(n=>n.kind === 'ent').length > 3);
      atoms.forEach((n,i)=>{
        if (placed.includes(n)) return;
        const angle = -Math.PI/2 + i*Math.PI*2/count + (count === 2 ? Math.PI/2 : count === 4 ? Math.PI/4 : 0);
        let x = cx, y = cy;
        if (count > 1 && count <= 6) {
          x += Math.cos(angle)*Math.max(60,crowded ? Math.min((W-360)/2,W*.27,300) : Math.min((W-(compact?100:172))/2,W*.36,344));
          y += Math.sin(angle)*Math.max(50,crowded ? Math.min((H-290)/2,H*.26,190) : Math.min((H-166)/2,H*.31,220));
        } else if (count > 6) {
          const cols = Math.floor(W/190);
          x = (i%cols+.5)*W/cols; y = (Math.floor(i/cols)+.5)*H/Math.ceil(count/cols);
        }
        [n.x,n.y] = clear(x,y,100) ? [x,y] : spot();
        placed.push(n); free.add(n);
      });
      for (const n of solid) {
        if (placed.includes(n)) continue;
        const near = n.kind === 'sum' ? n.parts : n.kind === 'prop' ? n.members.filter(m=>placed.includes(m)) : n.kind === 'rel' ? n.about.filter(m=>placed.includes(m)) :
          n.kind === 'ent' ? [...n.related].filter(m=>placed.includes(m)) : n.target ? [n.target] : [];
        const away = n.kind === 'sum' ? 95 : n.kind === 'rel' ? 30 : n.kind === 'ent' ? (near.length === 1 ? 170 : 0) : 105;
        [n.x,n.y] = near.length ? outward(...mean(near),away,n.i) : spot();
        placed.push(n); free.add(n);
      }
      if (fresh) spread(solid,W,H);
      // only a fresh spread may shift individuals; otherwise they stay put and the rest makes room
      const movable = fresh ? free : new Set([...free].filter(n=>n.kind !== 'ind'));
      for (let pass = 0; pass < 90 && movable.size; pass++) {
        let hit = false;
        for (const a of movable) {
          for (const b of solid) {
            if (a === b) continue;
            const wide = isTerm(a) && isTerm(b);
            const mx = (a.w+b.w)/2+(wide ? 96 : 16), my = (a.h+b.h)/2+(wide ? 44 : 14);
            const dx = a.x-b.x, dy = a.y-b.y;
            if (Math.abs(dx) >= mx || Math.abs(dy) >= my) continue;
            hit = true;
            const share = movable.has(b) ? .5 : 1, tie = a.i > b.i ? 1 : -1;
            const px = mx-Math.abs(dx), py = my-Math.abs(dy);
            if (px < py) a.x += (Math.sign(dx) || tie)*px*share; else a.y += (Math.sign(dy) || tie)*py*share;
          }
          a.x = clamp(a.x,a.w/2+6,W-a.w/2-6); a.y = clamp(a.y,a.h/2+6,H-a.h/2-6);
        }
        if (!hit) break;
      }
      for (const n of free) pos.set(n.key,{x:n.x/W,y:n.y/H});
      if (free.size) api.saveLayout(pos,false);
      placeFacts();
    }
    // Spring layout: linked nodes pull together, all nodes push apart. Worked out in a square
    // and then flattened to the stage, so wide stages are used across their width.
    function spread(list,W,H) {
      const pairs = new Map(), at = new Map(list.map((n,i)=>[n,i]));
      // however many facts join two nodes, they pull on each other once
      const link = (a,b,w = 1) => {
        if (a === b || !at.has(a) || !at.has(b)) return;
        const i = Math.min(at.get(a),at.get(b)), j = Math.max(at.get(a),at.get(b)), id = i+','+j;
        pairs.set(id,[i,j,Math.max(w,pairs.get(id)?.[2] || 0)]);
      };
      for (const n of graph.nodes) {
        if (n.kind === 'prop') n.members.forEach(m=>link(n,m));
        else if (n.kind === 'sum') n.parts.forEach(m=>link(n,m,2));
        else if (n.kind === 'rel') n.about.forEach(m=>link(n,m,.4));
        else if (n.kind === 'value' && n.target) link(n,n.target);
        else if (n.kind === 'fact') n.args.forEach((a,i)=>n.args.slice(i+1).forEach(b=>link(a,b,n.args.length > 2 ? .5 : 1)));
      }
      const links = [...pairs.values()];
      const size = W, k = .55*size/Math.sqrt(list.length), lo = 60, hi = size-60;
      const x = list.map(n=>n.x), y = list.map(n=>n.y*W/H);
      let heat = size/8;
      for (let step = 0; step < 260; step++) {
        const fx = x.map(()=>0), fy = x.map(()=>0);
        for (let i = 0; i < x.length; i++) {
          for (let j = i+1; j < x.length; j++) {
            let dx = x[i]-x[j], dy = y[i]-y[j], d = Math.hypot(dx,dy);
            if (d < .01) { dx = Math.cos(i*2.4+j); dy = Math.sin(i*2.4+j); d = 1; }
            const f = k*k/d/d;
            fx[i] += dx*f; fy[i] += dy*f; fx[j] -= dx*f; fy[j] -= dy*f;
          }
          fx[i] += (size/2-x[i])*.25; fy[i] += (size/2-y[i])*.25;
        }
        for (const [i,j,w] of links) {
          const dx = x[i]-x[j], dy = y[i]-y[j], f = Math.hypot(dx,dy)/k*w;
          fx[i] -= dx*f; fy[i] -= dy*f; fx[j] += dx*f; fy[j] += dy*f;
        }
        for (let i = 0; i < x.length; i++) {
          const len = Math.hypot(fx[i],fy[i]) || 1, move = Math.min(len,heat)/len;
          x[i] = clamp(x[i]+fx[i]*move,lo,hi); y[i] = clamp(y[i]+fy[i]*move,lo,hi);
        }
        heat *= .985;
      }
      list.forEach((n,i)=>{ n.x = x[i]; n.y = 34+(y[i]-lo)/(hi-lo)*(H-110); });
    }
    // A fact sits on the arrow it labels unless it has been dragged somewhere else.
    function placeFacts(held) {
      const {nodes,W,H} = graph, pos = positions(), groups = new Map();
      for (const f of nodes) {
        if (f.kind !== 'fact') continue;
        const id = [...new Set(f.args.map(a=>a.i))].sort((a,b)=>a-b).join();
        if (!groups.has(id)) groups.set(id,[]);
        groups.get(id).push(f);
      }
      const taken = nodes.filter(n=>n.kind !== 'fact');
      const covered = f => taken.some(o=>o !== f && Math.abs(o.x-f.x) < (o.w+f.w)/2+4 && Math.abs(o.y-f.y) < (o.h+f.h)/2+4);
      for (const [id,list] of groups) {
        const ends = id.split(',').map(i=>nodes[+i]);
        list.forEach((f,k)=>{
          taken.push(f);
          if (f === held) return;
          const p = pos.get(f.key);
          if (p) { f.x = clamp(p.x*W,20,W-20); f.y = clamp(p.y*H,14,H-14); return; }
          const shift = (k-(list.length-1)/2)*44;
          if (ends.length === 1) {
            const a = ends[0];
            let dx = a.x-W/2, dy = a.y-H/2, len = Math.hypot(dx,dy);
            if (len < 12) { dx = 0; dy = -1; len = 1; }
            dx /= len; dy /= len;
            const d = a.h/2+60;
            f.x = a.x+dx*d-dy*shift; f.y = a.y+dy*d+dx*shift;
          } else if (ends.length === 2) {
            const [a,b] = ends, dx = b.x-a.x, dy = b.y-a.y, len = Math.hypot(dx,dy) || 1;
            f.x = (a.x+b.x)/2-dy/len*shift; f.y = (a.y+b.y)/2+dx/len*shift;
          } else {
            f.x = ends.reduce((s,n)=>s+n.x,0)/ends.length;
            f.y = ends.reduce((s,n)=>s+n.y,0)/ends.length+shift;
          }
          if (ends.length > 1 && covered(f)) {
            const [a,b] = ends, len = Math.hypot(b.x-a.x,b.y-a.y) || 1;
            const vx = -(b.y-a.y)/len, vy = (b.x-a.x)/len, x = f.x, y = f.y;
            for (let step = 1; step <= 10 && covered(f); step++) {
              const d = Math.ceil(step/2)*30*(step%2 ? 1 : -1)*(shift < 0 ? -1 : 1);
              f.x = x+vx*d; f.y = y+vy*d;
            }
            if (covered(f)) { f.x = x; f.y = y; }
          }
          f.x = clamp(f.x,f.w/2+4,W-f.w/2-4); f.y = clamp(f.y,f.h/2+4,H-f.h/2-4);
        });
      }
    }
    function draw() {
      const stage = get('.world-stage');
      if (!stage) return;
      const s = world.symbols.get(mode);
      const instruction = get('.world-instruction');
      const hint = !s ? '' : s.arity === 1 ? 'Click individuals to add or remove them' :
        s.arity === 2 ? (picked.length ? 'Now click the target for '+picked[0] : 'Click the starting individual, then the target') :
        'Click argument '+(picked.length+1)+' of '+s.arity+(picked.length ? ' · so far '+picked.join(', ') : '');
      instruction.innerHTML = s ? `<b>${esc(mode)}</b> <span>${esc(hint)}</span><button data-do="finish">Done</button>` : '';
      instruction.hidden = !s;
      build();
      const {nodes} = graph;
      if (!nodes.length) {
        graph = null;
        if (stage.querySelector('.world-first')) return;
        stage.innerHTML = `<div class="world-start">
          <svg viewBox="0 0 180 78" fill="none" stroke="currentColor" aria-hidden="true">
            <circle cx="29" cy="50" r="19"/><circle cx="151" cy="50" r="19"/>
            <path d="M46 38 Q90 -5 134 38l-2-10m2 10-10-1"/>
            <g fill="currentColor" stroke="none" font-size="18" text-anchor="middle" font-style="italic"><text x="29" y="56">a</text><text x="151" y="56">b</text><text x="90" y="12">R</text></g>
          </svg>
          <h2>Who is in this model?</h2>
          <form class="world-first"><input required aria-label="Individual names" placeholder="kim, lee, sam" autocomplete="off"><button class="accent">Add individuals</button></form>
          ${!model().text.trim() ? '<button data-do="example">Open an example</button><button data-do="event-example">Open an example with events</button>' : ''}
          </div>`;
        return;
      }
      const n = nodes.filter(x=>x.kind === 'ind').length;
      const compact = stage.clientWidth < 550;
      const W = n <= 6 ? Math.max(300,stage.clientWidth) : Math.max(480,stage.clientWidth,Math.ceil(Math.sqrt(n))*180);
      const H = Math.max(340,stage.clientHeight,n <= 6 ? 0 : Math.ceil(n/Math.floor(W/190))*165);
      const need = nodes.filter(x=>x.kind !== 'fact').length*32000, grow = Math.sqrt(Math.max(1,need/(W*H)));
      arrange(W*grow,H*grow,compact);
      // Open the whole map in view. Manual zoom stays put until Fit is chosen again.
      if (fitted) zoom = Math.min(1, (stage.clientWidth-24)/graph.W, (stage.clientHeight-64)/graph.H);
      zoom = Math.max(.1, zoom);
      get('[data-do=reset]').textContent = Math.round(zoom*100)+'%';
      const w = graph.W*zoom, h = graph.H*zoom;
      const oldX = stage.scrollLeft, oldY = stage.scrollTop;
      const focusedNode = document.activeElement?.closest('.world-node');
      const focusedKey = focusedNode?.getAttribute('data-key');
      const short = text => { text = String(text); return text.length > 24 ? text.slice(0,23)+'…' : text; };
      const about = nd => nd.kind === 'ind' ? nd.key+(nd.ghost ? ' · used in facts but not listed in D — select it and choose Edit to add it' :
          (list=>list.length ? ' · '+list.join(', ') : '')(nodes.filter(p=>p.kind === 'prop' && p.members.includes(nd)).map(p=>p.label))) :
        nd.kind === 'sum' ? nd.key+' · plural individual' :
        nd.kind === 'ent' ? nd.key+' · '+nd.sort.name+(list=>list.length ? ' · '+list.join(', ') : '')(nodes.filter(p=>p.kind === 'prop' && p.members.includes(nd)).map(p=>p.label)) :
        nd.kind === 'prop' ? nd.label+' · property · '+nd.members.length+(nd.members.length === 1 ? ' member' : ' members') :
        nd.kind === 'rel' ? nd.label+' · relation · '+(nd.sym.rows.length ? nd.sym.rows.length+(nd.sym.rows.length === 1 ? ' fact' : ' facts')+' — drop an individual on it to add another' : 'no facts yet — drop it on an individual to start one') :
        nd.kind === 'fact' ? nd.key : nd.label+' = '+nd.sym.rhs;
      stage.innerHTML = `<div class="world-space" style="width:${w}px;height:${h}px">
        <div class="world-paper${s ? ' armed' : ''}" style="width:${graph.W}px;height:${graph.H}px;transform:scale(${zoom})">
          <svg class="world-lines" width="${graph.W}" height="${graph.H}"></svg>
          ${nodes.map(nd=>{
            const on = s && isTerm(nd) ? (s.arity === 1 ? s.rows.some(r=>r[0] === nd.key) : picked.includes(nd.key)) : null;
            const text = nd.kind === 'value' && !nd.target ? `${esc(nd.label)} <i>= ${esc(short(nd.sym.rhs))}</i>` : nd.hub ? '' : esc(nd.label);
            return `<button class="world-node k-${nd.kind}${nd.sort ? ' shape-'+nd.sort.shape : ''}${nd.ghost ? ' ghost' : ''}${nd.kind === 'fact' ? (nd.hub ? ' dot' : nd.args.length > 2 ? ' hub' : '') : nd.kind === 'rel' && !nd.sym.rows.length ? ' stock' : ''}${s && nd.sym === s ? ' on' : ''}" data-node="${nd.i}" data-key="${esc(nd.key)}" aria-label="${esc(about(nd))}"
              style="left:${nd.x}px;top:${nd.y}px${nd.color != null ? ';--h:'+nd.color : ''}" ${on != null ? `aria-pressed="${on}"` : ''}
              title="${esc(about(nd))}"><span>${text}</span></button>`;
          }).join('')}
        </div></div>`;
      stage.scrollLeft = oldX; stage.scrollTop = oldY;
      stage.querySelectorAll('.world-node').forEach((el,i)=>{ const nd = nodes[i]; nd.el = el; nd.w = el.offsetWidth; nd.h = el.offsetHeight; });
      hot = null;
      edges(); markSelection();
      if (focusedKey) graph.by.get(focusedKey)?.el.focus({preventScroll:true});
    }
    // The point on a node's outline that faces (tx, ty).
    function rim(n,tx,ty,pad = 2) {
      const dx = tx-n.x, dy = ty-n.y;
      if (!dx && !dy) return [n.x,n.y];
      const a = n.w/2+pad, b = n.h/2+pad;
      const k = Math.min(1,n.sort?.shape === 'diamond' ? 1/(Math.abs(dx)/a+Math.abs(dy)/b) : isRound(n) ? 1/Math.hypot(dx/a,dy/b) : Math.min(a/Math.abs(dx),b/Math.abs(dy)));
      return [n.x+dx*k,n.y+dy*k];
    }
    function edges() {
      const {nodes} = graph, out = [];
      const armed = world.symbols.get(mode);
      const fix = v => Math.round(v*10)/10;
      const at = p => fix(p[0])+' '+fix(p[1]);
      const line = (d,cls = 'ln') => `<path class="${cls}" d="${d}"/>`;
      const tip = (p,dx,dy) => {
        const len = Math.hypot(dx,dy) || 1, ux = dx/len, uy = dy/len;
        return line(`M${at([p[0]-ux*10-uy*4.5,p[1]-uy*10+ux*4.5])}L${at(p)}L${at([p[0]-ux*10+uy*4.5,p[1]-uy*10-ux*4.5])}`,'ln tip');
      };
      const group = (cls,nd,ids,body,extra = '') => out.push(`<g class="e ${cls}${armed && nd.sym === armed ? ' on' : ''}" data-n="${ids.join(' ')}"${nd.color != null ? ` style="--h:${nd.color}"` : ''}${extra}>${body}</g>`);
      const tuple = (nd,ids,body) => {
        if (nd.hub) { body += line(`M${fix(nd.x)} ${fix(nd.y)}L${at(rim(nd.hub,nd.x,nd.y))}`,'ln of'); ids.push(nd.hub.i); }
        group('e-rel',nd,ids,body);
      };
      for (const nd of nodes) {
        if (nd.kind === 'prop') for (const m of nd.members) {
          const d = `M${at(rim(m,nd.x,nd.y))}L${at(rim(nd,m.x,m.y))}`;
          group('e-mem',nd,[m.i,nd.i],line(d)+line(d,'hit'),` data-edge="${m.i},${nd.i}"`);
        } else if (nd.kind === 'sum') {
          for (const m of nd.parts) group('e-part',nd,[m.i,nd.i],line(`M${at(rim(m,nd.x,nd.y))}L${at(rim(nd,m.x,m.y))}`));
        } else if (nd.kind === 'value' && nd.target) {
          const t = nd.target, q = rim(t,nd.x,nd.y,4);
          group('e-val',nd,[nd.i,t.i],line(`M${at(rim(nd,t.x,t.y))}L${at(q)}`)+tip(q,t.x-nd.x,t.y-nd.y));
        } else if (nd.kind === 'fact') {
          const [a,b] = nd.args;
          if (nd.args.length === 2 && a !== b) {
            // one curve from a to b that passes through the label
            let c = [2*nd.x-(a.x+b.x)/2,2*nd.y-(a.y+b.y)/2];
            const p = rim(a,c[0],c[1]), q = rim(b,c[0],c[1],4);
            c = [2*nd.x-(p[0]+q[0])/2,2*nd.y-(p[1]+q[1])/2];
            tuple(nd,[a.i,nd.i,b.i],line(`M${at(p)}Q${at(c)} ${at(q)}`)+tip(q,q[0]-c[0],q[1]-c[1]));
          } else if (nd.args.length === 2) {
            let ux = nd.x-a.x, uy = nd.y-a.y;
            const len = Math.hypot(ux,uy);
            if (len < 1) { ux = 0; uy = -1; } else { ux /= len; uy /= len; }
            const vx = -uy, vy = ux;
            const p = rim(a,nd.x+vx*30,nd.y+vy*30), q = rim(a,nd.x-vx*30,nd.y-vy*30,4);
            const mx = (8*nd.x-p[0]-q[0])/6, my = (8*nd.y-p[1]-q[1])/6;
            const c1 = [mx+vx*46,my+vy*46], c2 = [mx-vx*46,my-vy*46];
            tuple(nd,[a.i,nd.i],line(`M${at(p)}C${at(c1)} ${at(c2)} ${at(q)}`)+tip(q,q[0]-c2[0],q[1]-c2[1]));
          } else {
            // three or more places: numbered spokes
            const seen = new Map();
            const body = nd.args.map((arg,j)=>{
              const q = rim(arg,nd.x,nd.y), again = seen.get(arg) || 0;
              seen.set(arg,again+1);
              const t = .55+again*.16;
              return line(`M${fix(nd.x)} ${fix(nd.y)}L${at(q)}`)+
                `<text class="num" text-anchor="middle" x="${fix(nd.x+(q[0]-nd.x)*t)}" y="${fix(nd.y+(q[1]-nd.y)*t+4)}">${j+1}</text>`;
            }).join('');
            tuple(nd,[...new Set(nd.args.map(x=>x.i)),nd.i],body);
          }
        }
      }
      get('.world-lines').innerHTML = out.join('');
    }
    // Hovering a node brings forward what it is connected to.
    function focus(i) {
      if (hot === i) return;
      hot = i;
      const paper = get('.world-paper');
      if (!paper) return;
      paper.querySelectorAll('.hot').forEach(x=>x.classList.remove('hot'));
      paper.classList.toggle('focus',i != null);
      if (i == null) return;
      const near = new Set([i]);
      paper.querySelectorAll(`.e[data-n~="${i}"]`).forEach(e=>{
        e.classList.add('hot');
        e.dataset.n.split(' ').forEach(x=>near.add(+x));
      });
      near.forEach(x=>graph.nodes[x]?.el.classList.add('hot'));
    }
    // What dropping node a on node b means, if anything.
    function dropAction(a,b) {
      const pair = (x,y) => isTerm(a) && b.kind === y ? [a,b] : a.kind === y && isTerm(b) ? [b,a] : null;
      if (isTerm(a) && isTerm(b)) return () => connect(a.key,b.key);
      let p = pair('term','prop');
      if (p) return () => change(f=>f.toggle(f.symbols.get(p[1].label),[p[0].key]));
      if ((p = pair('term','rel'))) return () => { mode = p[1].label; picked = [p[0].key]; paint(); };
      if (isTerm(a) && b.kind === 'value' && b.target) return () => change(f=>{ const s = f.symbols.get(b.label); s.rhs = a.key; f.save(s); });
      return null;
    }
    function closeAdd() { get('.world-add')?.remove(); }
    function addAt(clientX,clientY,kind = 'person') {
      closeAdd();
      const figure = get('.world-figure'), box = figure.getBoundingClientRect();
      const form = document.createElement('form');
      form.className = 'world-add'; form.dataset.kind = kind;
      const paper = get('.world-paper')?.getBoundingClientRect();
      if (paper && graph) form.at = {x:clamp((clientX-paper.left)/zoom/graph.W,.04,.96),y:clamp((clientY-paper.top)/zoom/graph.H,.05,.95)};
      form.style.left = clamp(clientX-box.left-20,8,Math.max(8,box.width-268))+'px';
      form.style.top = clamp(clientY-box.top-22,8,Math.max(8,box.height-96))+'px';
      form.innerHTML = `<input aria-label="Name" placeholder="${esc(kinds()[kind][1])}" autocomplete="off" spellcheck="false">
        <div class="world-kinds">${Object.entries(kinds()).map(([k,[label]])=>`<button type="button" data-kind="${k}" aria-pressed="${k === kind}">${label}</button>`).join('')}</div>`;
      figure.append(form);
      form.querySelector('input').focus();
    }
    function create(kind,text,at) {
      const f = parse();
      const value = text.match(/^([^\s=(]+)\s*=\s*(.+)$/);
      const call = text.match(/^([^\s(=]+)\s*\((.*)\)\.?$/);
      let key;
      if (kind === 'event' && call) {
        // kiss(kim, lee) as an event: a new event of that kind, with its participants by role
        const who = Logic.splitTop(call[2]);
        if (who.length > 3) throw Error('Give at most three participants here: agent, theme, goal.');
        key = f.frame({types:[call[1]],roles:who.map((x,i)=>[['agent','theme','goal'][i],x])});
      } else if (call) f.facts(text);
      else if (kind === 'value' || value) {
        key = value ? value[1] : text;
        f.check(key); f.save({name:key,arity:0,rows:[],rhs:value ? value[2].trim() : 'true'});
      } else {
        const names = [...new Set(text.split(/[\s,]+/).filter(Boolean))];
        key = names[0];
        if (kind === 'person') f.addPeople(text);
        else if (sortOfKind(kind,f)) f.addMembers(sortOfKind(kind,f),text);
        else names.forEach(name=>{ f.check(name); f.save({name,arity:kind === 'property' ? 1 : 2,rows:[]}); });
      }
      if (key && at) { positions().set(key,at); api.saveLayout(positions(),false); }
      closeAdd();
      if (key) sel = key;
      commit(f,'');
    }

    function paint() {
      if (lastModel !== model()) {
        if (lastModel?.name !== model().name) { mode = ''; zoom = 1; fitted = true; }
        lastModel = model(); picked = []; sel = null;
      }
      const factDraft = lastModel ? get('#quick-fact')?.value || '' : '';
      const offset = get('.world-index')?.scrollTop || 0;
      world = parse(); version = world.text;
      if (!world.symbols.has(mode)) mode = '';
      const errors = Logic.parseModel(version,api.constants()).errors;
      const catalog = (title,kind,filter) => {
        const group = world.all.filter(filter);
        return `<section><header><h3>${title}</h3>${tool(kind,'add','Add '+kind)}</header>
          ${group.map(s=>`<div class="world-item">
            <button data-symbol="${esc(s.name)}" aria-pressed="${mode === s.name}"><span>${esc(s.name)}</span>
              <small>${s.arity ? s.rows.length : esc(s.rhs)}</small></button>
            ${tool('edit','edit','Edit '+s.name)}</div>`).join('')}
          ${group.length ? '' : `<button class="world-empty" data-do="${kind}">Add ${kind}</button>`}</section>`;
      };
      const any = world.people.length || world.others.length || world.all.length;
      root.classList.toggle('empty-world',!any && !missing().length);
      root.innerHTML = `<div class="world-head">
        <button class="world-name" data-do="manage" title="Switch, duplicate or rename models">${esc(model().name)} ${icon('down')}</button>
        ${tool('person','add','Add individual — click, or drag onto the map','Individual')}
        ${tool('event','event','Add event — click, or drag onto the map','Event')}
        ${[...world.sorts.values()].filter(s=>!s.builtin).map(s=>tool('sort:'+s.key,'add','Add '+s.name+' — click, or drag onto the map',cap(s.name))).join('')}
        ${tool('property','property','Add property — click, or drag onto the map','Property')}
        ${tool('relation','connect','Add relation — click, or drag onto the map','Relation')}
        <span class="spacer"></span>
        <button class="world-result" data-do="compare"></button>
        ${tool('compare','compare','Compare models','Compare')}
        <button data-do="calculator" title="Lambda calculator" aria-label="Lambda calculator" class="world-calc">λ</button>
        ${tool('source','code','Model source')}
        ${tool('list','list','Show definitions','Definitions')}
      </div>
      <div class="world-main">
        <aside class="world-index" aria-label="Definitions">
          <div class="world-index-title">Definitions ${tool('list','close','Close definitions')}</div>
          ${catalog('Properties','property',s=>s.arity === 1)}
          ${catalog('Relations','relation',s=>s.arity >= 2)}
          ${catalog('Values','value',s=>!s.arity)}
          <button data-do="sums">Plural individuals ${world.sums ? icon('check'):''}</button>
          <button data-do="sorts" title="Individuals, events, and any sorts of your own: times, worlds, degrees …">Sorts…</button>
          ${missing().length ? '<button data-do="import">Add from lexicon…</button>' : ''}
        </aside>
        <div class="world-figure">
          ${errors.length ? `<button class="world-warning" data-do="source">${esc(errors[0].msg)} · Edit source</button>` : ''}
          <div class="world-instruction"></div>
          <div class="world-stage" tabindex="-1"></div>
          <div class="world-hint" ${any ? '' : 'hidden'}>Drag to move · drop one node on another to link them · double-click empty space to add</div>
          <div class="world-controls" ${any ? '' : 'hidden'}>
            <button data-do="minus" aria-label="Zoom out">−</button><button data-do="reset" title="Reset zoom">${Math.round(zoom*100)}%</button><button data-do="plus" aria-label="Zoom in">+</button>
            ${tool('fit','fit','Fit map to view')}
            ${tool('arrange','arrange','Tidy the map (forget dragged positions)')}
            <button data-do="hubs" class="world-mode" aria-pressed="${hubs}" title="Show each relation as a single node that its arrows are tied to, instead of a label on every arrow">One node per relation</button>
          </div>
        </div>
      </div>
      <form class="world-fact"><label for="quick-fact">Add fact</label><input id="quick-fact" aria-label="Add fact" placeholder="likes(kim, lee)" autocomplete="off" spellcheck="false"><button type="submit">Add</button><button type="button" data-do="paste">Paste facts…</button></form>`;
      get('#quick-fact').value = factDraft;
      get('.world-index').scrollTop = offset;
      updateResult(); draw(); syncDefinitions();
    }
    const actions = {
      person:()=>people(), event:eventSheet, property:()=>define(1), relation:()=>define(2), value:()=>define(0),
      sums, sorts:sortsSheet, manage, compare, calculator, source, paste, import: importLexicon,
      list:()=>{
        const open = root.classList.toggle('show-definitions'); syncDefinitions();
        (open ? get('.world-index [data-do=list]') : get('.world-head [data-do=list]'))?.focus({preventScroll:true});
      },
      example:()=>{api.setModelText(sample);paint();},
      'event-example':()=>{api.setModelText(eventSample);paint();},
      finish:()=>{mode='';picked=[];paint();},
      arrange:()=>{positions().clear();api.saveLayout(positions());fitted=true;paint();},
      fit:()=>{fitted=true;draw();},
      plus:()=>scale(.15),minus:()=>scale(-.15),reset:()=>scale(1-zoom),
      hubs:()=>{ hubs = !hubs; try { localStorage.setItem('arbor.modelHubs',hubs ? '1' : '0'); } catch { /* private mode */ } paint(); },
      'edit-selected':()=>{ const n = typeof sel === 'string' && graph?.by.get(sel); if (n) edit(n); },
      'delete-selected':removeSelected
    };
    function scale(delta) {
      const stage = get('.world-stage'), oldZoom = zoom;
      const x = (stage.scrollLeft+stage.clientWidth/2)/oldZoom, y = (stage.scrollTop+stage.clientHeight/2)/oldZoom;
      fitted = false;
      zoom = Math.min(2, Math.max(.4,zoom+delta));
      get('[data-do=reset]').textContent = Math.round(zoom*100)+'%';
      draw();
      stage.scrollLeft = x*zoom-stage.clientWidth/2;
      stage.scrollTop = y*zoom-stage.clientHeight/2;
    }
    function syncDefinitions() {
      get('.world-head [data-do=list]')?.setAttribute('aria-expanded', String(root.classList.contains('show-definitions')));
    }
    root.onsubmit = e => {
      e.preventDefault();
      const form = e.target, input = form.querySelector('input');
      if (!input.value.trim()) return;
      try {
        if (form.classList.contains('world-add')) return create(form.dataset.kind,input.value.trim(),form.at);
        const start = form.classList.contains('world-first');
        change(f=>start ? f.addPeople(input.value) : f.facts(input.value),'');
        get('#quick-fact').value = ''; get('#quick-fact').focus();
      } catch (err) {
        input.setCustomValidity(err.message); input.reportValidity(); input.oninput = ()=>input.setCustomValidity('');
      }
    };
    root.onclick = e => {
      if (skipClick) return;
      const kind = e.target.closest('[data-kind]');
      if (kind) {
        const form = kind.closest('.world-add'), input = form.querySelector('input');
        form.dataset.kind = kind.dataset.kind;
        form.querySelectorAll('[data-kind]').forEach(k=>k.setAttribute('aria-pressed',k === kind));
        input.placeholder = kinds()[kind.dataset.kind][1]; input.focus();
        return;
      }
      if (!e.target.closest('.world-add')) closeAdd();
      const b = e.target.closest('[data-do],[data-node],[data-symbol],[data-edge]');
      if (!b) {
        if (sel && e.target.closest('.world-stage')) select(null);
        return;
      }
      const {do:op, node, symbol, edge} = b.dataset;
      if (op === 'list') return actions.list();
      root.classList.remove('show-definitions');
      if (node != null) {
        if (b.dataset.moved) { delete b.dataset.moved; return; }
        const n = graph.nodes[+node];
        if (world.symbols.has(mode) && isTerm(n)) {
          choose(n.key);
          get(`[data-node="${node}"]`)?.focus({preventScroll:true});
        } else if (sel === n.key) edit(n);
        else select(n.key);
      } else if (edge) {
        const [t,p] = edge.split(',').map(i=>graph.nodes[+i]);
        select({prop:p.label,term:t.key});
      } else if (op === 'edit') {
        const s = world.symbols.get(b.parentElement.querySelector('[data-symbol]').dataset.symbol);
        define(s.arity,s);
      } else if (symbol) activate(world.symbols.get(symbol));
      else if (op?.startsWith('sort:')) members(world.sorts.get(op.slice(5)));
      else actions[op]?.();
    };
    root.ondblclick = e => {
      if (!e.target.closest('.world-stage') || e.target.closest('.world-node,.world-bar,.world-start,[data-edge]')) return;
      addAt(e.clientX,e.clientY);
    };
    root.onmouseover = e => { if (!dragging && graph) { const b = e.target.closest?.('.world-node'); focus(b ? +b.dataset.node : null); } };
    root.onmouseleave = () => { if (!dragging) focus(null); };
    // Drag a toolbar button onto the map to create that kind of node where it lands.
    function fromToolbar(button,e) {
      let ghost = null, last = e;
      button.setPointerCapture(e.pointerId);
      button.onpointermove = ev => {
        last = ev;
        if (!ghost && Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY) < 6) return;
        if (!ghost) {
          ghost = document.createElement('div');
          ghost.className = 'world-ghost'; ghost.textContent = button.textContent.trim();
          document.body.append(ghost);
        }
        ghost.style.left = ev.clientX+'px'; ghost.style.top = ev.clientY+'px';
      };
      button.onlostpointercapture = () => {
        button.onpointermove = button.onlostpointercapture = null;
        if (!ghost) return;
        ghost.remove();
        skipClick = true; setTimeout(()=>{ skipClick = false; });
        const box = get('.world-stage').getBoundingClientRect();
        if (last.clientX >= box.left && last.clientX <= box.right && last.clientY >= box.top && last.clientY <= box.bottom) addAt(last.clientX,last.clientY,button.dataset.do);
      };
    }
    root.onpointerdown = e => {
      if (e.button !== 0) return;
      const button = e.target.closest('.world-head :is([data-do=person],[data-do=event],[data-do^="sort:"],[data-do=property],[data-do=relation])');
      if (button) return fromToolbar(button,e);
      const b = e.target.closest('[data-node]');
      if (!b) return;
      delete b.dataset.moved;
      const node = graph.nodes[+b.dataset.node], x = node.x, y = node.y;
      let target = null;
      b.setPointerCapture(e.pointerId);
      b.onpointermove = ev => {
        const dx = ev.clientX-e.clientX, dy = ev.clientY-e.clientY;
        if (!b.dataset.moved && Math.hypot(dx,dy) < 5) return;
        if (!b.dataset.moved) {
          b.dataset.moved = 'true'; focus(null); dragging = true;
          b.classList.add('dragging'); get('.world-bar')?.remove(); closeAdd();
        }
        node.x = clamp(x+dx/zoom,node.w/2+4,graph.W-node.w/2-4);
        node.y = clamp(y+dy/zoom,node.h/2+4,graph.H-node.h/2-4);
        placeFacts(node);
        for (const n of graph.nodes) if (n === node || n.kind === 'fact') { n.el.style.left = n.x+'px'; n.el.style.top = n.y+'px'; }
        const over = graph.nodes.find(o=>o !== node && Math.abs(o.x-node.x) < o.w/2+8 && Math.abs(o.y-node.y) < o.h/2+8 && dropAction(node,o)) || null;
        if (over !== target) { target?.el.classList.remove('drop'); over?.el.classList.add('drop'); target = over; }
        edges();
      };
      b.onlostpointercapture = () => {
        b.onpointermove = b.onlostpointercapture = null;
        dragging = false; b.classList.remove('dragging');
        if (!b.dataset.moved || !root.contains(b)) return;
        if (target) {
          node.x = x; node.y = y;
          const act = dropAction(node,target);
          draw(); act();
          return;
        }
        positions().set(node.key,{x:node.x/graph.W,y:node.y/graph.H});
        api.saveLayout(positions()); draw();
      };
    };
    root.onkeydown = e => {
      if (e.key === 'Escape' && root.classList.contains('show-definitions')) {
        e.preventDefault(); e.stopPropagation(); actions.list(); return;
      }
      if (e.target.matches('input,textarea')) {
        if (e.key === 'Escape' && e.target.closest('.world-add')) { e.stopPropagation(); closeAdd(); }
        return;
      }
      if (e.key === 'Escape') {
        if (root.classList.contains('show-definitions')) root.classList.remove('show-definitions');
        else if (picked.length) { picked = []; draw(); }
        else if (mode) actions.finish();
        else if (sel) select(null);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && sel) {
        e.preventDefault(); e.stopPropagation(); removeSelected();
      }
    };
    new ResizeObserver(()=>{ if (!root.hidden && world && get('.world-stage')) draw(); }).observe(root);
    return {
      show:paint, calculator,
      reset() { mode = ''; picked = []; sel = null; layout = new WeakMap(); lastModel = null; zoom = 1; fitted = true; },
      refresh() {
        if (lastModel !== model() || version !== model().text) paint(); else updateResult();
      },
      commands() {
        const cmd = (t,run)=>({grp:'Model',t,run});
        return [cmd('Add individuals',actions.person),cmd('Add event',actions.event),cmd('Sorts: individuals, events, and your own',sortsSheet),
          ...[...world.sorts.values()].filter(s=>!s.builtin).map(s=>cmd('Add '+s.name+'s',()=>members(s))),cmd('Add property',actions.property),cmd('Add relation',actions.relation),
          cmd('Add value',actions.value),cmd('Compare models',compare),cmd('Manage models',manage),
          cmd('New model',()=>{api.addModel(false);paint();}),cmd('Duplicate model',()=>{api.addModel(true);paint();}),
          cmd('Paste facts',paste),cmd('Edit model source',source),cmd('Lambda calculator',calculator),
          cmd('Tidy the map',actions.arrange),cmd('Relations: one node each / a label on every arrow',actions.hubs),
          ...api.models().map((m,i)=>cmd('Switch to '+m.name,()=>{api.setActive(i);paint();})),
          ...world.all.map(s=>cmd('Edit '+s.name,()=>define(s.arity,s)))];
      }
    };
  }
  return { mount };
})();
