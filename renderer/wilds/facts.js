// What is worked out of a world's seed alone and asked again and again: the
// land open to a village's tale, the side its story lies on (tales.js). Each
// is worked out once and kept. The first asking can be a good part of a tenth
// of a second (a road found, a sea's shore followed), and it came in the frame
// the window moves; so the piece worker, which goes through the next moves
// ahead of the hero (scout.js), sends its answers over and the game learns
// them. Whether they come changes only the time taken, never an answer.
//
// An answer is plain data (it crosses between threads) and nobody's to change.
const MAX = 8000
const known = new Map()
let listener = null

export function fact(key, workOut) {
  let answer = known.get(key)
  if (answer === undefined) keep(key, answer = workOut())
  listener?.set(key, answer)
  return answer
}
function keep(key, answer) {
  if (known.size >= MAX) known.clear()
  known.set(key, answer)
}
// Everything asked from now on is noted in `map` too, until it is told null.
export const noteFacts = map => { listener = map }
export const learnFacts = entries => { for (const [key, answer] of entries) keep(key, answer) }
