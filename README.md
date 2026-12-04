# Tombolone

Tabellone tombola offline (1–90) per macOS e Windows: finestra di controllo + finestra di proiezione.
Stack: **Tauri v2 + React + TypeScript + Vite + Tailwind CSS 4**.

Stato: **Fase 0 completata** (scaffold e toolchain). UI e logica arrivano nelle fasi successive —
vedi [`PLAN.md`](./PLAN.md).

## Prerequisiti

macOS:

- Xcode Command Line Tools — `xcode-select --install` (verifica: `xcode-select -p`)
- Rust stabile ≥ 1.77 — `curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y`,
  poi `source "$HOME/.cargo/env"`
- Node 22 + npm 10

Windows (build nativa):

- Rust MSVC (`rustup` con target `x86_64-pc-windows-msvc`)
- Build Tools for Visual Studio con workload "Desktop development with C++" (linker MSVC)
- WebView2 Runtime (preinstallato su Windows 10 aggiornato / 11)
- Node 22 + npm

## Comandi

```bash
npm install               # dipendenze frontend
npm run dev               # solo Vite su http://localhost:1420
npm run build             # tsc + vite build -> dist/
npm run tauri dev         # app desktop con hot reload
npm run tauri build       # bundle (.app/.dmg su macOS, .msi/.exe su Windows)
cd src-tauri && cargo check
```

## Licenza

Da definire (vedi `PLAN.md` §6.4.1).
