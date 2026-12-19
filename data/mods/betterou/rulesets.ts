export const Rulesets: import('../../../sim/dex-formats').ModdedFormatDataTable = {
	levelclausemod: {
		effectType: 'Rule',
		name: 'Level Clause Mod',
		desc: "Stat Points work like in Pok&eacute;mon Champions (32 per stat, 66 in total, IVs always 31): stats depend on the Pok&eacute;mon's level, which need not be 50.",
		onBegin() {
			this.add('rule', "Level Clause Mod: Stat Points as in Pokémon Champions (max 32 per stat, 66 in total), IVs are always 31.");
		},
		// Implemented in the Champions statModify (mods/champions/scripts.ts), used by data/mods/betterou/scripts.ts
	},
};
