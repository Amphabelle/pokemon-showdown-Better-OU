import { Items as ChampionsItems } from '../champions/items';
import { Scripts as ChampionsScripts } from '../champions/scripts';
import { Tiers, Banlist } from './tiers';

/** Twin Gambit: Gen 9 mechanics with a few Pokémon Champions changes */
export const Scripts: ModdedBattleScriptsData = {
	gen: 9,
	inherit: 'gen9',
	actions: {
		// Rapid Spin, Knock Off... still have their effect when the user faints (Rocky Helmet, Rough Skin...)
		spreadMoveHit: ChampionsScripts.actions!.spreadMoveHit,
	},
	init() {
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
		// Eject Button no longer prevents the user of a pivoting move (U-turn...) from switching out
		this.modData('Items', 'ejectbutton').onAfterMoveSecondary = (ChampionsItems.ejectbutton as any).onAfterMoveSecondary;
	},
};
