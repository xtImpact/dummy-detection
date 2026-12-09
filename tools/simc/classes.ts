/** Classes and the specs that have a SimulationCraft priority list (spec compare.md 9). */
export const SIMC_CLASSES: { class: string; specs: string[] }[] = [
  { class: 'DeathKnight', specs: ['Blood', 'Frost', 'Unholy'] },
  { class: 'DemonHunter', specs: ['Devourer', 'Havoc', 'Vengeance'] },
  { class: 'Druid', specs: ['Balance', 'Feral', 'Guardian'] },
  { class: 'Evoker', specs: ['Augmentation', 'Devastation'] },
  { class: 'Hunter', specs: ['BeastMastery', 'Marksmanship', 'Survival'] },
  { class: 'Mage', specs: ['Arcane', 'Fire', 'Frost'] },
  { class: 'Monk', specs: ['Brewmaster', 'Windwalker'] },
  { class: 'Paladin', specs: ['Protection', 'Retribution'] },
  { class: 'Priest', specs: ['Shadow'] },
  { class: 'Rogue', specs: ['Assassination', 'Outlaw', 'Subtlety'] },
  { class: 'Shaman', specs: ['Elemental', 'Enhancement'] },
  { class: 'Warlock', specs: ['Affliction', 'Demonology', 'Destruction'] },
  { class: 'Warrior', specs: ['Arms', 'Fury', 'Protection'] },
]

/** 'DeathKnight' → 'deathknight' */
export function classFile(className: string): string {
  return className.replace(/\s+/g, '').toLowerCase()
}

/** 'BeastMastery' → 'beast_mastery' */
export function specFile(specName: string): string {
  return specName.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase()
}

export function dumpPath(className: string): string {
  return `SpellDataDump/${classFile(className)}.txt`
}

export function aplPath(className: string, specName: string): string {
  return `ActionPriorityLists/default/${classFile(className)}_${specFile(specName)}.simc`
}
