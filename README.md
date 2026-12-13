# Treditor — syntax & semantics workbench

A drag-and-drop editor for syntactic trees, typed λ-calculus semantics, transformations and derivations. Every part of a theory is plain, editable text, so it works for Heim & Kratzer semantics, X-bar theory, Minimalism, 1957-style transformational grammar, logic, arithmetic, or a theory you write yourself.

## Run / host

It's a static site with no build step and no dependencies.

```sh
python3 -m http.server 8000      # then open http://localhost:8000
```

To host it, upload the folder to any static host (GitHub Pages, Netlify, Cloudflare Pages, S3). You can also open `index.html` directly from disk.

## What it does

Treditor's main job is to get a tree you already have in mind onto the screen faster than typing out the brackets. Everything else is optional.

Treditor opens an editable example on your first visit and restores your workspace after that. Choose **New tree** to start from scratch. On an empty canvas, type a label, choose one in the left panel, or click **Add root**. For bottom-up work, open **From a sentence** in the left panel. You can paste brackets or LaTeX in the field at the bottom and use its copy button to copy the current bracket notation.

Switch between **Tree**, **Theory** and **Model** in the header. Each editor has navigation on the left, a work area in the centre and details on the right. Use the buttons at either end of the toolbar to toggle the panels. On small screens, press Escape or tap outside a panel to close it. In Tree, click a label in the outline to edit that node.

- **Typing top-down:** type a label, press `Tab` to add a daughter, `Shift+Tab` to go back up and add a sister, and `Enter` to finish.
- **Templates:** after typing a label such as `VP`, press `↓` and pick a structure (an X-bar phrase, head + complement, coordination, a triangle…). The skeleton appears, and `Tab` jumps from one empty slot to the next. Skipped slots disappear, and a slot can be expanded with another template. Templates are part of the theory: one line each (`Name: $XP => [$XP _ [$X' [$X _] _]]`), so you can write your own for structures you draw often.
- **Direct editing:** clicking a node opens a toolbar (add a daughter, sister or mother, triangle, arrow, delete). Right-click (or long-press on touch) opens a menu with every action. Drag a node onto another node's middle to make it a daughter, onto a side to make it a sister, or onto the top edge to adjoin it.
- **Syntax notation:** subscripts and superscripts (`DP_i`, `X^max`), primes or bars (X′ / X̄), features, triangles, unpronounced or struck-out copies, dashed branches, colours, boxes and circles, notes or glosses under labels, coindexing, and labelled arrows. Traces such as `t_i` link to their antecedent automatically.
- **Drag to rearrange / Drag to transform:** rearranging just moves nodes. Transforming is syntactic movement, and leaves behind a trace, an unpronounced copy, nothing, or a custom placeholder. You can configure the trace and placeholder labels and the index style (1, 2, 3 by default / i, j, k / none). Chains are numbered in cyclic order: the movement that happens lowest in the tree, and so earliest in a bottom-up derivation, gets 1, whatever order you dragged in. A phrase that moves successive-cyclically keeps one index. You can turn this off in Options, or renumber on demand with `Ctrl+K` → “Renumber movement chains”. Hold Shift while dragging to use the other mode.
- **Arrows:** each arrow is routed in its own lane so nested movements don't overlap. You can reshape any arrow by dragging its handles (depth and both ends) or nudging it with the keyboard. Arrows can be squared or curved.
- **Bracket notation:** the bracket bar stays in sync with the tree in both directions and pairs brackets automatically.
- **Bottom-up:** type the words of a sentence, select some of them with a box and type a label to group them.
- **Output:** PNG, SVG, LaTeX (`forest` with arrows and styles, or `qtree`), bracket text, and share links.

- **Drop targets:** drop on a node's middle to make a daughter, on either side to make a sister, or on its top edge to adjoin. Dropping in the gap between two daughters inserts a daughter there, and dropping on a branch line creates an intervening node (for adjuncts) and opens its label for naming.
- **Manual positioning:** ⌘/Ctrl+drag or Ctrl+Alt+arrows nudges a node. It resists small movements, keeps its whole subtree clear of its sisters, and snaps back if its mother or sisters change.

