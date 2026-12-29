// Original 24 x 24 pixel portraits. The same sprite follows a resident through the map,
// log, inspector and comparison, independent of simulation time and the active seed.
const hair = [
  ['322438', '563b45', '845358', 'b57b6a'], // chocolate
  ['1f2033', '31324a', '454961', '646a83'], // midnight
  ['522e32', '904836', 'b95e41', 'ef9460'], // auburn
  ['4e3548', '925951', 'bb7b63', 'e3a882'], // caramel
  ['28213d', '47385c', '685483', '9984bb'], // violet
  ['4e3436', 'a36734', 'db9640', 'ffcf70'], // honey
  ['34252c', '56362e', '82503a', 'b67655'], // walnut
  ['4b2c47', '9a485a', 'ca7082', 'ffa5a6'], // rose
  ['212541', '30425e', '45678a', '6793ba'], // blue-black
  ['44415a', '827791', 'beb3bc', 'e5dce4'], // silver
]
const shirts = [
  '7368df',
  'ea704d',
  '329e9b',
  '5975ba',
  'e8ab46',
  'f38099',
  '56a561',
  '545167',
  '488bd1',
  '985abd',
]
const backgrounds = [
  'ebe3ff',
  'ffe8cf',
  'd7f6ee',
  'dde9ff',
  'fff2c8',
  'ffe0e9',
  'e2f0d6',
  'eee7df',
  'd9f0fb',
  'f3e4fb',
]
const skin = [
  ['ffdfba', 'eda684', 'fa9083'],
  ['ffd2a6', 'e79873', 'f38576'],
  ['ffe1c9', 'f0ac91', 'f48b91'],
  ['edb184', 'c67a5e', 'da736b'],
]

// hairstyle, palette, outfit, skin tone, accessory
const cast: [number, number, number, number, string][] = [
  [4, 4, 0, 2, 'star'],
  [1, 1, 8, 1, ''],
  [3, 2, 4, 0, 'hairpin'],
  [0, 6, 7, 0, 'glasses'],
  [2, 0, 5, 2, 'bow'],
  [5, 1, 1, 1, 'band'],
  [6, 3, 6, 0, ''],
  [7, 1, 3, 0, 'glasses'],
  [1, 8, 8, 2, 'headset'],
  [4, 0, 4, 0, 'hairpin'],
  [5, 6, 2, 3, ''],
  [2, 2, 1, 0, 'star'],
  [0, 1, 6, 1, 'cap'],
  [6, 4, 5, 2, 'bow'],
  [7, 0, 7, 1, ''],
  [3, 5, 8, 0, ''],
  [4, 7, 0, 2, 'hairpin'],
  [0, 6, 4, 1, ''],
  [2, 1, 3, 0, 'glasses'],
  [1, 1, 2, 0, ''],
  [6, 0, 9, 0, 'star'],
  [7, 8, 1, 3, 'cap'],
  [5, 2, 7, 0, 'headset'],
  [3, 1, 5, 2, 'bow'],
  [1, 6, 0, 0, 'glasses'],
  [4, 2, 6, 1, ''],
  [0, 4, 3, 2, ''],
  [5, 1, 4, 1, ''],
  [7, 9, 8, 0, 'glasses'],
  [2, 0, 9, 0, 'hairpin'],
]

