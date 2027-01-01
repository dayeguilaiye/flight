import { farmHeight, farmWidth, type Tile } from './farmMap'

export type View = Tile & { zoom: number }
export const overview: View = { x: farmWidth / 2, y: farmHeight / 2, zoom: 1 }
export const maxZoom = 12

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(value, max))
}

// Camera center in farm coordinates. Allow letterboxing on either axis at fit.
export function camera(view: View, size: { width: number; height: number }) {
  const zoom = clamp(view.zoom, 1, maxZoom)
  const scale = Math.min(size.width / farmWidth, size.height / farmHeight) * zoom
  const w = size.width / scale
  const h = size.height / scale
  const x = w >= farmWidth ? overview.x : clamp(view.x, w / 2, farmWidth - w / 2)
  const y = h >= farmHeight ? overview.y : clamp(view.y, h / 2, farmHeight - h / 2)
  return { x, y, zoom, scale, w, h, left: x - w / 2, top: y - h / 2 }
}
export type Camera = ReturnType<typeof camera>

// Keep the same tile under the wheel pointer or midpoint of a pinch.
export function move(view: Camera, from: Tile, to: Tile, ratio: number): View {
  const zoom = clamp(view.zoom * ratio, 1, maxZoom)
  const nextScale = view.scale * zoom / view.zoom
  return {
    zoom,
    x: view.x + from.x / view.scale - to.x / nextScale,
    y: view.y + from.y / view.scale - to.y / nextScale,
  }
}

export function pick(view: Camera, point: Tile) {
  return {
    x: Math.floor(view.x + point.x / view.scale),
    y: Math.floor(view.y + point.y / view.scale),
  }
}
