import { useId } from 'react'

/** A sun going down behind the sea. Decorative. */
export function SeaMark({ width = 132 }: { width?: number }) {
  const clip = useId()
  return (
    <svg aria-hidden="true" className="trips-mark" fill="none" focusable="false" height={(width * 76) / 132} viewBox="0 0 132 76" width={width}>
      <defs>
        <clipPath id={clip}>
          <rect height="46" width="132" x="0" y="0" />
        </clipPath>
      </defs>
      <circle clipPath={`url(#${clip})`} cx="86" cy="39" fill="var(--signal)" r="20" />
      <g stroke="var(--ink)" strokeLinecap="round" strokeWidth="1.5">
        <path d="M44 51c7-3.5 13-3.5 20 0s13 3.5 20 0 13-3.5 20 0 10 3 16 .5" opacity="0.55" />
        <path d="M28 60c8-3.5 15-3.5 23 0s15 3.5 23 0 15-3.5 23 0 14 3 22 .5" opacity="0.32" />
        <path d="M8 69c9-3.5 17-3.5 26 0s17 3.5 26 0 17-3.5 26 0 17 3.5 26 0 10-2.5 15-1.5" opacity="0.16" />
        <path d="M22 17c2.5-3 5-3 7 0 2-3 4.5-3 7 0M42 9c1.8-2.2 3.6-2.2 5 0 1.4-2.2 3.2-2.2 5 0" opacity="0.4" strokeLinejoin="round" />
      </g>
    </svg>
  )
}
