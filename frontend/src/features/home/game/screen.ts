import type { Locale } from '../../../shared/i18n/locale'
import { spriteRuns, type Sprite } from '../../../shared/pixel/sprite'
import { fieldTiles, heroDuck, heroFall, heroHurt, heroJump, heroRun, heroSquat, heroStand, iceCream, sausage, sparkle } from '../../../shared/pixel/sprites'
import { RESULT_LOCK, type Handheld } from './handheld'
import { GROUND_Y, HERO_X, HUD_HEIGHT, MAX_LIVES, PX_PER_METER, SCREEN_HEIGHT, SCREEN_WIDTH, TREAT_PRICE, type Obstacle, type Runner } from './runner'
import {
  bigFont,
  bootPlane,
  bootWordmark,
  buttonA,
  chainLink,
  clouds,
  coin,
  crown,
  dumbbell,
  gameColors,
  ground,
  heartEmpty,
  heartFull,
  hills,
  iceCreamMini,
  kettlebell,
  pauseGlyph,
  pullUpBar,
  sausageMini,
  smallFont,
  titleEn,
  titleZh,
  type PixelFont,
} from './sprites'

type Context = CanvasRenderingContext2D

const CREAM = '#fff6e6'
const GOLD = '#ffd23f'
const SHADE = 'rgba(20, 22, 30, 0.55)'
/** The field blooms one stage every 80 m, like Pixel Gym's training field. */
const BLOOM_EVERY = 80 * PX_PER_METER
const FLOWER_SPACING = 20

const rasters = new Map<Sprite, Map<string, HTMLCanvasElement>>()

/** Each sprite is drawn once into a small canvas (per tint) and blitted from there. */
function raster(sprite: Sprite, tint = ''): HTMLCanvasElement {
  let variants = rasters.get(sprite)
  if (!variants) {
    variants = new Map()
    rasters.set(sprite, variants)
  }
  let canvas = variants.get(tint)
  if (!canvas) {
    canvas = document.createElement('canvas')
    canvas.width = sprite.rows[0].length
    canvas.height = sprite.rows.length
    const context = canvas.getContext('2d')
    if (!context) throw new Error('2D canvas is unavailable')
    for (const run of spriteRuns(sprite)) {
      context.fillStyle = tint || run.color
      context.fillRect(run.x, run.y, run.width, 1)
    }
    variants.set(tint, canvas)
  }
  return canvas
}

function draw(context: Context, sprite: Sprite, x: number, y: number, tint = '', scale = 1) {
  const image = raster(sprite, tint)
  context.drawImage(image, Math.round(x), Math.round(y), image.width * scale, image.height * scale)
}

function textWidth(font: PixelFont, text: string, scale = 1) {
  return (text.length * (font.width + 1) - 1) * scale
}

function drawText(context: Context, font: PixelFont, text: string, x: number, y: number, color: string, scale = 1) {
  context.fillStyle = color
  let cursor = Math.round(x)
  for (const char of text) {
    font.glyphs[char]?.forEach((row, gy) => {
      for (let gx = 0; gx < row.length; gx += 1) {
        if (row[gx] === '#') context.fillRect(cursor + gx * scale, Math.round(y) + gy * scale, scale, scale)
      }
    })
    cursor += (font.width + 1) * scale
  }
}

