// The Kalevanlinna map's chains (docs: the design's "Landmarks (stage 1)"):
// how a region's place is found with no marked trail. Nothing in this game is
// seen from far off, so the signpost on the outside gives the words: which way
// in, and what to look for there. On the mountain a row of three markers runs from
// each landmark towards the next, and from the last towards the place. The marsh's
// landmarks and the strand's are places kept as pictures: past the ones the water
// alone leads, and at the others the sea draws back and bares the way on. Where they
// stand is in each region's plan (plan-mountain.js, plan-marsh.js, plan-strand.js).
//   CHAINS       the words, per region
//   signLines    the signpost's two lines
//   stampCells   the cells of a landmark's or a find's stamp
// Data only.

export const CHAINS = {
  strand: {
    title: 'The strand.', way: 'Past the boats, the whale, the wreck and the tower. Then the long pier.',
    marks: [['boats', 'the boats'], ['whale', 'the whale'], ['wreck', 'the wreck'], ['tower', 'the beacon tower']],
    place: 'the long pier', placeId: 'sampo_sea',
  },
  mountain: {
    title: 'The copper mountain.', way: 'North through the gap in the rocks. The split boulder stands in the first pass.',
    marks: [['boulder', 'the split boulder'], ['leaning', 'the leaning stone'], ['slag', 'the slag heaps']],
    place: 'the copper bowl', placeId: 'sampo_mountain',
  },
  marsh: {
    title: 'The pike\'s marsh.', way: 'Past the bitten birch, the boat, the church and the stone faces. Then the pond.',
    marks: [['birch', 'the bitten birch'], ['peat', 'the boat by the peat stacks'], ['sunken', 'the drowned church'], ['faces', 'the stone faces']],
    place: 'the fishers\' landing', placeId: 'sampo_marsh',
  },
}
export const EAST_SIGN = ['The road east.', 'Closed.']

export const signLines = region => [CHAINS[region].title, CHAINS[region].way]

// The cells of a stamp centred on (cx, cy), with their specs (kaleva-kit.js:
// a skin is a prop; { skin, ground } lays the skin as the ground).
export function stampCells(stamp, cx, cy) {
  const x0 = cx - Math.floor(stamp.w / 2), y0 = cy - Math.floor(stamp.h / 2), out = []
  for (let r = 0; r < stamp.h; r++) for (let k = 0; k < stamp.w; k++) {
    const spec = stamp.rows[r][k]
    if (spec !== null) out.push({ x: x0 + k, y: y0 + r, spec })
  }
  return out
}
