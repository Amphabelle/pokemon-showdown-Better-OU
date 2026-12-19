export const Conditions: import('../../../sim/dex-conditions').ModdedConditionDataTable = {
	par: {
		inherit: true,
		onBeforeMove(pokemon) {
			// No Full Para Mod: paralysis still halves the Speed, but never stops a Pokémon from moving
			if (this.ruleTable.has('nofullparamod')) return;
			if (this.randomChance(1, 4)) {
				this.add('cant', pokemon, 'par');
				return false;
			}
		},
	},
};
