#!/usr/bin/env bash
# Toute la série de contrôles, dans l'ordre du rapport de nuit. Un échec n'arrête
# pas la série : chaque total est imprimé, et le code de sortie dit s'il y en a.
cd "$(dirname "$0")/../.." || exit 1
BUN="${FREEBUFF_BUN:-bun}"
echecs=0
lancer() {
  local nom="$1"; shift
  local sortie
  sortie="$("$@" 2>&1)"
  local code=$?
  local total
  total="$(printf '%s\n' "$sortie" | grep -E "en échec|pass$|pass,|fail" | tail -1)"
  printf '%-22s %s\n' "$nom" "${total:-code $code}"
  if [ $code -ne 0 ]; then echecs=$((echecs + 1)); fi
}
lancer "tests serveur" "$BUN" test server/__tests__
lancer "photos" "$BUN" test ./niches/generateur/essais-photos.ts
lancer "exemples" "$BUN" run niches/generateur/exemples.ts
lancer "poids" "$BUN" run niches/generateur/essais-poids.ts
lancer "securite" "$BUN" run niches/generateur/securite.ts
lancer "ecran" "$BUN" run niches/generateur/essais-ecran.ts
lancer "app" "$BUN" run niches/generateur/essais-app.ts
lancer "recherche" "$BUN" run niches/generateur/essais-recherche.ts
lancer "fiche" "$BUN" run niches/generateur/fiche.ts
lancer "accessibilite" "$BUN" run niches/generateur/essais-accessibilite.ts
lancer "contraste" "$BUN" run niches/generateur/essais-contraste.ts
lancer "textes" "$BUN" run niches/generateur/essais-textes.ts
lancer "doc" "$BUN" run niches/generateur/essais-doc.ts
lancer "feuille entretien" "$BUN" run niches/generateur/feuille-entretien.ts
lancer "parcours" "$BUN" run niches/generateur/parcours.ts
echo "scripts en échec : $echecs"
exit $echecs
