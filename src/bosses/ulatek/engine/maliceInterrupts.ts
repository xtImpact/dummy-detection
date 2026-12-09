/**
 * Malice kicks and Malice casts that went off (spec ulatek-rest.md 4.2). A Warden's instance
 * maps to its side of the pull (4.1); the side is named after its tank when one is on it.
 */
import { interruptsMechanic, type InterruptSide } from '../../../engine/kit'
import { MECHANIC, SPELL } from '../definition'
import { wardenSides, type WardenSide } from './wardenSides'

/** `tank:<id>` when a pull tank is on the side, else `instance:<n>`. */
export function maliceSide(side: WardenSide): InterruptSide {
  return {
    key: side.tank !== null ? `tank:${side.tank}` : `instance:${side.instance}`,
    instance: side.instance,
    tank: side.tank,
  }
}

export const maliceInterrupts = interruptsMechanic(MECHANIC.maliceInterrupts, {
  cast: { id: SPELL.malice },
  damageId: SPELL.maliceDamage,
  sides(attempt, encounter) {
    const sides = wardenSides(attempt, encounter)
    return (instance) => {
      const side = sides.side(instance)
      return { side: maliceSide(side), players: side.players }
    }
  },
})
