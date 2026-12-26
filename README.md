# Active ⇄ Passive Voice Converter

A small Nuxt app. Paste a simple English sentence and turn it into passive voice, or back into active voice.

It is rule-based (no AI, no server): it finds the subject, verb and object, then rebuilds the sentence.
It handles simple present, past, continuous, perfect and modal tenses ("will", "can", "should"…), negatives,
pronouns (he → him), and common irregular verbs. Long or complex sentences may come out wrong.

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
