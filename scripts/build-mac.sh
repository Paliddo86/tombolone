#!/usr/bin/env bash
#
# Build macOS completa di Tombolone:
#   1. frontend (npm run build)
#   2. app release (npm run tauri build -- --bundles app)
#   3. firma ad-hoc (codesign -s -)
#   4. DMG creato con hdiutil (staging + symlink /Applications, NIENTE AppleScript/Finder)
#   5. copia degli artefatti con nomi stabili in build/mac/ (cartella ignorata da git)
#
# Uso: npm run build:mac
# Richiede macOS con Xcode Command Line Tools, Node 22+, Rust stable.

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

APP_NAME="Tombolone"
OUT_DIR="build/mac"

info() { printf '==> %s\n' "$1"; }
fail() {
  printf 'Errore: %s\n' "$1" >&2
  exit 1
}

if [[ "$(uname -s)" != "Darwin" ]]; then
  fail "questo script gira solo su macOS (trovato: $(uname -s))."
fi

case "$(uname -m)" in
  x86_64)
    TARGET="x86_64-apple-darwin"
    ARCH_LABEL="x64"
    ;;
  arm64 | aarch64)
    TARGET="aarch64-apple-darwin"
    ARCH_LABEL="aarch64"
    ;;
  *)
    fail "architettura non supportata: $(uname -m)"
    ;;
esac

command -v node >/dev/null 2>&1 || fail "node non trovato nel PATH."
command -v npm >/dev/null 2>&1 || fail "npm non trovato nel PATH."
command -v codesign >/dev/null 2>&1 || fail "codesign non trovato (serve Xcode Command Line Tools)."
command -v hdiutil >/dev/null 2>&1 || fail "hdiutil non trovato (serve macOS)."

VERSION="$(node -p "require('./package.json').version")"
BUNDLE_DIR="src-tauri/target/${TARGET}/release/bundle"
APP_SRC="${BUNDLE_DIR}/macos/${APP_NAME}.app"
APP_OUT="${OUT_DIR}/${APP_NAME}.app"
DMG_OUT="${OUT_DIR}/${APP_NAME}_${VERSION}_${ARCH_LABEL}.dmg"

info "${APP_NAME} ${VERSION} — build macOS per ${TARGET}"

info "Build del frontend"
npm run build

info "Build dell'app in release (solo bundle .app)"
npm run tauri build -- --target "${TARGET}" --bundles app

[[ -d "${APP_SRC}" ]] || fail "app non trovata in ${APP_SRC}"

info "Firma ad-hoc"
codesign --force --deep --sign - "${APP_SRC}"
codesign --verify --strict "${APP_SRC}"
printf '    firma ad-hoc applicata (non notarizzata)\n'

info "Preparazione ${OUT_DIR}/"
mkdir -p "${OUT_DIR}"
rm -rf "${APP_OUT}"
cp -R "${APP_SRC}" "${APP_OUT}"

info "Creazione del DMG (staging + symlink /Applications, senza Finder)"
STAGE_DIR="$(mktemp -d "${TMPDIR:-/tmp}/tombolone-dmg.XXXXXX")"
cleanup() { rm -rf "${STAGE_DIR}"; }
trap cleanup EXIT

cp -R "${APP_SRC}" "${STAGE_DIR}/${APP_NAME}.app"
ln -s /Applications "${STAGE_DIR}/Applications"
rm -f "${DMG_OUT}"
hdiutil create \
  -volname "${APP_NAME}" \
  -srcfolder "${STAGE_DIR}" \
  -ov \
  -format UDZO \
  "${DMG_OUT}" >/dev/null

[[ -s "${DMG_OUT}" ]] || fail "DMG non creato o vuoto: ${DMG_OUT}"

human_size() {
  if [[ -e "$1" ]]; then
    du -sh "$1" | awk '{print $1}'
  else
    printf 'assente'
  fi
}

printf '\n==> Completato\n'
printf '    App:        %s (%s)\n' "${APP_OUT}" "$(human_size "${APP_OUT}")"
printf '    DMG:        %s (%s)\n' "${DMG_OUT}" "$(human_size "${DMG_OUT}")"
printf '    Firma:      ad-hoc (Gatekeeper avvisa al primo avvio; per distribuire serve Developer ID + notarizzazione)\n'
printf '    Nota:       %s/ è ignorata da git\n' "${OUT_DIR}"