function portrait(id: number) {
  const [style, palette, outfit, tone, accessory] = cast[id % cast.length]
  const [outline, shadow, base, shine] = hair[(palette + 2 * Math.floor(id / 30)) % hair.length]
  const [face, shade, blush] = skin[tone]
  const shirt = shirts[(outfit + Math.floor(id / 30)) % shirts.length]
  const colors: Record<string, string> = {
    k: outline,
    s: shadow,
    h: base,
    l: shine,
    f: face,
    t: shade,
    b: blush,
    e: '281f35',
    w: 'fffdf7',
    m: 'ab614e',
    c: shirt,
    a: 'f66577',
    y: 'ffdf67',
    n: '353352',
  }
  const pixels = Array.from({ length: 24 }, () => Array<string>(24).fill(''))
  function paint(x: number, y: number, rows: string[], flip = false) {
    rows.forEach((line, row) =>
      [...line].forEach((pixel, col) => {
        const ix = x + (flip ? line.length - 1 - col : col)
        if (pixel !== '.' && ix >= 0 && ix < 24 && pixels[y + row]) pixels[y + row][ix] = pixel
      }),
    )
  }
  if ([2, 3, 4, 6].includes(style)) {
    for (const flip of [false, true]) {
      const locks =
        style === 6
          ? ['..kkk.', '.khhhk', '.klhhk', 'khhssk', 'kshhsk', 'kshhsk', 'ksshsk', '.ksksk', '.kk.k.']
          : [
              '.khhss',
              '.khsss',
              '.kshhs',
              '.kshhs',
              '.kshss',
              'ksshss',
              'kshsss',
              'kskssk',
              '.k.kkk',
              '....kk',
            ]
      paint(flip ? 17 : 1, 12, locks, flip)
    }
  }
  if (style === 4 || style === 6) {
    const bun = ['..kkk..', '.khhlk.', 'khlhhhk', 'klhhhsk', 'khhhssk', '.ksssk.', '..kkk..']
    paint(14, 0, bun)
    if (style === 6) paint(3, 0, bun, true)
  }
  // Hair silhouette and face
  paint(2, 2, [
    '.......kkkkkk.......',
    '.....kkhhhhhhkk.....',
    '...kkhhllhhhhhskk...',
    '..khhllhhhhhhhhssk..',
    '..khhhhhhhhhhhhhsk..',
    '.khhlllhhhhhllhhssk.',
    '.khlhhhhhhhhhhhhhsk.',
    '.khhhhhhhhhhhhhhhsk.',
    '.khhssttttttttshhsk.',
    '.khstfffffffffftssk.',
    '.kskffffffffffffksk.',
    '.ktkffffffffffffktk.',
    '.ktf ffffffffffffttk.'.replace(' ', ''),
    '..ktfffffffffffftk..',
    '...ktfffffffffftk...',
    '....ktfffffffftk....',
    '.....kkttffttkk.....',
    '.......kkttkk.......',
  ])
  // Bangs are drawn independently of the back of the hair.
  const fringe = [
    ['hhhhhhhhhhhhhhhh', 'hhshhhhhhshhhhhhs', 'hskshhsttshhshshs', 'hs.kss....ss.k.ks', 's...k......k....s'],
    [
      'hhhhhhhlhhhhhhhh',
      'hhhhhhhhhshhhhhh',
      'hhshhhhss.kssthh',
      'hshhssst.....tsh',
      'sssk..........ts',
      's..............s',
    ],
    [
      'hhhhhhhhhhhhhhhh',
      'hhhhhshhhshhhhhh',
      'hshhhshhshhhhshh',
      'hsshhhshsshhsshs',
      'hs.sssk..kss..sh',
      'hs............sh',
      'sk............ks',
    ],
    [
      'hhhhhhhhhhhhhhhh',
      'hhhhhhhsshllhhhh',
      'hhhhhssffsshhhhh',
      'hhhhstfffftsshhh',
      'hhstfffffffftshh',
      'hs............sh',
      'hs............sh',
    ],
    [
      'hhhhhhhhhhhhhhhh',
      'hhhhhhsshhhhhhhh',
      'hhhhss..shhshhhh',
      'hhss....tsshsshh',
      'hst.......ts..sh',
      'hs............sh',
    ],
    ['hhshhhhhhhhshhhh', 'hshhhs.shhh.hhsh', 'sshhs...ss...shs', 's.sk.....k....ss'],
    ['hhhhhhhhhhhhhhhh', 'hhhhhhhshhhhshhh', 'hshhshhshhhshhsh', 'hs.hs.ss.hhsh.sh', 'hs....ts..ss..sh'],
    [
      'hhhhhhhhhhhhhhhh',
      'hlllhshhhhhhhhhh',
      'hhhhssshhhhhhhhh',
      'hhst...tssshhhhh',
      'hst.......tsshhh',
      's............tss',
    ],
  ][style]
  paint(4, 8, fringe)
  if (style === 5)
    paint(4, 1, [
      '..k....kk..k....',
      '..hkk.khhkkhk..k',
      '.khhhkhhhhhhhkkh',
      'khhhhlhhhhhhhhhk',
      '..hllhhhhhllhhh.',
    ])
  // Eyes, light, blush, mouth, shirt
  paint(6, 13, ['..ee....ee..', '..ew....ew..', 'bbee....eebb', 'bb........bb', '.....mm.....'])
  paint(4, 19, [
    '....kkkttkkk....',
    '..kkcckffkcckk..',
    '.kcccwwttwwccck.',
    'kccscwwccwwcscck',
    'kccscccwwcccscck',
  ])
  if (id % 5 === 0) paint(11, 17, ['am'])
  if (accessory === 'glasses')
    paint(5, 12, ['.kkkkk..kkkkk.', 'k.w...kk...w.k', 'k.....kk.....k', 'k.....kk.....k', '.kkkkk..kkkkk.'])
  if (accessory === 'hairpin') paint(16, 8, ['www.', '...w', 'yyy.', '...y'])
  if (accessory === 'star') paint(4, 6, ['..w..', '..y..', 'wyyyw', '.yyy.', '.y.y.'])
  if (accessory === 'bow') paint(14, 3, ['k...k', 'ak.ka', 'aayaa', 'ak.ka', 'k...k'])
  if (accessory === 'headset') {
    const ear = ['..nn.', '.nc..', '.nc..', 'nnccn', 'ncccn', 'nwccn', 'ncccn', '.nnn.']
    paint(1, 9, ear)
    paint(18, 9, ear, true)
  }
  if (accessory === 'band') paint(4, 8, ['wwwwwwwwwwwwwwww', 'aaaawwwwwwwwaaaa'])
  if (accessory === 'cap')
    paint(1, 1, [
      '........kkkkkk........',
      '......kkcccccckk......',
      '.....kcccccccccck.....',
      '....kccccwwwwcccck....',
      '...kcccccwccwccccck...',
      '...kccccccwwcccccck...',
      '..kkkkkkkkkkkkkkkkkk..',
      'kkcccccccccccccccccck.',
      '.kkkkkkkkkkkkkkkkkkk..',
    ])
  const paths = new Map<string, string>()
  pixels.forEach((line, y) => {
    let x = 0
    while (x < 24) {
      const start = x
      const pixel = line[x++]
      while (x < 24 && line[x] === pixel) x++
      if (pixel) paths.set(pixel, (paths.get(pixel) ?? '') + `M${start} ${y}h${x - start}v1H${start}Z`)
    }
  })
  const body = [...paths.entries()].map(([k, d]) => `<path fill="#${colors[k]}" d="${d}"/>`).join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" shape-rendering="crispEdges">${body}</svg>`
  return { url: 'data:image/svg+xml,' + encodeURIComponent(svg), bg: '#' + backgrounds[outfit] }
}

const sprites = new Map<number, ReturnType<typeof portrait>>()
export function Avatar({ id, size }: { id: number; size?: number }) {
  if (!sprites.has(id)) sprites.set(id, portrait(id))
  const sprite = sprites.get(id)!
  return (
    <img
      alt=""
      draggable={false}
      className="avatar"
      style={{ backgroundColor: sprite.bg, width: size, height: size }}
      src={sprite.url}
    />
  )
}
