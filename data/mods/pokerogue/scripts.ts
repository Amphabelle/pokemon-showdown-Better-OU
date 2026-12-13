import { PokerogueDex } from './data';
import type { MoveSource } from '../../../sim/dex-species';
import { BattleActions } from '../../../sim/battle-actions';
import { Scripts as PokebilitiesScripts } from '../pokebilities/scripts';
import { updatePassive } from './rulesets';

/** Restrictions that don't exist in Pokerogue: these "nonstandard" tags become legal */
const LEGAL_TAGS = ['Past', 'Future', 'Unobtainable', 'LGPE', 'Legends', 'Gigantamax'];
/** Ubers that aren't ND Uber in National Dex (not playable there) */
const EXTRA_UBERS = ['eternatuseternamax'];

export const Scripts: ModdedBattleScriptsData = {
	gen: 9,
	// passives work like the innate abilities of Pokébilities
	inherit: 'pokebilities',
	pokemon: {
		...PokebilitiesScripts.pokemon,
		formeChange(speciesId, source, isPermanent, message) {
			const changed = PokebilitiesScripts.pokemon!.formeChange!.call(this, speciesId, source, isPermanent, message);
			if (changed && isPermanent && this.battle.ruleTable.has('pokeroguepassives')) {
				updatePassive(this.battle, this, this.species, this.isActive);
			}
			return changed;
		},
	},
	actions: {
		canMegaEvo(pokemon) {
			// the Dynamax Band Gigantamaxes with the Mega Evolution button (one Mega Evolution or Gigantamax per team)
			const item = pokemon.getItem();
			if (item.id === 'dynamaxband') return item.megaStone?.[pokemon.baseSpecies.name] || null;
			return BattleActions.prototype.canMegaEvo.call(this, pokemon);
		},
		runMegaEvo(pokemon) {
			if (pokemon.getItem().id !== 'dynamaxband' || !pokemon.canMegaEvo) {
				return BattleActions.prototype.runMegaEvo.call(this, pokemon);
			}
			const speciesid = pokemon.canMegaEvo;
			this.battle.add('-activate', pokemon, 'item: Dynamax Band');
			// a Condition source: no Mega Evolution message
			pokemon.formeChange(speciesid, this.dex.conditions.get('dynamax'), true);
			this.battle.add('-message', `${pokemon.name} Gigantamaxed!`);
			pokemon.canTerastallize = null;
			for (const ally of pokemon.side.pokemon) ally.canMegaEvo = false;
			this.battle.runEvent('AfterMega', pokemon);
			return true;
		},
	},
	init() {
		const gmaxFormes: { [species: string]: string } = {};
		// Pokémon that are Uber / AG in National Dex or in [Gen 9 Champions] National Dex keep that tier
		const champions = this.mod('champions');
		const gen9 = this.mod('gen9');
		const officialNDTier = (id: string) => {
			const tiers = [gen9.species.get(id).natDexTier, champions.species.get(id).natDexTier];
			return tiers.includes('AG') ? 'AG' : tiers.includes('Uber') ? 'Uber' : undefined;
		};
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
			// cosmetic formes (Alcremie colours...) share their base forme's data: a FormatsData entry
			// would make the Dex treat them as special event formes (without their abilities)
			if (dexData.isCosmeticForme) continue;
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
			const ndTier = officialNDTier(pokerogue.gmax ? (dexData.changesFrom || dexData.baseSpecies || id) : id);
			const tier = EXTRA_UBERS.includes(id) ? 'Uber' :
				(ndTier === 'Uber' || ndTier === 'AG') ? ndTier : pokerogue.tier;
			formatsData.tier = tier as TierTypes.Singles;
			formatsData.natDexTier = tier as TierTypes.Singles;
			const species = this.modData('Pokedex', id);
			species.types = pokerogue.types;
			species.baseStats = pokerogue.baseStats;
			species.abilities = pokerogue.abilities;
			(species as any).pokeroguePassive = pokerogue.passive;
			if (pokerogue.gmax) {
				// G-Max formes work like Mega Evolutions: the Dynamax Band changes the forme for the whole battle
				species.battleOnly = dexData.changesFrom || dexData.baseSpecies;
				species.requiredItem = 'Dynamax Band';
				delete (species as any).placeholderFor;
				gmaxFormes[species.battleOnly as string] = dexData.name;
			}
			if (pokerogue.learnset) {
				const learnset: { [moveid: string]: MoveSource[] } = {};
				for (const moveid in pokerogue.learnset) learnset[moveid] = [pokerogue.learnset[moveid] as MoveSource];
				this.data.Learnsets[id] = { learnset };
			}
		}
		// like a Mega Stone: the validator and the client read the Pokémon's G-Max forme from this table
		const dynamaxBand = this.modData('Items', 'dynamaxband');
		dynamaxBand.megaStone = gmaxFormes;
		dynamaxBand.itemUser = Object.keys(gmaxFormes);
	},
};
