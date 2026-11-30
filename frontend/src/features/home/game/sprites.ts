import type { Sprite } from '../../../shared/pixel/sprite'
import { coin as gymCoin, fieldTiles, heroStand, iceCream, sausage } from '../../../shared/pixel/sprites'

export const gameColors = {
  skyTop: '#8fd3ff',
  skyLower: '#c1e7ff',
  hillsLight: '#8bc877',
  hillsDark: '#6eae64',
  grassLight: '#5cbf4a',
  grassDark: '#2c7a2f',
  soilLight: fieldTiles[0].palette.b,
  soilDark: fieldTiles[0].palette.B,
  hudInk: heroStand.palette.o,
  hudShadow: '#fff0d2',
  lcdBlack: '#171b22',
} as const

const ironPalette = { o: gameColors.hudInk, d: '#4f5866', m: '#9aa3ad', l: '#e4edf0', t: '#d46b45' }

export const dumbbell: Sprite = {
  palette: ironPalette,
  rows: [
    '.ooo....ooo.',
    '.ldd....ldd.',
    'odddlllldddo',
    'odddmmmmdddo',
    'oddd....dddo',
    '.ddd....ddd.',
    '.ooo....ooo.',
  ],
}

export const kettlebell: Sprite = {
  palette: ironPalette,
  rows: [
    '...oooo...',
    '..ommmmo..',
    '..om..mo..',
    '..od..do..',
    '...dddd...',
    '..dttttd..',
    '.odlddddo.',
    'odlddddddo',
    'oddddddddo',
    'oddddddddo',
    '.oddddddo.',
    '..oooooo..',
  ],
}

export const pullUpBar: Sprite = {
  palette: ironPalette,
  rows: [
    '.ddlllllllllllllllldd.',
    'oddmmmmmmmmmmmmmmmmddo',
    'oddmmmmmmmmmmmmmmmmddo',
    '.ooddddddddddddddddoo.',
  ],
}

export const chainLink: Sprite = {
  palette: ironPalette,
  rows: ['.m.', 'l.d', 'm.d', '.d.'],
}

/** The rim narrows 8 → 5 → 2 → 5 px; the last face catches light on the other side. */
export const coin: ReadonlyArray<Sprite> = [
  {
    palette: gymCoin.palette,
    rows: [
      '..oooo..',
      '.oyyyyo.',
      'oylydyyo',
      'olyydydo',
      'oyyydydo',
      'oyyydddo',
      '.oydddo.',
      '..oooo..',
    ],
  },
  {
    palette: gymCoin.palette,
    rows: [
      '...oo...',
      '..oydo..',
      '..olydo.',
      '..olydo.',
      '..oyydo.',
      '..oyddo.',
      '..oydo..',
      '...oo...',
    ],
  },
  {
    palette: gymCoin.palette,
    rows: ['...od...', '...ld...', '...yd...', '...yd...', '...yd...', '...yd...', '...yd...', '...od...'],
  },
  {
    palette: gymCoin.palette,
    rows: [
      '...oo...',
      '..odyo..',
      '.odylo..',
      '.odyyo..',
      '.odyyo..',
      '.oddyo..',
      '..odyo..',
      '...oo...',
    ],
  },
]

const heartPalette = { o: gameColors.hudInk, r: '#e2463f', d: '#bb394c', l: '#ffb6b2' }

export const heartFull: Sprite = {
  palette: heartPalette,
  rows: ['.oo.oo.', 'olrorro', 'orrrrro', '.orrro.', '..odo..', '...o...'],
}

export const heartEmpty: Sprite = {
  palette: heartPalette,
  rows: ['.oo.oo.', 'o..o..o', 'o.....o', '.o...o.', '..o.o..', '...o...'],
}

export const crown: Sprite = {
  palette: gymCoin.palette,
  rows: ['l..y..l', 'yy.y.yy', 'yyyyyyy', '.yyyyy.', '.ddddd.'],
}

export const iceCreamMini: Sprite = {
  palette: iceCream.palette,
  rows: ['..r...', '.prpp.', 'ppppwp', 'pPpPpP', '.cccc.', '.cCcC.', '..cC..', '..C...'],
}

export const sausageMini: Sprite = {
  palette: sausage.palette,
  rows: ['..oo..', '.oSho.', '.oSko.', '.okSo.', '.oSho.', '..oo..', '..tt..', '..tT..'],
}

