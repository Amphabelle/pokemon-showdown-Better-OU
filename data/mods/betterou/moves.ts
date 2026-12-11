export const Moves: import('../../../sim/dex-moves').ModdedMoveDataTable = {
	batonpass: {
		inherit: true,
		// Dry Pass: Baton Pass only switches out, it passes nothing
		// (no stat changes, Substitute, Aqua Ring, etc.)
		desc: "The user is replaced with another Pokemon in its party. Nothing is passed to the replacement (Dry Pass).",
		shortDesc: "User switches out. Passes nothing (Dry Pass).",
		selfSwitch: true,
	},
};
