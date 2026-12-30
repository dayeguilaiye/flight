import { describe, expect, it } from 'vitest'
import { planDefaults } from '../domain/departure'
import { departurePlaces } from './departurePlans'

const plans = departurePlaces.flatMap((place) => place.plans)

function duplicates(ids: string[]): string[] {
  return ids.filter((id, index) => ids.indexOf(id) !== index)
}

describe('departure plans', () => {
  it('has unique ids', () => {
    expect(duplicates(departurePlaces.map((place) => place.id))).toEqual([])
    expect(duplicates(plans.map((plan) => plan.id))).toEqual([])
    expect(duplicates(plans.flatMap((plan) => planDefaults(plan).map(({ key }) => key)))).toEqual([])
  })

  it('makes only keys the server accepts', () => {
    const segment = '[a-z0-9]+(-[a-z0-9]+)*'
    const accepted = new RegExp(`^${segment}(/${segment}){1,3}$`)
    const keys = plans.flatMap((plan) => planDefaults(plan).map(({ key }) => key))
    expect(keys.filter((key) => !accepted.test(key) || key.length > 80)).toEqual([])
  })

  it('has a plan for every place and an option for every leg', () => {
    expect(departurePlaces.filter((place) => place.plans.length === 0)).toEqual([])
    expect(plans.filter((plan) => plan.legs.length === 0 || plan.legs.some((leg) => leg.options.length === 0))).toEqual([])
  })

  it('names what the page has to show', () => {
    const shared = departurePlaces.filter((place) => place.plans.length > 1).flatMap((place) => place.plans)
    expect(shared.filter((plan) => !plan.purpose)).toEqual([])
    expect(plans.filter((plan) => plan.legs.slice(0, -1).some((leg) => !leg.arrive))).toEqual([])
  })

  it('keeps every length that depends on home out of the source', () => {
    const travel = plans.flatMap((plan) => plan.legs.flatMap((leg) => leg.options)).filter((option) => option.icon)
    expect(travel.length).toBeGreaterThan(0)
    expect(travel.filter((option) => option.minutes !== null)).toEqual([])
  })
})
