import type { ReactNode } from 'react'

type IconProps = { size?: number; className?: string }

function Icon({ size = 20, className, children }: IconProps & { children: ReactNode }) {
  return (
    <svg aria-hidden="true" className={className} fill="none" focusable="false" height={size} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24" width={size}>
      {children}
    </svg>
  )
}

export const IconBack = (props: IconProps) => <Icon {...props}><path d="M15 5l-7 7 7 7" /></Icon>
export const IconChevron = (props: IconProps) => <Icon {...props}><path d="M6 9l6 6 6-6" /></Icon>
export const IconCheck = (props: IconProps) => <Icon {...props}><path d="M5 12.5l4.5 4.5L19 7.5" /></Icon>
export const IconCopy = (props: IconProps) => <Icon {...props}><rect height="12" rx="2" width="11" x="9" y="8" /><path d="M5 16V6a2 2 0 0 1 2-2h8" /></Icon>
export const IconList = (props: IconProps) => <Icon {...props}><path d="M4 6.5l1.5 1.5L8 5.5M4 12.5l1.5 1.5L8 11.5M4 18.5l1.5 1.5L8 17.5M11.5 7H20M11.5 13H20M11.5 19H20" /></Icon>
export const IconPin = (props: IconProps) => <Icon {...props}><path d="M12 21c4.5-4.7 7-8.1 7-11.2A7 7 0 0 0 5 9.8C5 12.9 7.5 16.3 12 21z" /><circle cx="12" cy="9.8" r="2.5" /></Icon>
export const IconNavigate = (props: IconProps) => <Icon {...props}><path d="M20 4L4 10.8l7 2.2 2.2 7z" /></Icon>
export const IconClock = (props: IconProps) => <Icon {...props}><circle cx="12" cy="12" r="8" /><path d="M12 7.5V12l3 2" /></Icon>
export const IconPhone = (props: IconProps) => <Icon {...props}><path d="M5 4.5h3.5l1.7 4.2-2.1 1.5a11.5 11.5 0 0 0 5.7 5.7l1.5-2.1 4.2 1.7V19a1.5 1.5 0 0 1-1.5 1.5A14.5 14.5 0 0 1 3.5 6 1.5 1.5 0 0 1 5 4.5z" /></Icon>
export const IconWarning = (props: IconProps) => <Icon {...props}><path d="M12 4.5L3.5 19h17zM12 10v4M12 16.6v.1" /></Icon>
export const IconSun = (props: IconProps) => <Icon {...props}><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4" /></Icon>
export const IconShowers = (props: IconProps) => <Icon {...props}><path d="M7.5 15a4 4 0 0 1-.4-8 5.3 5.3 0 0 1 10.2 1.4A3.3 3.3 0 0 1 17 15zM8.5 18l-1 2.5M12.5 18l-1 2.5M16.5 18l-1 2.5" /></Icon>
export const IconWalk = (props: IconProps) => <Icon {...props}><circle cx="13" cy="4.5" r="1.6" /><path d="M9 21l2.3-5.5M11.3 15.5L12 9l-3.5 2-1 3M12 9l2.5 3 3 1M11.3 15.5L12.5 13l2.5 3 1 5" /></Icon>

type MapGlyphKind = 'eat' | 'see' | 'hotel' | 'airport' | 'pier' | 'area'

const mapGlyphs: Record<MapGlyphKind, ReactNode> = {
  eat: <path d="M-4.5-5v2.5a2 2 0 0 0 4 0V-5M-2.5-5V5M2.8 5V-5C4.8-4.2 5.4-2 5.2.4H2.8" />,
  see: <path d="M0-5.4L1.4-1.9 5.1-1.7 2.3.7 3.2 4.4 0 2.4-3.2 4.4-2.3.7-5.1-1.7-1.4-1.9Z" fill="currentColor" stroke="none" />,
  hotel: <><path d="M-5.5-3.5V4M-5.5 2H5.5V4M5.5 2V.5a2 2 0 0 0-2-2H-1V2" /><circle cx="-3.2" cy="-.4" fill="currentColor" r="1.1" stroke="none" /></>,
  airport: <path d="M0-6C.8-6 1.1-5 1.1-4V-1.4L5.6 1.4V2.8L1.1 1.5V3.8L2.6 4.9V5.9L0 5.2-2.6 5.9V4.9L-1.1 3.8V1.5L-5.6 2.8V1.4L-1.1-1.4V-4C-1.1-5-.8-6 0-6Z" fill="currentColor" stroke="none" />,
  pier: <><circle cy="-4" r="1.4" /><path d="M0-2.6V5M-2.3-.6H2.3M-5 1.2C-4.6 3.8-2.4 5 0 5S4.6 3.8 5 1.2" /></>,
  area: <><circle cx="-1" cy="-1" r="4.3" /><path d="M2.2 2.2L5.5 5.5M-1-3V1M-3-1H1" /></>,
}

/** Drawn around (0, 0) inside a map marker, unlike the standalone icons above. */
export function MapGlyph({ kind }: { kind: MapGlyphKind }) {
  return <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5">{mapGlyphs[kind]}</g>
}
