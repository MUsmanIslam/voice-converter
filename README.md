# Active ⇄ Passive Voice Converter

A small Nuxt app. Paste a simple English sentence and turn it into passive voice, or back into active voice.

It is rule-based (no AI, no server): it finds the subject, verb and object, then rebuilds the sentence.
It handles simple present, past, continuous, perfect and modal tenses ("will", "can", "should"…), negatives,
pronouns (he → him), and common irregular verbs. Long or complex sentences may come out wrong.

## Synonyms

"Replace with synonyms" swaps words for synonyms that fit the sentence, keeping tense, plurals, capitals and a/an.
Tap a highlighted word to try the next synonym. The dictionary (`app/data/thesaurus.json`) loads on first use.

Word files use a shorter, stricter list (`app/data/document-synonyms.json`). Headings, quotes, citations, the reference
list and words used often in the file are left alone.

- Logic: `app/utils/synonyms.ts`. Composable: `app/composables/useSynonymReplacer.ts`.
- `vt` in the overrides means "only when an object follows": "eats an apple", not "time to eat".
- To change a word's synonyms, edit `scripts/thesaurus/overrides.json`, then run
  `cd scripts/thesaurus && npm install && npm run build`. An empty string means "never replace".

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # quick check of sample sentences (Node 22+)
```

## Build

```bash
npm run generate   # static site in .output/public
```

The converter logic is in `app/utils/voice.ts`.