export const buttonA: Sprite = {
  palette: { o: gameColors.hudInk, t: '#d46b45', d: '#a94e35', l: '#fff0d2' },
  rows: [
    '...ooo...',
    '.ootttoo.',
    '.ottltto.',
    'ottltltto',
    'ottllltto',
    'ottltltto',
    '.dtltltd.',
    '.oodddoo.',
    '...ooo...',
  ],
}

export const pauseGlyph: Sprite = {
  palette: { o: gameColors.hudInk },
  rows: ['oo...oo', 'oo...oo', 'oo...oo', 'oo...oo', 'oo...oo', 'oo...oo', 'oo...oo'],
}

const cloudPalette = { w: '#ffffff', b: '#d9efff' }

export const clouds: ReadonlyArray<Sprite> = [
  {
    palette: cloudPalette,
    rows: [
      '.....wwww.......',
      '...wwwwwwww.....',
      '..wwwwwwwwwwww..',
      '.wwwwwwwwwwwwww.',
      'wwwwwwwwwwwwwwww',
      '..bbbbbbbbbbbb..',
    ],
  },
  {
    palette: cloudPalette,
    rows: [
      '.........wwwww..........',
      '.......wwwwwwwww........',
      '......wwwwwwwwwww.......',
      '...wwwwwwwwwwwwwwwww....',
      '..wwwwwwwwwwwwwwwwwwww..',
      '.wwwwwwwwwwwwwwwwwwwwww.',
      'wwwwwwwwwwwwwwwwwwwwwwww',
      '..bbbbbbbbbbbbbbbbbbbb..',
    ],
  },
]

export const ground: Sprite = {
  palette: { g: gameColors.grassLight, G: gameColors.grassDark, b: gameColors.soilLight, B: gameColors.soilDark },
  rows: [
    'gggggggggggggggg',
    'GGGgGGGGgGGgGGGG',
    'bbGbbbGbbbbbbGbb',
    'bbbbbbbbbbbbbbbb',
    'bbbBbbbbbbbbbbbb',
    'bbbbbbbbbbBBbbbb',
    'bbbbbbbbbbbbbbbb',
    'bBBbbbbbbbbbbbbb',
    'bbbbbbbbBbbbbbbb',
    'bbbbbbbbbbbbbbbb',
    'bbbbbBBbbbbbbbbb',
    'BBBBBBBBBBBBBBBB',
  ],
}

export const bootPlane: Sprite = {
  palette: { w: '#fffaf3', p: '#f2cdb9', t: '#d46b45' },
  rows: [
    '..............t',
    '...........wwtt',
    '........wwwwtt.',
    '.....wwwwwwtt..',
    '..wwwwwwwwtt...',
    'wwwwwwwwwtp....',
    '...wwwwwtpp....',
    '......wtpp.....',
    '......tpp......',
    '......tp.......',
    '......t........',
  ],
}

export type PixelFont = {
  width: number
  height: number
  glyphs: Readonly<Record<string, ReadonlyArray<string>>>
}

