import { toPassive, toActive } from '../app/utils/voice.ts'
const p = [
  'The cat chased the mouse.', 'She writes a letter.', 'They play football every day.', 'John eats an apple.',
  'I love you.', 'He gave me a book.', 'The boys are painting the wall.', 'We have finished the work.',
  'She will sing a song.', 'Ali can solve this problem.', 'The teacher punished the students.',
  'Mary does not like tea.', 'The chef was cooking dinner.', 'My mother cooks food in the kitchen.',
  'They built a house last year.', 'She sleeps.', 'The dog bit him.', 'You should read the book.', 'He carries the bag.',
  'The police arrested the thief yesterday.', 'Sara and Ali cleaned the room.',
  'Cerdita is B2B model that uses LLMs to pay credits to the publishers',
  'She cooked dinner and he washed the dishes.', 'The boy who stole the bike broke the window.',
  'The cat chased the mouse that ate the cheese.', 'Google is a company that builds search engines.',
  'He is a writer who wrote many books.', 'You must finish the report by Friday.', 'They had completed the project.',
  'The company rewards publishers with credits.', 'The startup funded three new projects.',
  'She will have finished the work.', 'The manager approved the budget but the team rejected the plan.',
  'Students must submit the forms.', 'The robot was assembling the cars.',
]
let fails = 0
for (const s of p) { const r = toPassive(s); if (!r.ok) fails++; console.log('P |', s, '=>', r.text, r.ok ? '' : '(' + (r as any).reason + ')') }
const a = [
  'The mouse was chased by the cat.', 'A letter is written by her.', 'The wall is being painted by the boys.',
  'The work has been finished by us.', 'A song will be sung by her.', 'I was given a book by him.',
  'The thief was arrested by the police yesterday.', 'Tea is not liked by Mary.', 'The window was broken.',
  'Football is played by them every day.', 'The students were punished by the teacher.',
  'Cerdita is a B2B model in which LLMs are used to pay credits to the publishers.',
  'Dinner was cooked by her and the dishes were washed by him.', 'The report must be finished by you.',
  'He is a writer by whom many books were written.', 'The window was broken by the boy who stole the bike.',
  'The forms should be submitted by the students.', 'Publishers are rewarded with credits by the company.',
  'The cat chased the mouse.',
]
for (const s of a) { const r = toActive(s); console.log('A |', s, '=>', r.text, r.ok ? '' : '(' + (r as any).reason + ')') }
const extra: [string, 'p' | 'a'][] = [
  ['Credita cannot force adoption', 'p'],
  ["The team can't finish the report today.", 'p'],
  ["She won't sign the contract.", 'p'],
  ["He doesn't like coffee.", 'p'],
  ['The AI company is cooperating: it wants a defensible licensing record. Credita cannot force adoption.', 'p'],
  ['The manager approved the budget; the team rejected the plan.', 'p'],
  ['Adoption cannot be forced by Credita.', 'a'],
  ['The meeting starts at 10:30 and the chef cooks dinner.', 'p'],
]
for (const [s, m] of extra) {
  for (const part of s.split(/(?<=[.!?])\s+/)) {
    const r = m === 'p' ? toPassive(part) : toActive(part)
    console.log('X |', part, '=>', r.text, r.ok ? '' : '(' + (r as any).reason + ')')
  }
}