/** A small hash of an integer, in [0, 1): ground decoration must not depend on the run's random stream. */
function hash(value: number) {
  let h = Math.imul(value ^ 0x9e3779b9, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

const blink = (time: number, rate: number) => Math.floor(time * rate) % 2 === 0

function drawSky(context: Context) {
  context.fillStyle = gameColors.skyTop
  context.fillRect(0, 0, SCREEN_WIDTH, 46)
  context.fillStyle = gameColors.skyLower
  context.fillRect(0, 46, SCREEN_WIDTH, GROUND_Y - 46)
}

function drawClouds(context: Context, offset: number) {
  const span = SCREEN_WIDTH + 48
  for (const [index, base, y] of [[0, 8, 16], [1, 78, 27], [0, 132, 34]] as const) {
    const x = ((((base - offset) % span) + span) % span) - 24
    draw(context, clouds[index], x, y)
  }
}

function drawStrip(context: Context, sprite: Sprite, offset: number, y: number) {
  const width = sprite.rows[0].length
  for (let x = -(((offset % width) + width) % width); x < SCREEN_WIDTH; x += width) draw(context, sprite, x, y)
}

/** Flowers planted along the ground; further along, more of them, further grown. */
function drawFlowers(context: Context, scroll: number, stage?: number) {
  const first = Math.floor((scroll - HERO_X) / FLOWER_SPACING) - 1
  for (let slot = first; slot < first + SCREEN_WIDTH / FLOWER_SPACING + 2; slot += 1) {
    const worldX = slot * FLOWER_SPACING + Math.floor(hash(slot) * 9)
    const base = stage ?? Math.min(4, Math.floor(Math.max(0, worldX) / BLOOM_EVERY))
    if (hash(slot + 7919) > 0.25 + 0.15 * base) continue
    const grown = Math.max(0, base - (hash(slot + 104729) < 0.3 ? 1 : 0))
    draw(context, fieldTiles[grown], worldX - scroll + HERO_X, GROUND_Y - 8)
  }
}

function drawBackdrop(context: Context, scroll: number, drift: number, stage?: number) {
  drawSky(context)
  drawClouds(context, scroll * 0.08 + drift)
  drawStrip(context, hills, scroll * 0.3, GROUND_Y - 16)
  drawStrip(context, ground, scroll, GROUND_Y)
  drawFlowers(context, scroll, stage)
}

const obstacleSprites = { dumbbell, kettlebell, bar: pullUpBar } as const

function drawObstacle(context: Context, obstacle: Obstacle) {
  const sprite = obstacleSprites[obstacle.kind]
  if (obstacle.smashed) {
    const image = raster(sprite)
    context.save()
    context.translate(Math.round(obstacle.x + image.width / 2), Math.round(obstacle.y + image.height / 2))
    context.rotate(obstacle.smashed.spin)
    context.drawImage(image, -Math.round(image.width / 2), -Math.round(image.height / 2))
    context.restore()
    return
  }
  if (obstacle.kind === 'bar') {
    for (let y = HUD_HEIGHT; y < obstacle.y; y += 4) {
      draw(context, chainLink, obstacle.x + 2, y)
      draw(context, chainLink, obstacle.x + 17, y)
    }
  }
  draw(context, sprite, obstacle.x, obstacle.y)
}

function heroSprite(run: Runner): Sprite {
  switch (run.hero.pose) {
    case 'run':
      return heroRun[Math.floor(run.hero.stride * heroRun.length) % heroRun.length]
    case 'jump':
      return heroJump
    case 'fall':
      return heroFall
    case 'duck':
      return heroDuck
    case 'hurt':
      return heroHurt
  }
}

function drawHero(context: Context, run: Runner) {
  const hero = run.hero
  // Blinking safety after a hit; ice cream flashes the hero gold, faster in its last second.
  if (run.state === 'running' && hero.safe > 0 && blink(hero.safe, 14)) return
  const sprite = heroSprite(run)
  const tint = hero.invincible > 0 && blink(run.time, hero.invincible < 1 ? 16 : 8) ? '#ffe9a8' : ''
  draw(context, sprite, HERO_X, GROUND_Y - hero.y - sprite.rows.length, tint)
}

function drawWorld(context: Context, run: Runner) {
  // A hit shakes the screen for a moment.
  const shake = run.state === 'running' && run.hero.safe > 1.4 ? (blink(run.time, 40) ? 1 : -1) : 0
  context.save()
  context.translate(shake, 0)
  drawBackdrop(context, run.distance, run.time * 1.5)

  for (const obstacle of run.obstacles) drawObstacle(context, obstacle)
  const coinFrame = coin[Math.floor(run.time * 8) % coin.length]
  for (const { x, y } of run.coins) draw(context, coinFrame, x, y)
  if (run.treat) {
    const bob = Math.round(Math.sin(run.time * 5) * 1.5)
    draw(context, run.treat.kind === 'iceCream' ? iceCream : sausage, run.treat.x, run.treat.y + bob)
    if (blink(run.time, 3)) draw(context, sparkle, run.treat.x + 9, run.treat.y - 4 + bob)
  }
  drawHero(context, run)

  for (const effect of run.effects) {
    const late = effect.age > effect.life * 0.7
    if (late && blink(effect.age, 20)) continue
    switch (effect.kind) {
      case 'sparkle':
        draw(context, sparkle, effect.x - 3, effect.y - 3)
        break
      case 'coin':
        drawText(context, smallFont, '+1', effect.x - 3, effect.y - 3, gameColors.hudInk)
        drawText(context, smallFont, '+1', effect.x - 4, effect.y - 4, GOLD)
        break
      case 'heart':
        draw(context, heartFull, effect.x - 3, effect.y - 3)
        break
      case 'dust':
        context.fillStyle = '#e8d6b4'
        context.fillRect(Math.round(effect.x), Math.round(effect.y), 2, 2)
        break
    }
  }
  context.restore()
}

function drawHud(context: Context, run: Runner, time: number) {
  for (let index = 0; index < MAX_LIVES; index += 1) draw(context, index < run.lives ? heartFull : heartEmpty, 3 + index * 8, 2)

  // Saving up for the next treat, as in the gym's shop.
  const price = TREAT_PRICE[run.nextTreat]
  const wallet = `${run.wallet}/${price}`
  const left = Math.round((SCREEN_WIDTH - (7 + textWidth(smallFont, wallet))) / 2)
  draw(context, run.nextTreat === 'iceCream' ? iceCreamMini : sausageMini, left, 1)
  drawText(context, smallFont, wallet, left + 8, 3, run.wallet >= price && blink(time, 4) ? '#c0392b' : gameColors.hudInk)

  const metres = `${run.meters}m`
  drawText(context, smallFont, metres, SCREEN_WIDTH - 3 - textWidth(smallFont, metres), 3, gameColors.hudInk)
}

/** "Press A": the button with a small arrow, blinking. 17 px wide. */
function drawPrompt(context: Context, x: number, y: number, time: number, color: string = gameColors.hudInk) {
  if (!blink(time, 2.4)) return
  draw(context, buttonA, x, y)
  context.fillStyle = color
  for (let row = 0; row < 5; row += 1) context.fillRect(x + 12, y + 2 + row, row < 3 ? row + 1 : 5 - row, 1)
}

function shade(context: Context) {
  context.fillStyle = SHADE
  context.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT)
}

function drawCentered(context: Context, font: PixelFont, text: string, y: number, color: string, scale = 1) {
  drawText(context, font, text, (SCREEN_WIDTH - textWidth(font, text, scale)) / 2, y, color, scale)
}

/** The boot, in the Flight sticker's colours: the paper plane swoops in on its dotted trail, then the wordmark. */
function drawBoot(context: Context, t: number) {
  context.fillStyle = '#d46b45'
  context.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT)

  // A cubic swoop from the lower left, up and over, settling above the centre (top-left of the 2× plane).
  const along = (u: number) => {
    const v = 1 - u
    return [
      v * v * v * -40 + 3 * v * v * u * 6 + 3 * v * u * u * 118 + u * u * u * 49,
      v * v * v * 74 + 3 * v * v * u * -8 + 3 * v * u * u * 84 + u * u * u * 12,
    ] as const
  }
  const flight = Math.min(1, Math.max(0, (t - 0.12) / 0.75))
  const eased = 1 - (1 - flight) ** 3
  // The sticker's dotted trail, left behind the tail; it fades from its start once the plane has landed.
  context.fillStyle = CREAM
  for (let u = 0.02 + Math.max(0, t - 0.88) * 8; u < eased - 0.05; u += 0.03) {
    const [x, y] = along(u)
    context.fillRect(Math.round(x + 2), Math.round(y + 18), 2, 2)
  }
  const [x, y] = along(eased)
  draw(context, bootPlane, x, y, '', 2)
  if (t > 0.9) draw(context, bootWordmark, (SCREEN_WIDTH - bootWordmark.rows[0].length * 2) / 2, t > 0.96 ? 48 : 47, '', 2)

  // The backlight warms up over the first moments.
  if (t < 0.18) {
    context.fillStyle = `rgba(23, 27, 34, ${1 - t / 0.18})`
    context.fillRect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT)
  }
}

