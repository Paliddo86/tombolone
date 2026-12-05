#!/usr/bin/env bash
#
# Verifica che il tag di release coincida con la versione dichiarata nei file del progetto.
#
# Uso:
#   bash scripts/check-version.sh v1.0.0     # in locale / CI (tag come argomento)
#   bash scripts/check-version.sh            # in CI: usa GITHUB_REF_NAME
#
# Exit code: 0 = allineato, 1 = disallineato o file illeggibili, 2 = tag mancante/non valido.
# Non modifica nulla: serve solo a bloccare una release sbagliata.

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

TAG="${1:-${GITHUB_REF_NAME:-}}"

if [[ -z "$TAG" ]]; then
  echo "Errore: nessun tag fornito. Uso: bash scripts/check-version.sh v1.0.0" >&2
  echo "       (in CI il tag arriva da GITHUB_REF_NAME)" >&2
  exit 2
fi

if [[ ! "$TAG" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "Errore: tag non valido: \"$TAG\"." >&2
  echo "        Formato richiesto: vMAJOR.MINOR.PATCH (es. v1.0.0)." >&2
  echo "        Nota: i tag di prova con suffisso (es. v1.0.0-rc.1) non sono supportati;" >&2
  echo "        per una prova a secco usare il workflow_dispatch con input 'tag' e dry_run." >&2
  exit 2
fi

TAG_VERSION="${TAG#v}"

command -v node >/dev/null 2>&1 || {
  echo "Errore: node non trovato nel PATH (serve per leggere package.json)." >&2
  exit 1
}

PKG_VERSION="$(node -p "require('./package.json').version" 2>/dev/null || true)"
CONF_VERSION="$(node -p "require('./src-tauri/tauri.conf.json').version" 2>/dev/null || true)"
CARGO_VERSION="$(sed -n '/^\[package\]/,/^\[/p' src-tauri/Cargo.toml \
  | grep -m1 -E '^version[[:space:]]*=' \
  | sed -E 's/.*"([^"]+)".*/\1/' || true)"
LOCK_VERSION="$(awk '
  /^\[\[package\]\]/ { name = "" }
  /^name = "tombolone"$/ { name = "tombolone" }
  name == "tombolone" && /^version = "/ {
    gsub(/^version = "|"$/, "", $0)
    print
    exit
  }
' src-tauri/Cargo.lock 2>/dev/null || true)"

for value in "$PKG_VERSION" "$CONF_VERSION" "$CARGO_VERSION"; do
  if [[ -z "$value" ]]; then
    echo "Errore: impossibile leggere una delle versioni del progetto." >&2
    echo "        package.json='$PKG_VERSION' tauri.conf.json='$CONF_VERSION' Cargo.toml='$CARGO_VERSION'" >&2
    exit 1
  fi
done

mismatch=0
report() {
  local file="$1" value="$2"
  if [[ "$value" == "$TAG_VERSION" ]]; then
    printf '  ok   %-32s %s\n' "$file" "$value"
  else
    printf '  FAIL %-32s %s\n' "$file" "$value"
    mismatch=1
  fi
}

echo "Controllo versione per il tag $TAG (atteso $TAG_VERSION)"
report "package.json" "$PKG_VERSION"
report "src-tauri/tauri.conf.json" "$CONF_VERSION"
report "src-tauri/Cargo.toml" "$CARGO_VERSION"
if [[ -n "$LOCK_VERSION" ]]; then
  report "src-tauri/Cargo.lock" "$LOCK_VERSION"
else
  printf '  skip %-32s voce `tombolone` assente\n' "src-tauri/Cargo.lock"
fi

if [[ "$mismatch" -ne 0 ]]; then
  echo "" >&2
  echo "Errore: versione disallineata dal tag $TAG." >&2
  echo "        Allinea i file con: npm run version:set -- $TAG_VERSION" >&2
  exit 1
fi

echo "Versione allineata: $TAG_VERSION"
