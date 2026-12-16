export const Items: import('../../../sim/dex-items').ModdedItemDataTable = {
	dynamaxband: {
		name: "Dynamax Band",
		spritenum: 0,
		desc: "If held by a Pokemon that has a G-Max forme, it can Gigantamax (like a Mega Evolution) " +
			"and stays Gigantamaxed until the end of the battle. Dynamax is not possible.",
		shortDesc: "Holder can Gigantamax for the whole battle, like a Mega Evolution.",
		onTakeItem(item, source) {
			return !item.megaStone?.[source.baseSpecies.name] && !source.species.name.endsWith('-Gmax');
		},
		num: -2001,
		gen: 9,
	},
};
