import { PokerogueDex } from './data';
import type { MoveSource } from '../../../sim/dex-species';
import { BattleActions } from '../../../sim/battle-actions';
import { Scripts as PokebilitiesScripts } from '../pokebilities/scripts';
import { updatePassive } from './rulesets';
import { Scripts as ChampionsScripts } from '../champions/scripts';
import { Moves as ChampionsMoves } from '../champions/moves';
import { MovesText } from '../../text/moves';

/** Restrictions that don't exist in Pokerogue: these "nonstandard" tags become legal */
const LEGAL_TAGS = ['Past', 'Future', 'Unobtainable', 'LGPE', 'Legends', 'Gigantamax'];

export const Scripts: ModdedBattleScriptsData = {
	gen: 9,
	// passives work like the innate abilities of Pokébilities
	inherit: 'pokebilities',
	// Pokémon Champions stat points (66 in total, 32 per stat) and PP (no PP Ups, 20 PP at most)
	statModify: ChampionsScripts.statModify,
	calculatePP: ChampionsScripts.calculatePP,
	pokemon: {
		...PokebilitiesScripts.pokemon,
		formeChange(speciesId, source, isPermanent, message) {
			const changed = PokebilitiesScripts.pokemon!.formeChange!.call(this, speciesId, source, isPermanent, message);
			// the new forme's passive (Mega Evolution, Gigantamax, but also Cherrim, Aegislash...): like a switch-in,
			// it starts now (Cherrim going back to its base forme sets the sun again with its Drought passive)
			if (changed && this.battle.ruleTable.has('pokeroguepassives')) {
				updatePassive(this.battle, this, this.species, this.isActive);
			}
			return changed;
		},
	},
	field: {
		// like Pokébilities, but an ending Cloud Nine / Air Lock (Mega Evolution, switch-out) no longer suppresses
		// the weather, so abilities like Protosynthesis see the weather come back
		suppressingWeather() {
			for (const pokemon of this.battle.getAllActive()) {
				if (!pokemon || pokemon.fainted || pokemon.ignoringAbility() || pokemon.abilityState.ending) continue;
				if (pokemon.getAbility().suppressWeather) return true;
				if (pokemon.m.innates?.some((k: string) => (
					this.battle.dex.abilities.get(k).suppressWeather && pokemon.volatiles['ability:' + k]
				))) return true;
			}
			return false;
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
			// unlike a Mega Evolution, the G-Max forme's HP counts: new max HP, same percentage of HP
			const maxhp = this.battle.spreadModify(pokemon.species.baseStats, pokemon.set).hp;
			if (maxhp !== pokemon.maxhp && pokemon.species.baseStats.hp !== 1) {
				pokemon.hp = Math.max(1, Math.round(pokemon.hp * maxhp / pokemon.maxhp));
				pokemon.baseMaxhp = pokemon.maxhp = maxhp;
				this.battle.add('-sethp', pokemon, pokemon.getHealth, '[silent]');
			}
			this.battle.add('-message', `${pokemon.name} Gigantamaxed!`);
			pokemon.canTerastallize = null;
			for (const ally of pokemon.side.pokemon) ally.canMegaEvo = false;
			this.battle.runEvent('AfterMega', pokemon);
			return true;
		},
	},
	init() {
		// Moves work like in Pokémon Champions (e.g. Make It Rain: 95% accuracy, -2 Sp. Atk),
		// but every move stays available: Champions' isNonstandard changes are ignored
		for (const [id, data] of Object.entries(ChampionsMoves)) {
			if (!this.data.Moves[id]) continue;
			const base = this.data.Moves[id] as any;
			const changes: { [key: string]: any } = {};
			for (const [key, value] of Object.entries(data as any)) {
				if (['inherit', 'isNonstandard', 'name', 'num'].includes(key)) continue;
				const same = typeof value === 'function' ? value === base[key] :
					JSON.stringify(value) === JSON.stringify(base[key]);
				if (!same) changes[key] = value;
			}
			if (!Object.keys(changes).length) continue;
			const move = this.modData('Moves', id);
			Object.assign(move, changes);
			const text = (MovesText as any)[id]?.champions;
			if (text?.desc) move.desc = text.desc;
			if (text?.shortDesc) move.shortDesc = text.shortDesc;
		}
		for (const id in this.data.Moves) {
			if (this.data.Moves[id].pp > 20) this.modData('Moves', id).pp = 20;
		}

		const gmaxFormes: { [species: string]: string } = {};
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
			const tier = pokerogue.tier;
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
