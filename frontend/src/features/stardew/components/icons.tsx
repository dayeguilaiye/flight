import type { ReactNode } from 'react'

type IconProps = { size?: number; className?: string }

function Icon({ size = 20, className, children }: IconProps & { children: ReactNode }) {
  return (
    <svg aria-hidden="true" className={className} fill="none" focusable="false" height={size} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" width={size}>
      {children}
    </svg>
  )
}

export const IconBack = (props: IconProps) => <Icon {...props}><path d="M15 5l-7 7 7 7" /></Icon>
export const IconChevron = (props: IconProps) => <Icon {...props}><path d="M6 9l6 6 6-6" /></Icon>
export const IconCheck = (props: IconProps) => <Icon {...props}><path d="M5 12.5l4.5 4.5L19 7.5" /></Icon>
export const IconPlus = (props: IconProps) => <Icon {...props}><path d="M12 5v14M5 12h14" /></Icon>
export const IconClose = (props: IconProps) => <Icon {...props}><path d="M6 6l12 12M18 6L6 18" /></Icon>
export const IconTrash = (props: IconProps) => <Icon {...props}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3" /></Icon>
export const IconPencil = (props: IconProps) => <Icon {...props}><path d="M4 20l1-4L16 5l3 3L8 19l-4 1zM14 7l3 3" /></Icon>
export const IconCopy = (props: IconProps) => <Icon {...props}><rect height="12" rx="2" width="11" x="9" y="8" /><path d="M5 16V6a2 2 0 0 1 2-2h8" /></Icon>
export const IconLock = (props: IconProps) => <Icon {...props}><rect height="10" rx="2" width="14" x="5" y="10" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></Icon>
export const IconUnlock = (props: IconProps) => <Icon {...props}><rect height="10" rx="2" width="14" x="5" y="10" /><path d="M8 10V7a4 4 0 0 1 7.5-2" /></Icon>
export const IconMoon = (props: IconProps) => <Icon {...props}><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" /></Icon>
export const IconSearch = (props: IconProps) => <Icon {...props}><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></Icon>
export const IconStar = (props: IconProps) => <Icon {...props}><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 17l-5.2 2.7 1-5.9-4.3-4.1 5.9-.8z" fill="currentColor" /></Icon>
export const IconExternal = (props: IconProps) => <Icon {...props}><path d="M14 5h5v5M19 5l-8 8M17 14v5H5V7h5" /></Icon>
/** Tab icons: a junimo-hut-like bundle chest, a checklist, an open book, a clipboard, a sprout and a map. */
export const IconBundle = (props: IconProps) => <Icon {...props}><path d="M4 10h16v9H4zM4 10l2-5h12l2 5M12 10v9M9.5 14h5" /></Icon>
export const IconTasks = (props: IconProps) => <Icon {...props}><path d="M4 6.5l1.5 1.5L8 5.5M4 12.5l1.5 1.5L8 11.5M4 18.5l1.5 1.5L8 17.5M11 7h9M11 13h9M11 19h9" /></Icon>
export const IconClips = (props: IconProps) => <Icon {...props}><rect height="16" rx="2" width="14" x="5" y="5" /><path d="M9 5V3.5h6V5M9 11h6M9 15h4" /></Icon>
export const IconSprout = (props: IconProps) => <Icon {...props}><path d="M12 20v-8M12 12c0-4-3-6-7-6 0 4 3 6 7 6zM12 14c0-3 2.5-5 7-5 0 3.500-2.500 5-7 5z" /></Icon>
export const IconBook = (props: IconProps) => <Icon {...props}><path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5zM12 6.5v13" /></Icon>
export const IconMap = (props: IconProps) => <Icon {...props}><path d="M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16" /></Icon>
