import type { TranslationKey } from '../../../shared/i18n/resources'
import { works } from './works'

export type ChangelogEntry = {
  /** YYYY-MM-DD */
  date: string
  titleKey: TranslationKey
}

/** The site's updates, newest first: for now, each work going live. The desk calendar flips back through them. */
export const changelog: ReadonlyArray<ChangelogEntry> = works
  .map((work) => ({ date: work.launchedOn, titleKey: work.titleKey }))
  .sort((a, b) => b.date.localeCompare(a.date))
