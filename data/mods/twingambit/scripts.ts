import { applyChampions, applyChampionsLearnsets } from '../betterou/champions';
import { Conditions as TwinGambitConditions } from './conditions';
import { Scripts as ChampionsScripts } from '../champions/scripts';
import { Tiers, Banlist } from './tiers';

/** Entries of this mod's own files (read now: the Dex then adds the inherited ones) */
const OWN_ENTRIES = new Set(Object.keys(TwinGambitConditions));

// everything Champions changes in the battle engine, except that it removes Terastallization
const { canTerastallize: _noTera, ...championsActions } = ChampionsScripts.actions!;

/** Twin Gambit: mechanics of Pokémon Champions, with Terastallization and Z-Moves */
export const Scripts: ModdedBattleScriptsData = {
	gen: 9,
	inherit: 'gen9',
	pokemon: ChampionsScripts.pokemon,
	actions: championsActions,
	getTarget: ChampionsScripts.getTarget,
	getRandomTarget: ChampionsScripts.getRandomTarget,
	// Stat Points (see the 'Level Clause Mod' rule)
	statModify: ChampionsScripts.statModify,
	// no PP Ups (a 20 PP move has 24 PP in battle, not 32)
	calculatePP: ChampionsScripts.calculatePP,
	init() {
		// Moves, abilities, items and status conditions work like in Pokémon Champions
		applyChampions(this, OWN_ENTRIES);
		for (const id in this.data.Moves) {
			if (this.data.Moves[id].pp > 20) this.modData('Moves', id).pp = 20;
		}
		applyChampionsLearnsets(this);
		// Draft tiers of the sheet (S, A, B...), banned Pokémon are Uber. Everything on the sheet can be used,
		// Mega Evolutions of Legends: Z-A and Champions included
		const release = (table: 'FormatsData' | 'Items' | 'Abilities', id: string) => {
			if (!this.data[table][id]?.isNonstandard) return;
			// (National Dex accepts "Past" Pokémon, but looks for "Past" items in the older games)
			this.modData(table, id).isNonstandard = table === 'Items' ? null : 'Past';
		};
		for (const id in Tiers) {
			const species = this.data.Pokedex[id];
			if (!species) continue;
			if (!this.data.FormatsData[id]) this.data.FormatsData[id] = {};
			release('FormatsData', id);
			for (const item of [species.requiredItem, ...(species.requiredItems || [])]) {
				if (item) release('Items', this.toID(item));
			}
			for (const ability of Object.values(species.abilities)) release('Abilities', this.toID(ability));
			const formatsData = this.modData('FormatsData', id);
			formatsData.tier = Tiers[id] as any;
			formatsData.natDexTier = Tiers[id] as any;
		}
		for (const name of Banlist) {
			const id = this.toID(name.replace(/-Base$/, ''));
			if (!this.data.Pokedex[id] || !this.data.FormatsData[id]) continue;
			const formatsData = this.modData('FormatsData', id);
			formatsData.tier = 'Uber';
			formatsData.natDexTier = 'Uber';
		}
	},
};
