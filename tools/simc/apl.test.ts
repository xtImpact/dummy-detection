import { describe, expect, it } from 'vitest'
import { combine, listEnds, parseApl, parseEntry, walkApl } from './apl.ts'
import { aplPath, dumpPath, specFile } from './classes.ts'

const APL = `
# comment
actions.precombat=arcane_intellect
actions.precombat+=/variable,name=pre,value=1
actions.precombat+=/frostbolt

actions=call_action_list,name=cds
actions+=/run_action_list,name=aoe,if=active_enemies>2
actions+=/call_action_list,name=st,if=buff.a.up
actions+=/ice_lance

actions.cds=potion
actions.cds+=/icy_veins,if=buff.b.down
actions.cds+=/variable,name=twice,value=1
actions.cds+=/variable,name=twice,value=2
actions.cds+=/variable,name=guarded,value=3,if=x
actions.cds+=/variable,name=adds,op=add,value=3
actions.cds+=/variable,name=burst,op=set,value=talent.x&buff.c.up

actions.aoe=blizzard
actions.aoe+=/frostbolt

actions.st=strict_sequence,name=combo:flurry:ice_lance
actions.st+=/frostbolt,if=buff.c.up
actions.st+=/frostbolt
`

describe('priority lists', () => {
  it('parses entries and options', () => {
    expect(parseEntry('frostbolt,if=a=b,target_if=min:x,junk')).toEqual({
      action: 'frostbolt',
      options: { if: 'a=b', target_if: 'min:x' },
      sequence: [],
    })
    expect(parseEntry('sequence,name=s:a:b').sequence).toEqual(['a', 'b'])
  })

  it('groups lines into lists', () => {
    const lists = parseApl(APL)
    expect([...lists.keys()]).toEqual(['precombat', 'default', 'cds', 'aoe', 'st'])
    expect(lists.get('default')!.map((e) => e.action)).toEqual(['call_action_list', 'run_action_list', 'call_action_list', 'ice_lance'])
  })

  it('combines conditions', () => {
    expect(combine('', '')).toBe('')
    expect(combine('a', '')).toBe('a')
    expect(combine('', 'b')).toBe('b')
    expect(combine('a', 'b')).toBe('(a)&(b)')
  })

  it('knows which lists end', () => {
    const lists = parseApl(APL)
    const fillers = new Set(['frostbolt'])
    expect(listEnds(lists, 'st', ['default'], fillers)).toBe(true)
    expect(listEnds(lists, 'st', ['default', 'st'], fillers)).toBe(false)
    expect(listEnds(lists, 'cds', ['default'], fillers)).toBe(false)
    expect(listEnds(lists, 'st', ['default'], new Set())).toBe(false)
  })

  it('walks the default list', () => {
    const walked = walkApl(parseApl(APL), new Set(['frostbolt']))
    expect(walked.actions).toEqual({
      icy_veins: ['buff.b.down'],
      blizzard: ['active_enemies>2'],
      // aoe is run: what follows only runs when its if was false
      frostbolt: ['active_enemies>2', '((!(active_enemies>2))&(buff.a.up))&(buff.c.up)', '(!(active_enemies>2))&(buff.a.up)'],
      flurry: ['(!(active_enemies>2))&(buff.a.up)'],
      ice_lance: ['(!(active_enemies>2))&(buff.a.up)', '(!(active_enemies>2))&(!(buff.a.up))'],
    })
    expect(walked.variables).toEqual({ pre: '1', burst: 'talent.x&buff.c.up' })
  })

  it('stops after an unconditional run or ending call', () => {
    const lists = parseApl('actions=run_action_list,name=x\nactions+=/frostbolt\nactions.x=ice_lance')
    expect(walkApl(lists, new Set()).actions).toEqual({ ice_lance: [''] })
  })

  it('names the files', () => {
    expect(specFile('BeastMastery')).toBe('beast_mastery')
    expect(dumpPath('DeathKnight')).toBe('SpellDataDump/deathknight.txt')
    expect(aplPath('Hunter', 'BeastMastery')).toBe('ActionPriorityLists/default/hunter_beast_mastery.simc')
  })
})
