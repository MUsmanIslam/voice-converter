import { createSynonymReplacer, type Thesaurus } from '~/utils/synonyms'

let loading: Promise<ReturnType<typeof createSynonymReplacer>> | undefined

/**
 * The synonym dictionary is downloaded the first time it is needed, then kept.
 *
 *   const { load } = useSynonymReplacer()
 *   const { replaceSynonyms } = await load()
 *   replaceSynonyms('She is happy.') // "She is glad."
 */
export const useSynonymReplacer = () => {
  const load = () => {
    loading ??= import('~/data/thesaurus.json')
      .then((m) => createSynonymReplacer(m.default as Thesaurus))
      .catch((err) => {
        loading = undefined // let the next click try again
        throw err
      })
    return loading
  }
  return { load }
}
