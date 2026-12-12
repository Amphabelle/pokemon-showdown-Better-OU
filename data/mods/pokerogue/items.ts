export const Items: import('../../../sim/dex-items').ModdedItemDataTable = {
	dynamaxband: {
		name: "Dynamax Band",
		spritenum: 0,
		desc: "If held by a Pokemon that has a G-Max forme, it Gigantamaxes when it enters the battle " +
			"and stays Gigantamaxed until the end of the battle. Dynamax is not possible.",
		shortDesc: "Holder Gigantamaxes for the whole battle (like a Mega Evolution).",
		onSwitchInPriority: -1,
		onSwitchIn(pokemon) {
			if (!pokemon.isActive || pokemon.transformed) return;
			const gmax = this.dex.species.get(`${pokemon.baseSpecies.name}-Gmax`);
			if (!gmax.exists || gmax.requiredItem !== 'Dynamax Band') return;
			this.add('-activate', pokemon, 'item: Dynamax Band');
			pokemon.formeChange(gmax, null, true);
			pokemon.canTerastallize = null;
			this.add('-message', `${pokemon.name} Gigantamaxed!`);
		},
		onTakeItem(item, source) {
			const gmax = this.dex.species.get(`${source.baseSpecies.baseSpecies}-Gmax`);
			return !(gmax.exists && gmax.requiredItem === 'Dynamax Band');
		},
		num: -2001,
		gen: 9,
	},
};
