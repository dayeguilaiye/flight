import type { Work } from '../../content/works'

/**
 * The Flight sticker: a round die-cut vinyl sticker, terracotta with a white
 * border, carrying a paper plane that trails a dotted loop. One SVG source feeds
 * both the sticker book (as an image) and the 3D desk (as a texture).
 */
const RASTER_SIZE = 512

/** Owner-only works carry a small lock badge on the rim, opposite the plane's trail. */
const lockBadge = `<g transform="translate(146 146)">
    <circle r="25" fill="#fbf8f2"/>
    <circle r="21" fill="#2d2c29"/>
    <path d="M-6.2 -2.5 v-4.2 a6.2 6.2 0 0 1 12.4 0 v4.2" fill="none" stroke="#fbf8f2" stroke-width="3.2" stroke-linecap="round"/>
    <rect x="-9.6" y="-3" width="19.2" height="14.5" rx="3.2" fill="#fbf8f2"/>
    <circle cy="3.2" r="2.2" fill="#2d2c29"/>
    <rect x="-0.9" y="3.2" width="1.8" height="4.4" rx="0.9" fill="#2d2c29"/>
  </g>`

const stickerSvg = (badge: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${RASTER_SIZE}" height="${RASTER_SIZE}" viewBox="0 0 200 200">
  <circle cx="100" cy="100" r="97" fill="#fbf8f2" stroke="#d8cebd" stroke-width="1"/>
  <circle cx="100" cy="100" r="85" fill="#d46b45"/>
  <circle cx="100" cy="100" r="78" fill="none" stroke="#f6d3c2" stroke-opacity="0.5" stroke-width="1.2"/>
  <path d="M46 146 C58 156 78 152 78 138 C78 126 64 124 62 134 C60 144 76 146 88 120" fill="none" stroke="#fffaf3" stroke-width="3.6" stroke-linecap="round" stroke-dasharray="0.1 7.4"/>
  <polygon points="146,62 60,92 99,104" fill="#fffaf3"/>
  <polygon points="146,62 99,104 92,130" fill="#f2cdb9"/>
  <polyline points="146,62 99,104" fill="none" stroke="#c75f3c" stroke-width="1.2" stroke-linecap="round"/>
  ${badge}
</svg>`

const dataUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`

export const stickerDataUrl = dataUrl(stickerSvg(''))
const lockedStickerDataUrl = dataUrl(stickerSvg(lockBadge))

/** The sticker for a work; the sticker book and the desk use the same art. */
export function stickerUrlFor(work: Pick<Work, 'ownerOnly'>): string {
  return work.ownerOnly ? lockedStickerDataUrl : stickerDataUrl
}
