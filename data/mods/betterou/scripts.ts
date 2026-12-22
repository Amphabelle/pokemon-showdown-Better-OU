import { Moves as ChampionsMoves } from '../champions/moves';
import { MovesText } from '../../text/moves';
import { Moves as BetterOUMoves } from './moves';
import { NewAbilities, NewMoves, BannedAbilities, BannedMoves, PlayableFormes, Tiers, Banlist } from './boosts';
import { Scripts as ChampionsScripts } from '../champions/scripts';

/** Moves changed by this mod's moves.ts (read now: the Dex later adds every inherited move to that table) */
const OWN_MOVES = new Set(Object.keys(BetterOUMoves));

/** Moves every Pokémon can learn in Better OU */
const UNIVERSAL_MOVES = [
	'hiddenpower', 'return', 'frustration', 'protect', 'rest', 'substitute', 'toxic',
	'facade', 'sleeptalk', 'terablast', 'naturalgift',
];

/** Legacy restrictions are removed: these "nonstandard" tags become legal */
const LEGACY_TAGS = ['Past', 'Future', 'Unobtainable', 'LGPE', 'Legends'];

/** Pokémon that share each other's learnsets ("Gender's legacy") */
const SHARED_LEARNSETS = [
	['meowstic', 'meowsticf'],
];

/** [from, to]: "to" also gets every move of "from", but not the other way round ("Moves of both Eevee":
 * only Eevee-Starter gets the moves of both Eevee, so Eevee's evolutions don't inherit Starter's moves) */
const ONE_WAY_LEARNSETS = [
	['eevee', 'eeveestarter'],
];

