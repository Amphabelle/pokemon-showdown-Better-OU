#!/usr/bin/env node
/**
 * Better OU: compiles only data/mods/betterou/boosts.ts (the data generated from the
 * sheet) into dist/. Much lighter than a full `node build` on small servers.
 */
'use strict';
const path = require('path');
process.chdir(path.resolve(__dirname, '../..'));
require('esbuild').buildSync({
	entryPoints: ['data/mods/betterou/boosts.ts'],
	outdir: './dist',
	outbase: '.',
	format: 'cjs',
	tsconfig: './tsconfig.json',
	sourcemap: true,
});