/** Square zero, rounded O; open B and S keep the HUD's digits unambiguous. */
export const smallFont: PixelFont = {
  width: 3,
  height: 5,
  glyphs: {
    '0': ['###', '#.#', '#.#', '#.#', '###'],
    '1': ['.#.', '##.', '.#.', '.#.', '###'],
    '2': ['##.', '..#', '.#.', '#..', '###'],
    '3': ['##.', '..#', '.#.', '..#', '##.'],
    '4': ['#.#', '#.#', '###', '..#', '..#'],
    '5': ['###', '#..', '###', '..#', '###'],
    '6': ['.##', '#..', '###', '#.#', '###'],
    '7': ['###', '..#', '.#.', '.#.', '.#.'],
    '8': ['###', '#.#', '###', '#.#', '###'],
    '9': ['###', '#.#', '###', '..#', '##.'],
    A: ['.#.', '#.#', '###', '#.#', '#.#'],
    B: ['##.', '#.#', '##.', '#.#', '##.'],
    C: ['.##', '#..', '#..', '#..', '.##'],
    D: ['##.', '#.#', '#.#', '#.#', '##.'],
    E: ['###', '#..', '##.', '#..', '###'],
    F: ['###', '#..', '##.', '#..', '#..'],
    G: ['.##', '#..', '#.#', '#.#', '.##'],
    H: ['#.#', '#.#', '###', '#.#', '#.#'],
    I: ['###', '.#.', '.#.', '.#.', '###'],
    J: ['..#', '..#', '..#', '#.#', '.#.'],
    K: ['#.#', '#.#', '##.', '#.#', '#.#'],
    L: ['#..', '#..', '#..', '#..', '###'],
    M: ['#.#', '###', '###', '#.#', '#.#'],
    N: ['#.#', '###', '###', '###', '#.#'],
    O: ['.#.', '#.#', '#.#', '#.#', '.#.'],
    P: ['##.', '#.#', '##.', '#..', '#..'],
    Q: ['.#.', '#.#', '#.#', '.#.', '..#'],
    R: ['##.', '#.#', '##.', '#.#', '#.#'],
    S: ['.##', '#..', '.#.', '..#', '##.'],
    T: ['###', '.#.', '.#.', '.#.', '.#.'],
    U: ['#.#', '#.#', '#.#', '#.#', '.##'],
    V: ['#.#', '#.#', '#.#', '.#.', '.#.'],
    W: ['#.#', '#.#', '###', '###', '#.#'],
    X: ['#.#', '#.#', '.#.', '#.#', '#.#'],
    Y: ['#.#', '#.#', '.#.', '.#.', '.#.'],
    Z: ['###', '..#', '.#.', '#..', '###'],
    m: ['...', '#.#', '###', '#.#', '#.#'],
    '/': ['..#', '..#', '.#.', '#..', '#..'],
    '+': ['...', '.#.', '###', '.#.', '...'],
    ':': ['...', '.#.', '...', '.#.', '...'],
    '!': ['.#.', '.#.', '.#.', '...', '.#.'],
    '·': ['...', '...', '.#.', '...', '...'],
  },
}

