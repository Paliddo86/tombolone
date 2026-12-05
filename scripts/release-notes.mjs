#!/usr/bin/env node
// Genera il body delle note di release combinando il template con i commit del tag.
//
// Uso:
//   node scripts/release-notes.mjs --version 1.0.0 --tag v1.0.0 [--signed true|false] \
//     [--template docs/release-notes-template.md] [--output .github/release-notes.generated.md]
//
// Regole:
// - `{{VERSION}}` e `{{DATE}}` sempre sostituiti;
// - `{{SIGNED_NOTE}}` diventa un avviso in testa se la build non è firmata (`--signed false`,
//   default) o una riga neutra se è firmata;
// - i marcatori `<!-- NOVITA -->`, `<!-- CORREZIONI -->`, `<!-- MIGLIORAMENTI -->` vengono sostituiti
//   con i subject dei commit del range `<tag precedente>..<tag>`, raggruppati per prefisso
//   convenzionale; se i marcatori non ci sono, la sezione "Novità" viene comunque appesa in coda.
// - nessun accesso di rete e nessuna dipendenza esterna: solo `git`.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Riga di licenza obbligatoria in coda alle note (doppia licenza: commerciale su richiesta). */
const LICENSE_LINE =
  "Licenza: PolyForm Noncommercial 1.0.0 — vietato l'uso commerciale.";

function fail(message) {
  console.error(`Errore: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const options = {
    version: null,
    tag: null,
    signed: false,
    template: resolve(ROOT, "docs/release-notes-template.md"),
    output: null,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const value = argv[index + 1];

    switch (arg) {
      case "--version":
        options.version = value;
        index += 1;
        break;
      case "--tag":
        options.tag = value;
        index += 1;
        break;
      case "--signed":
        options.signed = value === "true";
        index += 1;
        break;
      case "--template":
        options.template = resolve(ROOT, value);
        index += 1;
        break;
      case "--output":
        options.output = resolve(ROOT, value);
        index += 1;
        break;
      case "--help":
      case "-h":
        console.log(
          "Uso: node scripts/release-notes.mjs --version 1.0.0 [--tag v1.0.0] [--signed true] [--template file] [--output file]",
        );
        process.exit(0);
        break;
      default:
        fail(`opzione non riconosciuta: ${arg}`);
    }
  }

  if (!options.version) fail("serve --version (es. --version 1.0.0)");
  if (!options.tag) options.tag = `v${options.version}`;
  if (!existsSync(options.template)) fail(`template non trovato: ${options.template}`);

  return options;
}

function git(args) {
  try {
    return execFileSync("git", args, {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

/** Tag precedente rispetto a `tag`; stringa vuota se non esiste (prima release). */
function previousTag(tag) {
  return git(["describe", "--tags", "--abbrev=0", `${tag}^`]);
}

function commitSubjects(range) {
  const args = ["log", "--no-merges", "--pretty=format:%s"];
  if (range) args.push(range);
  else args.push("-n", "50"); // prima release: ultimi 50 commit, senza range

  return git(args)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

const GROUPS = {
  feat: "NOVITA",
  fix: "CORREZIONI",
  perf: "MIGLIORAMENTI",
  docs: "MIGLIORAMENTI",
  refactor: "MIGLIORAMENTI",
  chore: "MIGLIORAMENTI",
};

function groupCommits(subjects) {
  const groups = { NOVITA: [], CORREZIONI: [], MIGLIORAMENTI: [], ALTRO: [] };

  for (const subject of subjects) {
    const match = /^(\w+)(\([^)]*\))?!?:/.exec(subject);
    const prefix = match ? match[1].toLowerCase() : "";
    const bucket = GROUPS[prefix] ?? "ALTRO";
    groups[bucket].push(`- ${subject}`);
  }

  return groups;
}

function renderList(items, fallback) {
  return items.length > 0 ? items.join("\n") : fallback;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const previous = previousTag(options.tag);
  const range = previous ? `${previous}..${options.tag}` : "";
  const subjects = commitSubjects(range);
  const groups = groupCommits(subjects);

  const date = new Date().toISOString().slice(0, 10);
  const template = readFileSync(options.template, "utf8");

  const signedNote = options.signed
    ? "> Build firmata e notarizzata: macOS non mostra avvisi al primo avvio."
    : [
        "> ⚠️ **Build non firmata**: al primo avvio macOS può bloccare l'app (Gatekeeper:",
        "> `clic destro → Apri`, oppure `xattr -dr com.apple.quarantine /Applications/Tombolone.app`);",
        "> su Windows SmartScreen può chiedere *Ulteriori informazioni → Esegui comunque*.",
      ].join("\n");

  const replacements = {
    "{{VERSION}}": options.version,
    "{{DATE}}": date,
    "{{SIGNED_NOTE}}": signedNote,
    "<!-- NOVITA -->": renderList(groups.NOVITA, "- Nessuna novità rilevante."),
    "<!-- CORREZIONI -->": renderList(groups.CORREZIONI, "- Nessuna correzione."),
    "<!-- MIGLIORAMENTI -->": renderList(groups.MIGLIORAMENTI, "- Nessun miglioramento."),
  };

  let body = template;
  for (const [placeholder, value] of Object.entries(replacements)) {
    body = body.split(placeholder).join(value);
  }

  // Se il template non ha i marcatori, si aggiungono comunque i commit in coda.
  if (!template.includes("<!-- NOVITA -->")) {
    body += [
      "",
      "### Novità",
      renderList(groups.NOVITA, "- Nessuna novità rilevante."),
      "",
      "### Correzioni",
      renderList(groups.CORREZIONI, "- Nessuna correzione."),
      "",
    ].join("\n");
  }

  if (groups.ALTRO.length > 0) {
    body += ["", "### Altri commit", renderList(groups.ALTRO, "")].join("\n");
  }

  // Riga di licenza sempre presente in coda, anche se il template non la contiene.
  if (!body.includes(LICENSE_LINE)) {
    body += ["", "### Licenza", LICENSE_LINE].join("\n");
  }

  if (options.output) {
    writeFileSync(options.output, `${body.trimEnd()}\n`);
    console.log(`Note di release scritte in ${options.output}`);
  } else {
    process.stdout.write(`${body.trimEnd()}\n`);
  }

  const origin = previous ? `da ${previous} a ${options.tag}` : `prima release (${options.tag})`;
  console.log(`Commit considerati: ${subjects.length} (${origin})`);
}

main();
