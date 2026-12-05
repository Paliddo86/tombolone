#!/usr/bin/env node
// Aggiorna la versione di Tombolone in modo coerente su tutti i file che la contengono.
//
// Uso:
//   node scripts/bump-version.mjs 1.0.0            # applica
//   node scripts/bump-version.mjs 1.0.0 --dry-run  # mostra le modifiche senza scrivere
//   npm run version:set -- 1.0.0
//
// Note:
// - non committa e non crea tag (default: --no-git; l'opzione è accettata per compatibilità);
// - idempotente: se i file sono già alla versione richiesta non scrive nulla;
// - aggiorna: package.json, src-tauri/tauri.conf.json, src-tauri/Cargo.toml ([package].version)
//   e src-tauri/Cargo.lock (voce del package `tombolone`, se presente).

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const FILES = {
  packageJson: resolve(ROOT, "package.json"),
  tauriConf: resolve(ROOT, "src-tauri/tauri.conf.json"),
  cargoToml: resolve(ROOT, "src-tauri/Cargo.toml"),
  cargoLock: resolve(ROOT, "src-tauri/Cargo.lock"),
};

const SEMVER = /^\d+\.\d+\.\d+$/;

function fail(message) {
  console.error(`Errore: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const positional = [];
  let dryRun = false;

  for (const arg of argv) {
    if (arg === "--dry-run" || arg === "-n") dryRun = true;
    else if (arg === "--no-git") {
      // Comportamento di default: nessuna operazione git. Accettato e ignorato.
    } else if (arg === "--help" || arg === "-h") {
      console.log("Uso: node scripts/bump-version.mjs <versione> [--dry-run] [--no-git]");
      process.exit(0);
    } else if (arg.startsWith("-")) fail(`opzione non riconosciuta: ${arg}`);
    else positional.push(arg);
  }

  if (positional.length !== 1) {
    fail("serve esattamente una versione, es. `node scripts/bump-version.mjs 1.0.0`");
  }

  // Accetta anche `v1.0.0` per comodità: l'input canonico resta senza prefisso.
  const raw = positional[0].replace(/^v/, "");
  if (!SEMVER.test(raw)) {
    fail(`versione non valida: "${positional[0]}" (atteso semver MAJOR.MINOR.PATCH, es. 1.0.0)`);
  }

  return { version: raw, dryRun };
}

function readJsonVersion(path) {
  const data = JSON.parse(readFileSync(path, "utf8"));
  return typeof data.version === "string" ? data.version : null;
}

/** Sostituisce la `version` dentro `[package]`, senza toccare le dipendenze. */
function updateCargoToml(text, version) {
  const lines = text.split("\n");
  let inPackage = false;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (/^\s*\[/.test(line)) {
      inPackage = line.trim() === "[package]";
      continue;
    }
    if (inPackage && /^\s*version\s*=/.test(line)) {
      lines[index] = `version = "${version}"`;
      return lines.join("\n");
    }
  }

  fail("src-tauri/Cargo.toml: sezione [package] senza campo version");
}

/** Aggiorna la voce `name = "tombolone"` dentro Cargo.lock, se presente. */
function updateCargoLock(text, version) {
  const blocks = text.split(/(?=\[\[package\]\])/);
  let found = false;

  const updated = blocks.map((block) => {
    if (!block.startsWith("[[package]]")) return block;
    if (!/^name = "tombolone"$/m.test(block)) return block;
    found = true;
    return block.replace(/^version = "[^"]*"$/m, `version = "${version}"`);
  });

  return found ? { text: updated.join(""), found } : { text, found };
}

function updateJsonVersion(text, version) {
  const marker = `"version": "${readVersionFromJsonText(text)}"`;
  if (!marker.includes("null")) {
    return text.replace(/"version"\s*:\s*"[^"]*"/, `"version": "${version}"`);
  }
  fail("file JSON senza campo version");
}

function readVersionFromJsonText(text) {
  try {
    return JSON.parse(text).version ?? null;
  } catch (error) {
    fail(`JSON non valido: ${error.message}`);
  }
}

/** Righe cambiate fra vecchio e nuovo contenuto, per il riepilogo. */
function changedLines(before, after) {
  const oldLines = before.split("\n");
  const newLines = after.split("\n");
  const changes = [];
  const max = Math.max(oldLines.length, newLines.length);

  for (let index = 0; index < max; index += 1) {
    if (oldLines[index] !== newLines[index]) {
      if (oldLines[index] !== undefined) changes.push(`- ${oldLines[index]}`);
      if (newLines[index] !== undefined) changes.push(`+ ${newLines[index]}`);
    }
  }

  return changes;
}

function main() {
  const { version, dryRun } = parseArgs(process.argv.slice(2));

  const packageText = readFileSync(FILES.packageJson, "utf8");
  const tauriText = readFileSync(FILES.tauriConf, "utf8");
  const cargoText = readFileSync(FILES.cargoToml, "utf8");
  const lockText = readFileSync(FILES.cargoLock, "utf8");

  const current = {
    packageJson: readVersionFromJsonText(packageText),
    tauriConf: readVersionFromJsonText(tauriText),
    cargoToml: (/\[package\][\s\S]*?^version\s*=\s*"([^"]+)"/m.exec(cargoText) ?? [])[1] ?? null,
  };

  const lockEntry = /\[\[package\]\]\s*\nname = "tombolone"\s*\nversion = "([^"]+)"/m.exec(lockText);
  const currentLock = lockEntry?.[1] ?? null;

  const outOfSync = [
    ["package.json", current.packageJson],
    ["src-tauri/tauri.conf.json", current.tauriConf],
    ["src-tauri/Cargo.toml", current.cargoToml],
    ["src-tauri/Cargo.lock", currentLock],
  ].filter(([, value]) => value !== version);

  if (outOfSync.length === 0) {
    console.log(`Tutti i file sono già alla versione ${version}. Niente da fare.`);
    return;
  }

  const next = {
    packageJson: updateJsonVersion(packageText, version),
    tauriConf: updateJsonVersion(tauriText, version),
    cargoToml: updateCargoToml(cargoText, version),
  };
  const lockResult = updateCargoLock(lockText, version);

  const summary = [
    ["package.json", packageText, next.packageJson],
    ["src-tauri/tauri.conf.json", tauriText, next.tauriConf],
    ["src-tauri/Cargo.toml", cargoText, next.cargoToml],
    ["src-tauri/Cargo.lock", lockText, lockResult.text],
  ];

  console.log(`Versione richiesta: ${version}`);
  console.log(`Versione attuale:  pkg=${current.packageJson} conf=${current.tauriConf} cargo=${current.cargoToml} lock=${currentLock ?? "assente"}`);
  console.log("");

  for (const [name, before, after] of summary) {
    const changes = changedLines(before, after);
    if (changes.length === 0) {
      console.log(`== ${name}: invariato`);
      continue;
    }
    console.log(`== ${name}`);
    for (const line of changes) console.log(`   ${line}`);
  }

  if (!lockResult.found) {
    console.log("== src-tauri/Cargo.lock: voce `tombolone` assente (verrà rigenerata da cargo)");
  }

  if (dryRun) {
    console.log("");
    console.log("--dry-run: nessun file scritto.");
    return;
  }

  writeFileSync(FILES.packageJson, next.packageJson);
  writeFileSync(FILES.tauriConf, next.tauriConf);
  writeFileSync(FILES.cargoToml, next.cargoToml);
  if (lockResult.found) writeFileSync(FILES.cargoLock, lockResult.text);

  console.log("");
  console.log("File aggiornati. Prossimi passi (manuali, nessuna azione git eseguita):");
  console.log(`  1. verificare il diff con \`git diff\``);
  console.log(`  2. commit: git commit -am "chore(release): ${version}"`);
  console.log(`  3. tag annotato: git tag -a v${version} -m "Tombolone ${version}" && git push origin v${version}`);
}

main();
