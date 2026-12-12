# Interface Showdown pour Better OU

L'interface officielle de Showdown ne lit pas les mods personnalisés : sans ce patch, le Teambuilder affiche les données National Dex classiques.
`betterou-client.patch` ajoute au client [smogon/pokemon-showdown-client](https://github.com/smogon/pokemon-showdown-client) :

- `build-tools/build-betterou` : génère la table `gen9betterou` du Teambuilder (utilisée par les formats BOU, BUU… et Multi BOU) (talents, capacités, tiers B.O.U., légalité Legacy, objets, description de Dry Pass) à partir du mod `betterou` de ce dépôt. Il est lancé automatiquement par `node build full`.
- l'affichage des talents ajoutés par Better OU (section « Better OU abilities ») ;
- la reconnaissance des formats BOU (`gen9bou`, `gen9buu`… `gen9multibou`) dans le Teambuilder.

## Compiler le client

Il faut Node.js 22.18 ou plus récent.

```
git clone https://github.com/smogon/pokemon-showdown-client.git
cd pokemon-showdown-client
git checkout e6e9bf8   # version sur laquelle le patch a été fait (facultatif)
git apply /chemin/vers/pokemon-showdown-Better-OU/client/betterou-client.patch
git clone -b better-ou https://github.com/Amphabelle/pokemon-showdown-Better-OU.git caches/pokemon-showdown
(cd caches/pokemon-showdown && npm install)
node build full --no-update
```

L'interface compilée se trouve dans `play.pokemonshowdown.com/`.

## Tester en local

```
cd play.pokemonshowdown.com
python3 -m http.server 8080 --bind 127.0.0.1
```

Puis ouvre `http://127.0.0.1:8080/testclient-old.html?~~localhost:8000` (le serveur Better OU doit tourner sur le port 8000).
Ferme la fenêtre « security restrictions » avec *Cancel*.
Si le serveur est lancé avec `--no-security`, choisis ton pseudo en tapant `/trn TonPseudo,0,` dans le chat.

## Après un changement de la feuille

Mets à jour le mod côté serveur (voir `BETTER-OU.md`), puis dans le client :

```
(cd caches/pokemon-showdown && git pull)
node build full --no-update
```
