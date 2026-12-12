import { PokerogueDex } from './data';
import type { MoveSource } from '../../../sim/dex-species';

/** Restrictions that don't exist in Pokerogue: these "nonstandard" tags become legal */
const LEGAL_TAGS = ['Past', 'Future', 'Unobtainable', 'LGPE', 'Legends', 'Gigantamax'];

export const Scripts: ModdedBattleScriptsData = {
	gen: 9,
	init() {
		for (const table of ['Moves', 'Abilities', 'Items'] as const) {
			for (const id in this.data[table]) {
				const entry = this.data[table][id] as { isNonstandard?: Nonstandard | null, isMax?: unknown };
				if (entry.isMax) continue;
				if (entry.isNonstandard && LEGAL_TAGS.includes(entry.isNonstandard)) {
					this.modData(table, id).isNonstandard = null;
				}
			}
		}

		for (const id in this.data.Pokedex) {
			const dexData = this.data.Pokedex[id];
			const pokerogue = PokerogueDex[id];
			if (!this.data.FormatsData[id]) this.data.FormatsData[id] = {};
			const formatsData = this.modData('FormatsData', id);
			if (!pokerogue) {
				// not in Pokerogue: only the battle-only formes of its Pokémon stay (Aegislash-Blade...),
				// Mega Evolutions and Primal Reversions must be in Pokerogue
				if (dexData.battleOnly && !dexData.requiredItem && !dexData.requiredItems) {
					if (formatsData.isNonstandard && LEGAL_TAGS.includes(formatsData.isNonstandard)) {
						formatsData.isNonstandard = null;
					}
				} else {
					formatsData.isNonstandard = 'Custom';
					formatsData.tier = 'Illegal';
					formatsData.natDexTier = 'Illegal';
				}
				continue;
			}
			formatsData.isNonstandard = null;
			formatsData.tier = pokerogue.tier;
			formatsData.natDexTier = pokerogue.tier;
			const species = this.modData('Pokedex', id);
			species.types = pokerogue.types;
			species.baseStats = pokerogue.baseStats;
			species.abilities = pokerogue.abilities;
			if (pokerogue.gmax) {
				// G-Max formes work like Mega Evolutions: the Dynamax Band changes the forme for the whole battle
				species.battleOnly = dexData.changesFrom || dexData.baseSpecies;
				species.requiredItem = 'Dynamax Band';
				delete (species as any).placeholderFor;
			}
			if (pokerogue.learnset) {
				const learnset: { [moveid: string]: MoveSource[] } = {};
				for (const moveid in pokerogue.learnset) learnset[moveid] = [pokerogue.learnset[moveid] as MoveSource];
				this.data.Learnsets[id] = { learnset };
			}
		}
	},
};
