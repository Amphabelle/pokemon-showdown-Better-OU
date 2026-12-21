export const Rulesets: import('../../../sim/dex-formats').ModdedFormatDataTable = {
	levelclausemod: {
		effectType: 'Rule',
		name: 'Level Clause Mod',
		desc: "Stat Points work like in Pok&eacute;mon Champions (32 per stat, 67 in total, IVs always 31): stats depend on the Pok&eacute;mon's level, which need not be 50.",
		// Implemented in the Champions statModify (mods/champions/scripts.ts), used by data/mods/betterou/scripts.ts
	},
	// Still enforced through Evasion Clause, but no longer listed one by one
	evasionabilitiesclause: { inherit: true, onBegin() {} },
	evasionitemsclause: { inherit: true, onBegin() {} },
	evasionmovesclause: { inherit: true, onBegin() {} },
	// Still enforced through Dry Pass Clause, which is the only Baton Pass rule announced
	batonpassstatclause: { inherit: true, onBegin() {} },
	batonpassstattrapclause: { inherit: true, onBegin() {} },
	drypassclause: {
		inherit: true,
		name: 'Dry Pass Clause',
		onBegin() {
			this.add('rule', 'Dry Pass Clause: Baton Pass can\'t be combined with stat boosting, trapping, recovery or Substitute');
		},
	},
};
