# Language interpreter dependencies

- Compromise 14.21.0, Spencer Mountain and contributors, MIT: [upstream](https://github.com/spencermountain/compromise), [licence](licenses/compromise-MIT.txt). Runtime uses `compromise/two` lexical and initial contextual POS passes. Development generation uses its conjugator.
- Mnemonist 0.40.8, Guillaume Plique and contributors, MIT: [upstream](https://github.com/yomguithereal/mnemonist), [licence](licenses/mnemonist-MIT.txt). Its SymSpell implementation uses our authored room vocabulary; no bundled external frequency dictionary is loaded.
- Open English WordNet, the Open English WordNet team, CC BY 4.0: [upstream](https://github.com/globalwordnet/english-wordnet), [licence](licenses/open-english-wordnet.txt). Derived from Princeton WordNet; [underlying notices](licenses/princeton-wordnet.txt). Source revision `9b6aca775ae10ad3d2dc9956e8ad42a4ce1e076b`. We selected 15 senses, added explicitly marked game vocabulary and generated inflections. The selection and source sense IDs are in `tools/evaluation/wordnet-selection.json`; the compact derivative is `src/shared/evaluation/roomLexicon.ts`. This is a modified subset, not the entire database.

Reproduce the lexical derivative with Node 24: `node tools/generate-room-lexicon.mjs`. Runtime dependencies and their transitive packages retain their upstream licence files in installed distributions. The rejected SymSpell implementations and NLP.js are not application dependencies.

Bundled transitive utility notices are retained for [efrt](licenses/efrt-MIT.txt), [suffix-thumb](licenses/suffix-thumb-MIT.txt), and [obliterator](licenses/obliterator-MIT.txt), all MIT. Installed package-lock versions pin their resolved distributions.
