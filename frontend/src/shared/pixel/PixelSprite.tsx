import { useMemo } from 'react'
import { spriteRuns, type Sprite } from './sprite'

type PixelSpriteProps = {
  sprite: Sprite
  /** Rendered pixel size of one sprite pixel, in CSS px. */
  scale?: number
  className?: string
  title?: string
}

export function PixelSprite({ sprite, scale = 4, className, title }: PixelSpriteProps) {
  const runs = useMemo(() => spriteRuns(sprite), [sprite])
  const width = sprite.rows[0]?.length ?? 0
  const height = sprite.rows.length
  return (
    <svg
      aria-hidden={title ? undefined : true}
      className={className}
      height={height * scale}
      role={title ? 'img' : undefined}
      shapeRendering="crispEdges"
      viewBox={`0 0 ${width} ${height}`}
      width={width * scale}
    >
      {title ? <title>{title}</title> : null}
      {runs.map((run) => (
        <rect fill={run.color} height={1} key={`${run.x}-${run.y}`} width={run.width} x={run.x} y={run.y} />
      ))}
    </svg>
  )
}
