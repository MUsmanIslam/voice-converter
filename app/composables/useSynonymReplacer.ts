import { createSynonymReplacer, type Thesaurus } from '~/utils/synonyms'

type Replacer = ReturnType<typeof createSynonymReplacer>

let loading: Promise<Replacer> | undefined
let loadingDocument: Promise<Replacer> | undefined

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

  /** A short, strict list for Word files: only synonyms that are safe in almost any sentence. */
  const loadForDocuments = () => {
    loadingDocument ??= import('~/data/document-synonyms.json')
      .then((m) => createSynonymReplacer(m.default as Thesaurus))
      .catch((err) => {
        loadingDocument = undefined
        throw err
      })
    return loadingDocument
  }
  return { load, loadForDocuments }
}
