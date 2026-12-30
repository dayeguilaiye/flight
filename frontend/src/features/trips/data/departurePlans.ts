import type { DeparturePlace, Leg, LegOption } from '../domain/departure'

/*
 * PRIVACY: this repository is public. Any length that depends on where the owner lives (the taxi, metro
 * or car leg from home) stays `minutes: null`, here and in tests and comments: a real number would give
 * away roughly where home is. The owner fills these in on the page, and the server returns them only
 * after sign-in. Do not "complete" the nulls.
 */

const taxi: LegOption = { id: 'taxi', label: '打车', icon: 'taxi', minutes: null }
const metro: LegOption = { id: 'metro', label: '地铁', icon: 'metro', minutes: null }
const car: LegOption = { id: 'car', label: '开车', icon: 'car', minutes: null }

function fixedLeg(id: string, label: string, minutes: number): Leg {
  return { id, options: [{ id: 'default', label, minutes }] }
}

export const departurePlaces: DeparturePlace[] = [
  {
    id: 'ctu',
    label: '双流机场',
    icon: 'plane',
    plans: [
      {
        id: 'ctu-fly',
        purpose: '坐飞机',
        input: '起飞时间',
        anchor: '起飞',
        legs: [{ id: 'go', arrive: '到机场', options: [taxi] }, fixedLeg('airport', '值机、安检、登机', 120)],
      },
      {
        id: 'ctu-pickup',
        purpose: '接人',
        input: '落地时间',
        anchor: '接到人',
        after: { label: '下飞机、取行李', minutes: 20 },
        legs: [{ id: 'go', arrive: '到机场', options: [car] }, fixedLeg('park', '停车、走到到达口', 10)],
      },
    ],
  },
  {
    id: 'tfu',
    label: '天府机场',
    icon: 'plane',
    plans: [
      {
        id: 'tfu-fly',
        purpose: '坐飞机',
        input: '起飞时间',
        anchor: '起飞',
        legs: [{ id: 'go', arrive: '到机场', options: [taxi, metro] }, fixedLeg('airport', '值机、安检、登机', 120)],
      },
      {
        id: 'tfu-pickup',
        purpose: '接人',
        input: '落地时间',
        anchor: '接到人',
        after: { label: '下飞机、取行李', minutes: 25 },
        legs: [{ id: 'go', arrive: '到机场', options: [car] }, fixedLeg('park', '停车、走到到达口', 15)],
      },
    ],
  },
  {
    id: 'mianyang',
    label: '绵阳',
    icon: 'car',
    plans: [{ id: 'mianyang-drive', input: '到达时间', anchor: '到绵阳', legs: [{ id: 'go', options: [car] }] }],
  },
  {
    id: 'shuangliu-rail',
    label: '双流高铁',
    icon: 'train',
    plans: [
      {
        id: 'shuangliu-rail',
        input: '发车时间',
        anchor: '发车',
        legs: [{ id: 'go', arrive: '到车站', options: [taxi] }, fixedLeg('station', '安检、检票', 20)],
      },
    ],
  },
  {
    id: 'chengdu-east',
    label: '成都东站',
    icon: 'train',
    plans: [
      {
        id: 'chengdu-east-rail',
        input: '发车时间',
        anchor: '发车',
        legs: [{ id: 'go', arrive: '到车站', options: [taxi, metro] }, fixedLeg('station', '安检、检票', 30)],
      },
    ],
  },
]
