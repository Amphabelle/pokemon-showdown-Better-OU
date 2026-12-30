#!/usr/bin/env node
/**
 * Better OU: compiles only data/mods/betterou/boosts.ts and data/mods/twingambit/tiers.ts
 * (the data generated from the sheets) into dist/. Much lighter than a full `node build` on small servers.
 */
'use strict';
const path = require('path');
process.chdir(path.resolve(__dirname, '../..'));
require('esbuild').buildSync({
	entryPoints: ['data/mods/betterou/boosts.ts', 'data/mods/twingambit/tiers.ts'],
	outdir: './dist',
	outbase: '.',
	format: 'cjs',
	tsconfig: './tsconfig.json',
	sourcemap: true,
});
