import { BASE_RADIUS } from './dimensions'
import { arc, turned } from './geometry'

/** The flat top the switch and the arm's post sit on. */
export const BASE_TOP = 0.0246

/** A heavy turned foot: a straight flank, a soft shoulder and a flat top. */
export function createBase() {
  return turned(
    [
      [0.064, 0.0022],
      [BASE_RADIUS - 0.0012, 0.0022],
      [BASE_RADIUS - 0.0003, 0.0026],
      [BASE_RADIUS, 0.0036],
      [BASE_RADIUS, 0.0122],
      ...arc([BASE_RADIUS - 0.0125, 0.0122], [0.0125, 0.0118], 8, 90, 7),
      [0.045, BASE_TOP - 0.0002],
      [0.025, BASE_TOP],
      [0, BASE_TOP],
    ],
    72,
  )
}

/** The rubber ring it stands on, set back from the edge. */
export const createFoot = () => turned([[0.06, 0], [0.0688, 0], [0.0694, 0.0006], [0.0694, 0.0026]], 48)

/** The steel ring around the switch. */
export const createBezel = () => turned([[0.0108, -0.0004], [0.0108, 0.0008], [0.0103, 0.0014], [0.0092, 0.0014], [0.0088, 0.001], [0.0088, -0.0004]], 36)

/** The push switch; it goes in when the lamp is on. */
export const createButton = () => turned([[0.0085, -0.006], [0.0085, 0.0026], ...arc([0.0073, 0.0026], [0.0012, 0.0012], 0, 90, 4), [0.004, 0.0035], [0, 0.0033]], 32)