function drawTitle(context: Context, locale: Locale, handheld: Handheld, time: number) {
  drawBackdrop(context, 0, time * 3, 4)
  const title = locale === 'en' ? titleEn : titleZh
  const titleY = locale === 'en' ? 6 : 10
  draw(context, title, (SCREEN_WIDTH - title.rows[0].length) / 2, titleY)
  drawPrompt(context, (SCREEN_WIDTH - 17) / 2, titleY + title.rows.length + 8, time)
  // The hero keeps training while you decide.
  draw(context, Math.floor(handheld.modeTime * 2.6) % 2 === 0 ? heroStand : heroSquat, HERO_X + 4, GROUND_Y - 16)
  if (handheld.best > 0) {
    const best = `${handheld.best}m`
    const x = SCREEN_WIDTH - 12 - (9 + textWidth(smallFont, best))
    draw(context, crown, x, GROUND_Y - 13)
    drawText(context, smallFont, best, x + 9, GROUND_Y - 13, gameColors.hudInk)
  }
}

function drawResult(context: Context, handheld: Handheld, run: Runner, time: number) {
  drawWorld(context, run)
  shade(context)
  const t = handheld.modeTime
  const drop = Math.round(Math.max(0, 1 - t / 0.25) * -10)
  const metres = `${run.meters}m`
  if (handheld.record) {
    if (blink(time, 3)) drawCentered(context, smallFont, 'NEW', 13 + drop, GOLD)
    const width = textWidth(bigFont, metres, 2)
    for (const [dx, dy, phase] of [[-10, 18, 0], [width + 3, 22, 0.5], [-6, 36, 0.25], [width - 1, 38, 0.75]] as const) {
      if (blink(time + phase, 3)) draw(context, sparkle, (SCREEN_WIDTH - width) / 2 + dx, dy + drop)
    }
  }
  drawCentered(context, bigFont, metres, 22 + drop, handheld.record ? GOLD : CREAM, 2)
  const best = `${handheld.best}m`
  const width = 9 + textWidth(smallFont, best)
  const x = Math.round((SCREEN_WIDTH - width) / 2)
  draw(context, crown, x, 44)
  drawText(context, smallFont, best, x + 9, 44, CREAM)
  if (t >= RESULT_LOCK) drawPrompt(context, (SCREEN_WIDTH - 17) / 2, 62, time, CREAM)
}

/** Draws whatever the handheld is showing onto its 128 × 96 canvas. */
export function drawScreen(context: Context, handheld: Handheld, locale: Locale, time: number) {
  context.imageSmoothingEnabled = false
  const run = handheld.run
  switch (handheld.mode) {
    case 'sleep':
      drawWorld(context, handheld.demo)
      break
    case 'boot':
      drawBoot(context, handheld.modeTime)
      break
    case 'title':
      drawTitle(context, locale, handheld, time)
      break
    case 'run':
      if (!run) return
      drawWorld(context, run)
      drawHud(context, run, time)
      break
    case 'paused':
      if (!run) return
      drawWorld(context, run)
      drawHud(context, run, time)
      shade(context)
      draw(context, pauseGlyph, (SCREEN_WIDTH - 14) / 2, 30, CREAM, 2)
      drawPrompt(context, (SCREEN_WIDTH - 17) / 2, 58, time, CREAM)
      break
    case 'over':
      if (!run) return
      drawResult(context, handheld, run, time)
      break
  }
}