### Editor conveniences

- **Status bar:** a clickable path from the root to the selected node, plus node and issue counts. Click the issue count to step through the problems.
- **Zoom:** use the controls at the lower right. Click the percentage to return to 100% or the corners icon to fit the tree.
- **Menus:** File, Features, Help and Export are in the header. The sliders button opens Options for display, layout, movement and editing. Press Escape to close a menu.
- **Saving:** Treditor saves your workspace in the browser. Use File → Save file for a portable copy that includes the tree, theory, enabled features and derivation steps.
- **Node toolbar:** drawn icons for daughter left/right, sister left/right, mother, rename, triangle, arrow, more and delete.
- **Template suggestions:** shown as mini trees, both in the suggestion popup and in the theory editor.

### Restructuring & import

- **Ctrl+↓** inserts a layer below a node; the new node takes all its daughters.
- **Ctrl+Shift+↑** inserts a projection above a node, with a head: type `VP`, Tab (V is pre-filled), Tab, then the word. For example, *have*'s VP goes in as one command.
- **Find & replace (Ctrl+F)** works over labels and/or words, with case, whole-label and regex options (`$1` in the replacement). Matches are highlighted; you can step through them, select them all, replace one, or replace all.
- **Relabel many:** right-click → "Select all with this label", then **F2** relabels every selected node at once.
- **The bracket bar follows the selection:** the selected node's brackets are highlighted, and clicking inside the brackets selects that node.
- **LaTeX import:** paste `forest`, `qtree` or `tikz-qtree` code onto the canvas or into the bracket bar, or use File → Import LaTeX…. It brings over subscripts, bars, triangles, `\sout`, edge labels and `name=` + `\draw` arrows.

### Theory & model editors

Use Ctrl+1, Ctrl+2 or Ctrl+3 to switch editors. The Edit buttons beside Labels, Templates and Lexicon open their tables in Theory.

- **Theory:** every part of the theory is shown as what it is and edited in place — no forms.
  - **Left:** the labels palette (and, when those features are on, semantic types and transformation pattern pieces). Drag them anywhere: into a rule, onto a word, onto a template node. Type in “+ label” to add labels; double-click one to rename it, which also renames it in rules, the lexicon, templates and transformations (one undo step).
  - **Templates** are little trees. Click a node and type to relabel it; Tab adds a daughter, Shift+Tab a sister, Delete removes, arrow keys move. Drop a label on a node to relabel it, or on its “+” to add a daughter. Drop a label on “New template” to start one.
  - **Lexicon:** words grouped by category; words that share a line share a type and meaning (shown as a badge). Drag a word to another category or onto another group; drop a label on a word to recategorize it, a type on a badge to retype the group. Type in “+ N” to add words. In the inspector, “Give *cat* its own” splits a word off to give it its own meaning; the λ-term is type-checked as you type.
  - **Phrase structure:** each rule is a row of category chips. Drag labels into a position, drag chips between rules, click a chip and press `?` (optional), `*` (any number), `+` (one or more) or `1`. “+ or” adds an alternative; drop a label on “New rule” to start one.
  - **Composition** rules are drawn as local trees (result over daughters); drop a type on a daughter. **Variables** are grouped by type; drag a letter to another type.
  - **Transformations** are pattern ⇒ result trees; drop pattern pieces (`?a`, `?a*`, `$X`, `·`, `⟨?a⟩`) on nodes. Renaming a variable renames it on both sides.
  - **Type hierarchy** is an outline: drag a type onto another to make it a subtype (Shift adds a second supertype). The inspector edits its constraint as an AVM next to everything it inherits.
  - **HPSG lexicon** groups entries by lexical type; drag one to another type. Shorthands, irregular forms, default feature structures and lexical rules are rows you click to edit.
  - Click anything to edit it in the inspector on the right. Delete removes the selection (or drag it to the bin), ⌘D duplicates, Alt+↑↓ reorders, ⌘Z undoes. Problems are outlined in red; the issues count in the title jumps through them. Every section has a **Text** switch to edit its source directly.