export const Scripts: ModdedBattleScriptsData = {
	gen: 9,
	// Champions PP: no PP Ups (a 20 PP move has 20 PP in battle, not 32)
	pokemon: {
		formeChange: ChampionsScripts.pokemon?.formeChange,
	},
	// Stat Points like Pokémon Champions National Dex (see the 'Level Clause Mod' rule)
	statModify: ChampionsScripts.statModify,
	calculatePP(move, ppUps) {
		return move.noPPBoosts ? move.pp : (move.pp / 5 + 1) * 4;
	},
	init() {
		// Moves work like in Pokémon Champions (e.g. Make It Rain: 95% accuracy, -2 Sp. Atk),
		// but Better OU keeps every move: Champions' isNonstandard changes are ignored
		for (const [id, data] of Object.entries(ChampionsMoves)) {
			if (OWN_MOVES.has(id) || !this.data.Moves[id]) continue;
			// only what Champions changes (its table may already be merged with the base data)
			const base = this.data.Moves[id] as any;
			const changes: { [key: string]: any } = {};
			for (const [key, value] of Object.entries(data as any)) {
				if (['inherit', 'isNonstandard', 'name', 'num'].includes(key)) continue;
				const same = typeof value === 'function' ? value === base[key] :
					JSON.stringify(value) === JSON.stringify(base[key]);
				if (same) continue;
				if (value && typeof value === 'object' && !Array.isArray(value) && (value as any).inherit) {
					// partial change of an effect (e.g. Encore's condition): keep the rest of the base effect
					const merged: any = { ...(base[key] || {}), ...(value as any) };
					delete merged.inherit;
					changes[key] = merged;
				} else {
					changes[key] = value;
				}
			}
			if (!Object.keys(changes).length) continue;
			const move = this.modData('Moves', id);
			Object.assign(move, changes);
			const text = (MovesText as any)[id]?.champions;
			if (text?.desc) move.desc = text.desc;
			if (text?.shortDesc) move.shortDesc = text.shortDesc;
		}
		// Champions PP: no move has more than 20 PP
		for (const id in this.data.Moves) {
			if (this.data.Moves[id].pp > 20) this.modData('Moves', id).pp = 20;
		}
		// Legacy: remove generation/event restrictions on Pokémon, moves, abilities and items
		for (const id in this.data.FormatsData) {
			const data = this.data.FormatsData[id];
			if (data.isNonstandard && LEGACY_TAGS.includes(data.isNonstandard)) {
				const formatsData = this.modData('FormatsData', id);
				formatsData.isNonstandard = null;
				if (formatsData.tier === 'Illegal') formatsData.tier = '(PU)';
				if (formatsData.natDexTier === 'Illegal') formatsData.natDexTier = '(PU)';
			}
		}
		for (const table of ['Moves', 'Abilities', 'Items'] as const) {
			for (const id in this.data[table]) {
				const entry = this.data[table][id] as { isNonstandard?: Nonstandard | null, isMax?: unknown };
				if (entry.isMax) continue;
				if (entry.isNonstandard && LEGACY_TAGS.includes(entry.isNonstandard)) {
					this.modData(table, id).isNonstandard = null;
				}
			}
		}
		// B.O.U. tiers (shown in the teambuilder)
		// Every Pokémon on the 'Tiering and Boosts' sheet is released
		for (const id in Tiers) {
			if (!this.data.FormatsData[id]) continue;
			const formatsData = this.modData('FormatsData', id);
			if (Tiers[id] === 'Untiered') {
				if (['Illegal', 'Unreleased'].includes(formatsData.tier!)) formatsData.tier = '(PU)';
				if (['Illegal', 'Unreleased'].includes(formatsData.natDexTier!)) formatsData.natDexTier = '(PU)';
			} else {
				formatsData.tier = Tiers[id] as any;
				formatsData.natDexTier = Tiers[id] as any;
			}
		}

		// Pokémon that are neither on the sheet nor banned on the Banlist tab don't exist in Better OU
		const banned = new Set(Banlist.map(name => this.toID(name.replace(/-Base$/, ''))));
		for (const id in this.data.Pokedex) {
			const species = this.data.Pokedex[id];
			if (Tiers[id] || species.isNonstandard === 'CAP' || species.isNonstandard === 'Custom') continue;
			// Megas, Primals and battle-only formes are chosen through their base Pokémon
			if (/^(Mega|Primal)/.test(species.forme || '') || species.battleOnly) continue;
			const baseId = this.toID(species.baseSpecies);
			if (Tiers[baseId] || banned.has(id) || banned.has(baseId)) continue;
			if (!this.data.FormatsData[id]) this.data.FormatsData[id] = {};
			const formatsData = this.modData('FormatsData', id);
			formatsData.tier = 'Illegal';
			formatsData.natDexTier = 'Illegal';
		}

		// Battle-only formes with their own row on the sheet (Aegislash-Blade, Darmanitan-Zen...) can start the battle
		// as themselves: they get their own tier, abilities (below) and a movepool starting from their base forme's
		for (const id of PlayableFormes) {
			const data = this.data.Pokedex[id];
			if (!data?.battleOnly) continue;
			(this.modData('Pokedex', id) as any).betterOUPlayable = true;
			if (!this.data.FormatsData[id]) this.data.FormatsData[id] = {};
			const formatsData = this.modData('FormatsData', id);
			const tier = Tiers[id] && Tiers[id] !== 'Untiered' ? Tiers[id] : '(PU)';
			formatsData.tier = tier as any;
			formatsData.natDexTier = tier as any;
			formatsData.isNonstandard = null;

			const learnset: { [move: string]: any[] } = { ...this.data.Learnsets[id]?.learnset };
			const queue = [this.toID(Array.isArray(data.battleOnly) ? data.battleOnly[0] : data.battleOnly)];
			const seen = new Set<string>();
			while (queue.length) {
				const parentId = queue.shift()!;
				if (!parentId || seen.has(parentId)) continue;
				seen.add(parentId);
				const parent: any = this.data.Pokedex[parentId];
				const parentLearnset: { [move: string]: any[] } | undefined = this.data.Learnsets[parentId]?.learnset;
				for (const move in parentLearnset || {}) {
					if (!learnset[move]) learnset[move] = [...parentLearnset![move]];
				}
				if (!parent) continue;
				if (parent.changesFrom) queue.push(this.toID(parent.changesFrom));
				else if (!parentLearnset && parent.baseSpecies !== parent.name) queue.push(this.toID(parent.baseSpecies));
				if (parent.prevo) queue.push(this.toID(parent.prevo));
			}
			this.data.Learnsets[id] = { ...this.data.Learnsets[id], learnset };
		}

		// Moves given to everyone
		for (const id in this.data.Learnsets) {
			const learnset = this.data.Learnsets[id].learnset;
			if (!learnset) continue;
			const entry = this.modData('Learnsets', id);
			const ls = entry.learnset!;
			// Legacy: event incompatibilities are removed, event moves can be combined freely
			if (entry.eventOnly) entry.eventOnly = false;
			// Every move can also be learned without any restriction ('9M'): moves from different sources
			// (egg moves, events, older generations...) never conflict with each other
			for (const move in ls) {
				if (!ls[move].includes('9M')) ls[move] = [...ls[move], '9M'];
			}
			for (const move of UNIVERSAL_MOVES) {
				if (!ls[move]) ls[move] = ['9M'];
			}
			// All Pokémon which possess the move Hail can use Snowscape
			if (ls['hail'] && !ls['snowscape']) ls['snowscape'] = ['9M'];
		}

		// New moves
		for (const id in NewMoves) {
			if (!this.data.Learnsets[id]) this.data.Learnsets[id] = { learnset: {} };
			const entry = this.modData('Learnsets', id);
			if (!entry.learnset) entry.learnset = {};
			const sheetMoves: string[] = [];
			for (const move of NewMoves[id]) {
				if (!entry.learnset[move]) entry.learnset[move] = ['9M'];
				else if (!entry.learnset[move].includes('9M')) entry.learnset[move] = [...entry.learnset[move], '9M'];
				else continue;
				sheetMoves.push(move);
			}
			if (this.data.Pokedex[id]) (this.modData('Pokedex', id) as any).betterOUSheetMoves = sheetMoves;
		}
		for (const group of SHARED_LEARNSETS) {
			const union: { [move: string]: true } = {};
			for (const id of group) {
				for (const move in this.data.Learnsets[id]?.learnset || {}) union[move] = true;
			}
			for (const id of group) {
				const ls = this.modData('Learnsets', id).learnset!;
				for (const move in union) if (!ls[move]) ls[move] = ['9M'];
			}
		}

		for (const [from, to] of ONE_WAY_LEARNSETS) {
			const ls = this.modData('Learnsets', to).learnset!;
			for (const move in this.data.Learnsets[from]?.learnset || {}) if (!ls[move]) ls[move] = ['9M'];
		}

		// Moves with a cross on the sheet are removed from the Pokémon's movepool.
		// (For Megas, whose movepool is their base forme's, the format's validator forbids them instead.)
		for (const id in BannedMoves) {
			const species = this.data.Pokedex[id];
			if (!species || /^(Mega|Primal)/.test(species.forme || '')) continue;
			// The forme gets its own complete movepool, so it no longer inherits the moves of its base forme
			const ownLearnset: { [move: string]: any } = {};
			for (let parentId: string | undefined = id; parentId;) {
				const parent: any = this.data.Pokedex[parentId];
				const parentLearnset: { [move: string]: any[] } = this.data.Learnsets[parentId]?.learnset || {};
				for (const move in parentLearnset) {
					if (!ownLearnset[move]) ownLearnset[move] = [...parentLearnset[move]];
				}
				parentId = parent?.changesFrom && parent.baseSpecies !== 'Kyurem' ? this.toID(parent.changesFrom) : undefined;
			}
			for (const move of BannedMoves[id]) delete ownLearnset[move];
			this.data.Learnsets[id] = { ...this.data.Learnsets[id], learnset: ownLearnset };
			if (species.changesFrom && species.baseSpecies !== 'Kyurem') this.modData('Pokedex', id).changesFrom = undefined;
		}

		// New abilities: extra slots are added after the official ones
		for (const id in NewAbilities) {
			if (!this.data.Pokedex[id]) continue;
			const species = this.modData('Pokedex', id);
			const abilities: { [slot: string]: string } = { ...species.abilities };
			const owned = new Set(Object.values(abilities));
			let slot = 2;
			for (const ability of NewAbilities[id]) {
				if (owned.has(ability)) continue;
				while (abilities[`${slot}`]) slot++;
				abilities[`${slot}`] = ability;
				owned.add(ability);
			}
			species.abilities = abilities as any;
		}
		for (const id in BannedAbilities) {
			if (!this.data.Pokedex[id]) continue;
			const species = this.modData('Pokedex', id);
			const kept = Object.values(species.abilities as { [slot: string]: string })
				.filter(a => !BannedAbilities[id].includes(a));
			if (!kept.length) continue;
			species.abilities = Object.fromEntries(kept.map((a, i) => [i === 0 ? '0' : `${i + 1}`, a])) as any;
		}
	},
};
