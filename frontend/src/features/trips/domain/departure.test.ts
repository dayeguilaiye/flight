import { describe, expect, it } from 'vitest'
import { translate } from '../../../shared/i18n/resources'
import {
  durationText, effectiveMinutes, formatTime, isEdited, parseTime, planEdits, scheduleFor, withEdit, withoutEdits, type Plan,
} from './departure'

const plan: Plan = {
  id: 'p',
  input: 'in',
  anchor: 'end',
  legs: [
    { id: 'go', arrive: 'there', options: [{ id: 'taxi', label: 'taxi', minutes: null }, { id: 'metro', label: 'metro', minutes: null }] },
    { id: 'wait', options: [{ id: 'default', label: 'wait', minutes: 20 }] },
  ],
}
const pickup: Plan = { ...plan, id: 'q', after: { label: 'walk out', minutes: 15 } }
const none = { edits: {}, saved: {} }
const saved = { 'p/go/taxi': 11, 'p/go/metro': 33, 'q/go/taxi': 11 }

const at = (time: string) => parseTime(time)
const moment = (time: string, dayOffset = 0) => ({ minutes: parseTime(time), dayOffset })

describe('scheduleFor', () => {
  it('walks back from the entered time', () => {
    expect(scheduleFor(plan, at('12:00'), {}, { edits: {}, saved })).toEqual({
      leave: moment('11:29'),
      arrivals: [moment('11:40'), moment('12:00')],
      total: 31,
      incomplete: false,
    })
  })

  it('uses the chosen option', () => {
    expect(scheduleFor(plan, at('12:00'), { 'p/go': 'metro' }, { edits: {}, saved }).leave).toEqual(moment('11:07'))
  })

  it('adds what happens after the entered time, but not to the total', () => {
    const schedule = scheduleFor(pickup, at('12:00'), {}, { edits: {}, saved })
    expect(schedule.arrivals).toEqual([moment('11:55'), moment('12:15')])
    expect(schedule.leave).toEqual(moment('11:44'))
    expect(schedule.total).toBe(31)
  })

  it('hides only the moments before a missing length', () => {
    expect(scheduleFor(plan, at('12:00'), {}, none)).toEqual({
      leave: null,
      arrivals: [moment('11:40'), moment('12:00')],
      total: null,
      incomplete: true,
    })
  })

  it('knows the total without an entered time', () => {
    expect(scheduleFor(plan, null, {}, { edits: {}, saved })).toEqual({ leave: null, arrivals: [null, null], total: 31, incomplete: false })
  })

  it('crosses midnight in both directions', () => {
    const early = scheduleFor(plan, at('00:25'), {}, { edits: {}, saved })
    expect(early.arrivals).toEqual([moment('00:05'), moment('00:25')])
    expect(early.leave).toEqual(moment('23:54', -1))

    const late = scheduleFor(pickup, at('23:55'), {}, { edits: {}, saved })
    expect(late.arrivals).toEqual([moment('23:50'), moment('00:10', 1)])
  })
})

describe('minutes', () => {
  it('prefers the edit, then the saved value, then the default', () => {
    expect(effectiveMinutes('k', 11, { edits: { k: 0 }, saved: { k: 22 } })).toBe(0)
    expect(effectiveMinutes('k', 11, { edits: {}, saved: { k: 22 } })).toBe(22)
    expect(effectiveMinutes('k', 11, none)).toBe(11)
    expect(effectiveMinutes('k', null, none)).toBeNull()
  })

  it('counts as edited only while it differs from what it was', () => {
    const edits = withEdit('k', 33, 11, { edits: {}, saved: { k: 22 } })
    expect(edits).toEqual({ k: 33 })
    expect(isEdited('k', 11, { edits, saved: { k: 22 } })).toBe(true)
    expect(isEdited('k', 11, { edits, saved: { k: 33 } })).toBe(false)
    expect(withEdit('k', 22, 11, { edits, saved: { k: 22 } })).toEqual({})
    expect(withEdit('k', 0, null, none)).toEqual({ k: 0 })
  })

  it('collects the edits of one plan, unchosen options included', () => {
    const edits = { 'p/go/metro': 44, 'q/go/taxi': 55 }
    expect(planEdits(plan, { edits, saved })).toEqual({ 'p/go/metro': 44 })
  })

  it('keeps an edit that changed while the old one was being saved', () => {
    expect(withoutEdits({ a: 11, b: 33, c: 44 }, { a: 11, b: 22 })).toEqual({ b: 33, c: 44 })
  })
})

describe('text', () => {
  it('reads and writes 24-hour times', () => {
    expect(parseTime('09:05')).toBe(545)
    expect([null, '', '9:05', '24:00', '12:60'].map(parseTime)).toEqual([null, null, null, null, null])
    expect(formatTime(545)).toBe('09:05')
  })

  it('writes durations', () => {
    const zh = (total: number) => durationText(total, (key, params) => translate('zh-CN', key, params))
    expect([35, 120, 155].map(zh)).toEqual(['35 分', '2 小时', '2 小时 35 分'])
  })
})
