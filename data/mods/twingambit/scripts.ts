import { Items as ChampionsItems } from '../champions/items';
import { Scripts as ChampionsScripts } from '../champions/scripts';

/** Twin Gambit: Gen 9 mechanics with a few Pokémon Champions changes */
export const Scripts: ModdedBattleScriptsData = {
	gen: 9,
	inherit: 'gen9',
	actions: {
		// Rapid Spin, Knock Off... still have their effect when the user faints (Rocky Helmet, Rough Skin...)
		spreadMoveHit: ChampionsScripts.actions!.spreadMoveHit,
	},
	init() {
		// Eject Button no longer prevents the user of a pivoting move (U-turn...) from switching out
		this.modData('Items', 'ejectbutton').onAfterMoveSecondary = (ChampionsItems.ejectbutton as any).onAfterMoveSecondary;
	},
};
