import { toPassive, toActive } from '../app/utils/voice.ts'
const p = [
  'The cat chased the mouse.', 'She writes a letter.', 'They play football every day.', 'John eats an apple.',
  'I love you.', 'He gave me a book.', 'The boys are painting the wall.', 'We have finished the work.',
  'She will sing a song.', 'Ali can solve this problem.', 'The teacher punished the students.',
  'Mary does not like tea.', 'The chef was cooking dinner.', 'My mother cooks food in the kitchen.',
  'They built a house last year.', 'She sleeps.', 'The dog bit him.', 'You should read the book.', 'He carries the bag.',
  'The police arrested the thief yesterday.', 'Sara and Ali cleaned the room.',
]
for (const s of p) console.log('P |', s, '=>', toPassive(s).text, toPassive(s).ok ? '' : '(' + (toPassive(s) as any).reason + ')')
const a = [
  'The mouse was chased by the cat.', 'A letter is written by her.', 'The wall is being painted by the boys.',
  'The work has been finished by us.', 'A song will be sung by her.', 'I was given a book by him.',
  'The thief was arrested by the police yesterday.', 'Tea is not liked by Mary.', 'The window was broken.',
  'Football is played by them every day.', 'The students were punished by the teacher.', 'The cat chased the mouse.',
]
for (const s of a) console.log('A |', s, '=>', toActive(s).text, toActive(s).ok ? '' : '(' + (toActive(s) as any).reason + ')')
