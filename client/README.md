# Interface Showdown pour Better OU

L'interface (client) est dans son propre dépôt : [Amphabelle/pokemon-showdown-client-bou](https://github.com/Amphabelle/pokemon-showdown-client-bou), branche `better-ou`.
C'est un fork de [smogon/pokemon-showdown-client](https://github.com/smogon/pokemon-showdown-client) avec nos changements (teambuilder BOU et Pokerogue, infobulles, passifs, Gigamax, mots de passe, site des replays).

Ce dossier ne garde que des images copiées dans le client à l'installation : `betterou-bg.jpg` (fond du site) et `dynamax-band.png`.

## Modifier le client

Modifie les fichiers du dépôt du client sur la branche `better-ou` (le crayon de GitHub suffit).
Le workflow « Better OU build » de ce dépôt compile alors le serveur et le client ensemble (`tools/better-ou/build-release.sh` du dépôt du serveur),
et le serveur installe le résultat tout seul en 15 à 20 minutes, comme pour un changement du serveur.

Les données BOU et Pokerogue du teambuilder (talents, attaques, tiers…) ne sont pas dans le client :
`build-tools/build-betterou` (dans le client) les lit dans le serveur au moment de la compilation.

## Compiler le client

Il faut Node.js 22.18 ou plus récent.

```
git clone -b better-ou https://github.com/Amphabelle/pokemon-showdown-client-bou.git
cd pokemon-showdown-client-bou
git clone -b better-ou https://github.com/Amphabelle/pokemon-showdown-Better-OU.git caches/pokemon-showdown
(cd caches/pokemon-showdown && npm install && node build)
node build full --no-update
```

L'interface compilée se trouve dans `play.pokemonshowdown.com/`.

## Tester en local

```
python3 /chemin/vers/pokemon-showdown-Better-OU/tools/better-ou/serve-client.py play.pokemonshowdown.com 8080 8000 127.0.0.1
```

Puis ouvre `http://127.0.0.1:8080/` (le serveur Better OU doit tourner sur le port 8000).