- **Models:** the model is one map, and everything in it is a node you can drag.
  - Individuals are circles, plural individuals (`kim⊕lee`) double circles, properties coloured pills joined to their members, values boxes (a value that names an individual points at it).
  - **Events** are squared-off nodes, declared as `E = {e1, e2}` and kept apart from the individuals in `D`. An event's kind is a property (`knock = {e1}`), its participants hang off it by role (`agent = {(e1, kim)}`), and events relate to each other (`precedes`, `part_of`, `causes`). Use **Event** for a form with kind, participants by role, "part of" and "happens after"; or pick Event when adding in place and type `kiss(kim, lee)` to get a new event with its agent and theme. Dropping an individual on an event offers the roles; dropping an event on an event offers the ordering relations. In formulas, a variable typed `v`, or named `e`, `e'`, `e1` … when the model has events, ranges over events only, and other variables over individuals only: `∃e. knock(e) ∧ agent(e, kim)`.
  - **Sorts of your own.** Individuals (`D`, type `e`) and events (`E`, type `v`) are built in. **Sorts…** in the left panel declares more — times, worlds, degrees, situations — each with its own domain letter, type, variable letters, shape on the map (diamond, hexagon, square, circle) and, optionally, sums. In the source this is `@sort T : i time vars=t shape=diamond`, followed by `T = {t1, t2}`; add `sums` to close the sort under `⊕`, and restate `@sort E : v event sums` to give events a part-whole structure. Each sort gets a toolbar button and an entry when adding in place, and a new name such as `t3` in a fact joins the sort whose variable letter it starts with. A variable ranges over the sort whose type it has — written on the binder (`∃k:i.`), or given by the theory's variable types — or, failing that, whose variable letter it uses; everything else ranges over the individuals. A new model starts with the same sorts and members.
  - Relations have two views, switched with **One node per relation**: a label on every arrow, or a single node per relation with each arrow tied to it by a dotted line. Relations of three or more places use numbered spokes.
  - Drop an individual on a property to add or remove it; drop one individual on another to relate them; drop an individual on a relation node, then click the other arguments.
  - Double-click empty space, or drag Individual / Property / Relation from the toolbar, to create a node where you want it. You can also type a whole fact there, such as `likes(kim, lee)` or `rain = true`.
  - Click a node or a membership line to select it (Edit and Delete appear; the Delete key works too); click a selected node again to edit it. Hovering a node brings forward what it is connected to.
  - Nodes stay where they are put; new ones take free space. **Tidy** lays the whole map out again.
  - Add, duplicate and rename models from the model name. Paste facts as `pred: a, b` / `rel(a, b)` / a 0-1 table, or edit the source text.
  - A table compares each sentence and formula across models.

Tree, Theory and Model have separate undo histories. Use Ctrl+Z or the header undo button. The plain-text editors under Theory → Settings stay in sync. Model is always available. Enable Semantics to evaluate sentences from the tree. Export the theory as JSON or the active model as text from the Export menu.

### Opt-in features (Features menu)

- **Semantics:** typed λ-terms, composition rules, β-reduction step by step, evaluation in a model. Models are built as a drag-and-drop map in which individuals, properties, relations and values are all nodes, and it can add anything the lexicon uses that the model is missing. Mereology for plurals and mass terms: sums `a⊕b`, part-of `⊑`, `σ`, `atom`, `star`, and cumulative predicates.
- **Default AVMs for labels (HPSG):** a Label → feature-structure table, with textbook defaults for S, VP, NP and so on. A label's default is applied only when you ask: from the node, the right-click menu, `Ctrl+K`, or "Defaults → empty nodes". `NP_i` also gets `SEM|INDEX i`.
- **HPSG toolkit** (shown only when the theory is an HPSG theory; AVMs alone don't turn it on):
  - A typed feature structure engine: type hierarchy with multiple inheritance, inherited constraints, unification, structure sharing across the whole tree, lists with `⊕`, defaults `/`, optional `( )` list members, and `list(type)`.
  - A TDL-like grammar format (`type := super & [ … ].`), with aliases and abbreviations.
  - A lexicon, and lexical rules: inflectional (lexeme → word), derivational and post-inflectional, with English morphology and irregular forms.
  - Grammar rules written as `rule` types with `ARGS`, plus optional built-in schemata. The principles (Head Feature, Valence, Semantic Inheritance and Compositionality, GAP, PHON) can be switched on or off.
  - Optional principles from Sag, Wasow & Bender ch. 9: the Case Constraint, the Binding Theory (Principles A and B), the Anaphoric Agreement Principle, coordination that shares only FORM and VAL, no Head-Only rule (a lone head is a Head-Complement phrase that takes all its complements), and total well-typedness (every structure must resolve to a leaf type).
  - An initial symbol: `@root [ … ]` states what the root of a complete tree must satisfy.
  - Type warnings: undeclared types, features used where they don't belong (with the path they probably meant), and features added at the wrong level.
- **Preset: HPSG — Sag, Wasow & Bender ch. 9 grammar.** The grammar summarized in §9.2 of *Syntactic Theory* (2nd ed.): the type hierarchy and constraints, abbreviations, grammar rules (with the Imperative Rule), the ten lexical rules and the basic lexicon. Its examples include the ungrammatical ones each principle rules out.
- **Preset: HPSG — Sag, Wasow & Bender Appendix A grammar.** The full grammar of Appendix A (Chapters 3–15): GAP and STOP-GAP with the Head-Filler Rule and the GAP Principle, list subtraction (`⊖`) in the word type, all 17 lexical rules including the post-inflectional ones (Extraposition, ADV<sub>pol</sub>-Addition, Inversion, Contraction, Subject Extraction), auxiliaries, raising and control verbs, idioms (*keep tabs on*, *take advantage of*), expletives, and the Bare NP Rule from Chapter 8, Problem 2B. Words get one reading per complement that can be left as a gap; Build tries the plain readings first.
  - **Build tree** lexicalizes the words, trying their ambiguous analyses, then builds every phrase and reports the node and feature path where it fails.
  - AVMs can be viewed **as written**, **textbook** (expanded, then trimmed to the informative parts) or **fully specified**. Click a feature to fold it, or set features to always fold or hide.
  - A type-hierarchy browser shows each type's own and inherited constraints.
- **Feature structures (AVMs):** typed AVMs on nodes, with structure-sharing tags (each in its own colour), lists, sets and paths, plus branch labels (H, C, S…). Edit them by pointing rather than typing: click a value or a type and pick from what the type signature allows there (the subtypes the feature expects), or a shape (matrix, list, set), or a tag to share with; the same box takes any value in the text syntax. “+CASE” under a matrix adds a feature its type allows (“fill all” adds every one). Drag a value onto another to structure-share them (hold Alt to copy instead); drag a feature or list item to move it. Keys: arrows move, Enter or typing opens the picker, Delete clears, `[` `<` `{` make a matrix, list or set, `#` tags, Alt+↑↓ moves a row. In the Theory view you can drag a type from the hierarchy straight into a feature structure. The compact text syntax is always there too. A type signature suggests each type's features. There is an HPSG preset, and LaTeX export uses `langsci-avm`.
- **Grammar & lexicon:** check trees against phrase-structure rules and parse sentences. Each theory comes with its own starter lexicon (theory-neutral, Heim & Kratzer, X-bar, Minimalism, Transformational Grammar); click or drag a word from the left panel to insert it under its category, and use the panel's **edit** link to change the word list.
- **Transformations:** tree-rewriting rules, applied one at a time or until no rule matches.
- **Derivation timeline:** record the steps of a derivation and play them back as an animation.

## Files

- `js/logic.js`: types, λ-terms, inference, reduction, models
- `js/tree.js`: bracket notation, grammar, parser, rewriting, LaTeX
- `js/semantics.js`: theory compiler and composition engine
- `js/theories.js`: built-in theories and lessons
- `js/app.js`: UI
