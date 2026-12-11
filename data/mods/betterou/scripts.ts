import { NewAbilities, NewMoves, BannedAbilities, Tiers } from './boosts';

/** Moves every Pokémon can learn in Better OU */
const UNIVERSAL_MOVES = [
	'hiddenpower', 'return', 'frustration', 'protect', 'rest', 'substitute', 'toxic',
	'facade', 'sleeptalk', 'terablast', 'naturalgift',
];

/** Legacy restrictions are removed: these "nonstandard" tags become legal */
const LEGACY_TAGS = ['Past', 'Future', 'Unobtainable', 'LGPE', 'Legends'];

/** Pokémon that share each other's learnsets ("Gender's legacy", "Moves of both Eevee") */
const SHARED_LEARNSETS = [
	['meowstic', 'meowsticf'],
	['eevee', 'eeveestarter'],
];

export const Scripts: ModdedBattleScriptsData = {
	gen: 9,
	init() {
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

		// Moves given to everyone
		for (const id in this.data.Learnsets) {
			const learnset = this.data.Learnsets[id].learnset;
			if (!learnset) continue;
			const entry = this.modData('Learnsets', id);
			const ls = entry.learnset!;
			// Legacy: event incompatibilities are removed, event moves can be combined freely
			if (entry.eventOnly) entry.eventOnly = false;
			for (const move in ls) {
				if (ls[move].some((source: string) => source.charAt(1) === 'S') && !ls[move].includes('9M')) {
					ls[move] = [...ls[move], '9M'];
				}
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
			for (const move of NewMoves[id]) {
				if (!entry.learnset[move]) entry.learnset[move] = ['9M'];
				else if (!entry.learnset[move].includes('9M')) entry.learnset[move] = [...entry.learnset[move], '9M'];
			}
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
