# Later — not started yet

1. **Licensing checker (HPSG first).** *Mostly done.* **Build tree** unifies each local tree with the grammar rules (user `rule` types or the built-in schemata) and principles. It also unifies with any description already written on a node, and reports the node and feature path that fail. Still to do: say *which principle* failed, not just where; check hand-written trees without rewriting their AVMs; parse a sentence into all licensed trees (chart parsing). Original scope:
   - unify each local tree against the theory's phrase types and schemata (Head-Complement, Head-Specifier, Head-Adjunct…);
   - enforce principles (Head Feature Principle, Valence Principle, Semantic Inheritance/Compositionality);
   - check lexical entries and the type signature (appropriateness, well-typedness);
   - resolve structure sharing across the tree;
   - report the exact node, feature path and principle that fails.

2. ~~Theory and model editors as intuitive as the tree editor~~ — **done.** Header switch Tree | Theory | Model (Ctrl+1/2/3):
   - **Rows editors** with live checks for labels, templates, PS rules, lexicon, composition rules, variable conventions, transformations, shorthands and irregular forms. Keys: Enter, ↑↓, Alt+↑↓, ⌘D, drag to reorder.
   - **Draggable type hierarchy** with rename-everywhere and AVM-edited constraints.
   - **HPSG lexicon table** with inline AVMs.
   - **Lexical rules** as INPUT ⇒ OUTPUT cards that list the entries they apply to.
   - **Models:** several models, a keyboard-navigable grid, bulk paste of facts, and a comparison table across models.
   Possible follow-ups: undo inside the theory editor (it currently relies on per-field input undo); mini tree previews for templates; side-by-side model diff.

3. ~~Git + GitHub publishing~~ — **done.** One local script commits the app, creates the GitHub repo, pushes it and turns on GitHub Pages. It publishes only the app's own files and checks authorship on every commit.

4. ~~Theory and Model editors as easy as the tree editor (second pass)~~ — **done.**
   - `Ctrl+K` works in both views: go to a section, add a row/word/rule, every "+" action of the current section, jump to a problem, new/duplicate/rename/switch models, add individuals, predicates, relations or a formula.
   - Problems in the theory are listed as links: clicking one opens the right section, focuses the faulty row and flashes it.
   - Long entries wrap instead of being cut off; the row being edited is highlighted.
   - Empty fields say what they mean (an empty λ-term shows the constant it stands for) instead of showing fake example values.
   - Autocomplete for categories and semantic types.
   - The tree inspector is hidden in these views, so the editors (and the type hierarchy) get the full width.
   - ↑/↓ moves between sections in the side list; after the palette closes, focus goes back to where you were.
   Possible follow-ups: drag-and-drop between sections (e.g. a word from the lexicon onto a tree); a live "try a sentence" box next to the lexicon.

5. **Semantics the models cannot express yet** (noted 2026-12-13, after user-declared sorts were added):
   - **Functions in the model**: constants that return an entity, e.g. `τ(e)` (an event's run time) or `father_of(x)`. Today a constant is only a value or a set of tuples.
   - **Cardinality / generalized quantifiers**: "most", "exactly three", "more than half" need a count operator (`|{x : P(x)}|`) or built-in determiners.
   - **World-relative denotations**: worlds can exist as a sort, but a predicate's extension only varies by world if the world is written as an argument. Needs intensional types (`<s,…>`), `^`/`ˇ`, and per-world extensions in the model editor.
   - **Dynamic semantics**: DRT / file change / DPL — discourse referents and assignment update. A different evaluation model; a project of its own.
   - Also: sort-typed lexical entries composing up a tree is untested, and the theory presets list only `e t` (H&K: `e t s v n`) as base types.