export const bigFont: PixelFont = {
  width: 5,
  height: 7,
  glyphs: {
    '0': ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
    '1': ['..#..', '.##..', '#.#..', '..#..', '..#..', '..#..', '.###.'],
    '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
    '3': ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
    '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
    '5': ['#####', '#....', '#....', '####.', '....#', '#...#', '.###.'],
    '6': ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
    '7': ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
    '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
    '9': ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
    A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
    B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
    C: ['.####', '#....', '#....', '#....', '#....', '#....', '.####'],
    D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
    E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
    F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
    G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.###.'],
    H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
    I: ['.###.', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
    J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
    K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
    L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
    M: ['#...#', '##.##', '#.#.#', '#...#', '#...#', '#...#', '#...#'],
    N: ['#...#', '##..#', '##..#', '#.#.#', '#..##', '#..##', '#...#'],
    O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
    P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
    Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
    R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
    S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
    T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
    U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
    V: ['#...#', '#...#', '#...#', '#...#', '.#.#.', '.#.#.', '..#..'],
    W: ['#...#', '#...#', '#...#', '#...#', '#.#.#', '##.##', '#...#'],
    X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
    Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
    Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
    m: ['.....', '.....', '##.#.', '#.#.#', '#.#.#', '#.#.#', '#.#.#'],
    '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  },
}

export const hills: Sprite = {
  palette: { l: gameColors.hillsLight, d: gameColors.hillsDark },
  rows: [
    '................................................................',
    '................................................................',
    '................llllllll........................................',
    '............llllllllllllllll....................................',
    '........llllllllllllllllllllllll................................',
    '........llllllllllllllllllllllll....................llll........',
    '....llllllllllllllllllllllllllllllll........ddddddddllllllll....',
    'llllllllllllllllllllllllllllllllllllllllddddddddddddllllllllllll',
    'llllllllllllllllllllllllllllllllllllddddddddddddddddddddllllllll',
    'llllllllllllllllllllllllllllllllllllddddddddddddddddddddllllllll',
    'llllllllllllddddddddllllllllllllddddddddddddddddddddddddddddllll',
    'llllllllddddddddddddddddllllddddddddddddddddddddddddddddddddllll',
    'llllddddddddddddddddddddddddddddddddddddddddddddddddddddddddllll',
    'dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd',
    'dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd',
    'dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd',
  ],
}

export const bootWordmark: Sprite = {
  palette: { w: '#fffaf3' },
  rows: [
    '..ww.w....w........w.....w..',
    '.w...w.............w.....w..',
    '.w...w...ww...www..w....wwww',
    'www..w....w..w..ww.www...w..',
    '.w...w....w..w...w.w..w..w..',
    '.w...w....w..w..ww.w..w..w..',
    '.w....ww...w..ww.w.w..w...ww',
    '.................w..........',
    '..............www...........',
  ],
}

export const titleZh: Sprite = {
  palette: { c: '#fff0d2', o: gameColors.hudInk, t: '#d46b45' },
  rows: [
    '...oooo.................oooo...oooo.......ooooo...',
    '...occo.................occo...occo.......occco...',
    '...occott..............ooccoooooccooooo...occcott.',
    '...occott..............occoooccccccccco...occcott.',
    'ooooccoooooooooooo....ooccccocccccccccott.occcott.',
    'occccccccoocccccco....occoccoooccoooooott.occcott.',
    'occccccccooccccccott..occccooooccooottttt.occcott.',
    'ooooccoccooccooccott..oooccotoccoccottttt.occcott.',
    '..toccoccooccooccott...occooooccoccoooo...occcott.',
    '..ooccoccooccooccott..ooccotoccccccccco...occcott.',
    '..occooccooccooccott.ooccoooocccccccccott.occcott.',
    '..occooccooccooccott.occcccooooooccoooott.occcott.',
    '.ooccooccooccooccott.oooooooooccoccocoott.ooooott.',
    '.occoooccooccooccott...toooooccooccoccott.ooooott.',
    'ooccoooccooccccccott..oooccoccoooccoccott.occcott.',
    'occoocccoooccccccott.oocccoooooooccoocott.occcott.',
    'occoocccotoooooooott.occoootttocccooooott.occcott.',
    'ooooooooottttttttttt.ooootttttoooootttttt.ooooott.',
    '..ttttttttt.tttttttt...tttttt...ttttttttt...ttttt.',
    '..ttttttttt............tttt.....ttttt.......ttttt.',
  ],
}

/** Two-pixel strokes keep the title legible through the LCD grid. */
export const titleEn: Sprite = {
  palette: { c: '#fff0d2', o: gameColors.hudInk, t: '#d46b45' },
  rows: [
    '..oooooo..oooo..oooooooooooooo......oooo....oooo..oooooo..oooooooo..oooooooooo..',
    '..occcco..occo..occoocccccccco......occo....occo..occcco..occcccco..occcccccco..',
    'oooccccooooccooooccooccccccccott....occooooooccooooccccooooccccccooooccccccccott',
    'occooooccooccccooccooccooooooott....occccooccccooccooooccooccooooccooccooooooott',
    'occottoccooccccooccooccoooootttt....occccooccccooccottoccooccooooccooccoooootttt',
    'occottoccooccooccccooccccccotttt....occooccooccooccottoccooccccccooooccccccotttt',
    'occottoccooccooccccooccccccott......occooccooccooccottoccooccccccottoccccccott..',
    'occottoccooccooooccooccooooott......occooooooccooccottoccooccooccottoccooooott..',
    'occooooccooccottoccooccooooooo......occottttoccooccooooccooccooccooooccooooooo..',
    'oooccccooooccottoccoocccccccco......occottttoccooooccccooooccooooccoocccccccco..',
    '..occccottoccottoccooccccccccott....occott..occottoccccottoccottoccooccccccccott',
    '..oooooottoooottoooooooooooooott....oooott..oooottoooooottoooottoooooooooooooott',
    '....tttttt..tttt..tttttttttttttt......tttt....tttt..tttttt..tttt..tttttttttttttt',
    '....tttttt..tttt..tttttttttttttt......tttt....tttt..tttttt..tttt..tttttttttttttt',
    '........................oooooooooooooooooooooooooooooooo........................',
    '........................occccccooccccccccooccccccccoocco........................',
    '......................oooccccccooccccccccooccccccccooccott......................',
    '......................occooooooooccooooooooooccccooooccott......................',
    '......................occooooottoccooooottttoccccottoccott......................',
    '......................oooccccottoccccccottttoccccottoccott......................',
    '........................occccooooccccccott..occccottoccott......................',
    '........................oooooccooccooooott..occccottoooott......................',
    '......................oooooooccooccooooooo..occccottoooott......................',
    '......................occccccoooocccccccco..occccottoccott......................',
    '......................occccccottoccccccccottoccccottoccott......................',
    '......................oooooooottoooooooooottoooooottoooott......................',
    '........................tttttttt..tttttttttt..tttttt..tttt......................',
    '........................tttttttt..tttttttttt..tttttt..tttt......................',
  ],
}
