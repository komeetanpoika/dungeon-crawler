// The mountain region's plan (docs: the design "Pocket regions by plan",
// section 5 and its appendix): ranges run across it, and every pass opens onto
// another country. Meadow at the entrance, then pines, the golden wood, bog and
// bare stone, the copper bowl a scorched crater among them, stone to the end.
//
// Numbers only; plan.js says what each is and turns them into land. A place is
// [x, d]: tiles across the region's map, and tiles in from the city.
//
// What lies on the bent map (lands, ridges, gaps, the entrance's walls and
// crags) comes out up to twenty tiles from its numbers, so that nothing runs
// straight. Ways, waters, the crater, what is built and every landmark come out
// where their numbers say. Change a number, then look at the land: a range that
// looks open in a picture may be shut (test/kaleva-plan.test.js and
// test/kaleva-planned.test.js measure every pass).
export const MOUNTAIN_PLAN = {
  // the noise all of it is drawn from, and the world tile the region's cell
  // (0, 0) is: the pieces' edges then fall 64 in from the city, where the
  // entrance ends
  seed: 70707, world: { X: 80040, Y: 79978 },
  // rock closes it this deep in (and 26 in from either side)
  end: 372,

  // countries: [kind, x, d]
  lands: [
    ['meadow', 240, 26], ['meadow', 240, 56],
    ['pines', 235, 98], ['pines', 130, 104], ['pines', 350, 100], ['pines', 60, 116], ['pines', 425, 112],
    ['golden', 230, 176], ['golden', 130, 180], ['golden', 330, 174], ['golden', 60, 186], ['golden', 425, 182],
    ['bog', 372, 252], ['bog', 318, 250], ['bog', 430, 250], ['bog', 96, 256], ['bog', 60, 246],
    ['scorched', 224, 254], ['stone', 172, 250], ['stone', 272, 262],
    ['stone', 224, 320], ['stone', 330, 318], ['stone', 120, 322], ['stone', 420, 312], ['stone', 50, 312],
  ],

  // three ranges across the region, and their passes: [x, d, how wide]
  ridges: [
    { w: 17, h: 0.34, pts: [[0, 138], [80, 150], [160, 138], [232, 148], [306, 138], [384, 150], [479, 140]] },
    { w: 16, h: 0.36, pts: [[0, 214], [80, 222], [150, 212], [222, 222], [294, 211], [360, 219], [479, 212]] },
    { w: 20, h: 0.26, pts: [[0, 300], [90, 290], [170, 304], [260, 316], [340, 296], [479, 288]] },
  ],
  gaps: [
    [118, 145, 15], [262, 143, 16], [406, 148, 14],
    [66, 220, 14], [206, 220, 15], [326, 215, 16], [440, 214, 12],
    [112, 293, 15], [300, 305, 16], [402, 292, 13],
  ],

  // ways kept open whatever would lie there, from well inside one country to
  // well inside the next
  ways: [
    [[236, 102], [237, 118], [243, 129], [256, 137], [264, 146], [256, 172]],                // the boulder's pass, the one everybody takes
    [[206, 198], [208, 220], [210, 229], [221, 237], [224, 243]],                            // the bowl's, to the foot of its steps
    [[326, 190], [326, 215], [332, 240]],                                                    // the pass at 326
    [[300, 126], [340, 130], [384, 128], [404, 124]], [[404, 124], [406, 148], [412, 170]],  // the pass at 406, and the way to it
    [[326, 178], [356, 184], [384, 180], [410, 174]],                                        // the golden valley's east end
    [[412, 168], [421, 178], [425, 187], [438, 202], [440, 216], [434, 238]],                // the pass at 440
  ],

  // lakes and pools: water within r of the line
  waters: [
    { r: 13, pts: [[334, 104], [364, 108], [392, 100]] }, { r: 8, pts: [[104, 106], [118, 112]] },
    { r: 5, pts: [[150, 180], [186, 188], [222, 182]] }, { r: 9, pts: [[186, 188], [200, 188]] },
    { r: 8, pts: [[344, 250], [356, 254]] }, { r: 6, pts: [[404, 262]] }, { r: 9, pts: [[84, 262], [100, 256]] },
  ],

  // the bowl's rock: from `from` to `to` tiles from its middle, a circle pressed
  // flat to `flat` of its depth, only deeper in than `past`, so it stands open
  // where the bowl's pass comes in; and none up to `notch.d`, `notch.half` to
  // either side of the middle, where the eagle stands
  crater: { x: 224, d: 254, flat: 0.9, from: 15.4, to: 23.4, past: 240, notch: { half: 9.2, d: 268.4 } },

  // the entrance, the same whatever lies behind it: the inner lines of its two
  // walls by depth, the stones of the gate, groves [x, d, r, how thick], a pond;
  // the trail from the city's road to the fire, and where it leaves northward
  strip: {
    walls: {
      left: [[158, 0], [172, 8], [190, 17], [192, 27], [208, 38], [217, 48], [217, 58], [208, 66]],
      right: [[324, 0], [312, 10], [297, 20], [290, 30], [270, 40], [262, 49], [264, 58], [274, 66]],
    },
    crags: [[224, 50, 3.4], [259, 55, 3.2], [203, 22, 2.8], [276, 17, 2.6]],
    groves: [[196, 10, 15, 0.26], [212, 34, 9, 0.24], [286, 20, 12, 0.24], [268, 33, 8, 0.22], [180, 2, 14, 0.22], [298, 4, 13, 0.2]],
    pond: { r: 4.6, pts: [[262, 9], [270, 8]] },
    trail: [[239, 0], [239, 5], [237, 12], [240, 20], [241, 28], [237, 34], [233, 38]],
    fire: [232, 39], gate: 241,
  },

  // what is built, one thing to a piece of 80 by 80 (wilds/planned-piece.js)
  mains: [
    ['rest', 232, 39],
    ['graves', 84, 96], ['statue', 228, 98], ['camp', 312, 122], ['shrine', 410, 122],
    ['camp', 90, 178], ['bend', 160, 166], ['bend', 258, 184],
    ['graves', 160, 262], ['camp', 318, 268], ['statue', 412, 246],
    ['camp', 84, 330], ['quarry', 160, 330], ['bend', 240, 336], ['den', 408, 326],
  ],
  // the places kept as pictures of their own (data/monuments.js), each by its
  // north-west tile. Where its text plan has a `+` its piece's trails meet. The
  // lock is the bowl itself: its door lies at `place`
  monuments: [['keep', 149, 117], ['hall', 396, 177], ['mine', 311, 195], ['smelter', 79, 279], ['stones', 210, 344], ['church', 319, 343], ['lock', 204, 273]],
  // the small things that lie about, one to three a piece
  small: ['rocks', 'mushrooms', 'nest'],

  // the quest's landmarks in the order he comes to them, its place, and a find
  // nothing leads to (kaleva-kit.js STAMPS)
  landmarks: [{ id: 'boulder', x: 262, d: 143 }, { id: 'leaning', x: 242, d: 186 }, { id: 'slag', x: 207, d: 217 }],
  place: { x: 224, d: 251 },
  finds: [{ id: 'hermit', x: 160, d: 166 }],

  // lines of cairns along the foot of the first range, leaning towards the
  // opening everybody takes (240 across, not the boulder's 262: it cannot be
  // seen from there), and upright ones in through the pass to the boulder
  cairns: [
    { lean: 'e', pts: [[166, 147], [214, 145], [219, 126], [230, 119]] },
    { lean: 'w', pts: [[350, 129], [300, 127], [284, 121], [279, 106], [268, 90], [252, 90], [246, 97]] },
    { lean: null, pts: [[239, 102], [237, 116], [243, 128], [255, 137]] },
  ],
}
