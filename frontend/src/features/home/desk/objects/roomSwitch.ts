import type { TimeOfDay } from '../../domain/timeOfDay'

/** What a light was last told, to tell the time of day switching it from the visitor's hand. */
export type SwitchMemory = { on: boolean; time: TimeOfDay; withRoom: boolean }

export function rememberSwitch(on: boolean, time: TimeOfDay): SwitchMemory {
  return { on, time, withRoom: false }
}

/**
 * A light that the time of day turns on or off changes with the room, over a few seconds:
 * put out at once it would leave the desk dark until the daylight has come up. Under the
 * visitor's hand it answers at once. Called every frame; true while the last change came
 * with the time of day.
 */
export function switchedWithRoom(memory: SwitchMemory, on: boolean, time: TimeOfDay): boolean {
  if (on !== memory.on) memory.withRoom = time !== memory.time
  memory.on = on
  memory.time = time
  return memory.withRoom
}
