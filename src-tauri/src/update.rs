//! Notifica degli aggiornamenti: legge l'ultima release pubblicata su GitHub.
//!
//! Il controllo vive in Rust perché la CSP della webview non consente richieste di rete. Nessuna
//! installazione in-app e nessuna firma: il banner mostra le note della release e apre il browser
//! sull'eseguibile adatto al sistema operativo.

use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::commands::CommandError;

/// Repository delle release, in formato `owner/name`.
pub const RELEASES_REPO: &str = "Paliddo86/tombolone";
/// Ultima release stabile: le pre-release non compaiono qui, quindi non vengono proposte.
pub const LATEST_RELEASE_ENDPOINT: &str =
    "https://api.github.com/repos/Paliddo86/tombolone/releases/latest";
/// Oltre questo tempo il controllo è considerato fallito: il banner è un extra, non un blocco.
pub const REQUEST_TIMEOUT: Duration = Duration::from_secs(8);
/// Limite delle note mostrate nel banner, in caratteri (non byte).
pub const MAX_NOTES_CHARS: usize = 4000;

const WINDOWS_SETUP_LABEL: &str = "Scarica per Windows (.exe)";
const WINDOWS_MSI_LABEL: &str = "Scarica per Windows (.msi)";
const MACOS_APPLE_SILICON_LABEL: &str = "Scarica per macOS (Apple Silicon)";
const MACOS_INTEL_LABEL: &str = "Scarica per macOS (Intel)";

/// Esito del controllo, serializzato verso il banner nel frontend.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct UpdateInfo {
    pub current: String,
    pub latest: String,
    pub available: bool,
    pub notes: String,
    pub release_url: String,
    pub download_url: Option<String>,
    pub download_label: Option<String>,
}

/// Eseguibile adatto alla piattaforma corrente.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DownloadTarget {
    pub url: String,
    pub label: String,
}

/// Asset di una release, come lo espone l'API GitHub.
#[derive(Debug, Clone, Deserialize)]
pub struct ReleaseAsset {
    pub name: String,
    #[serde(rename = "browser_download_url")]
    pub url: String,
}

#[derive(Debug, Clone, Deserialize)]
struct GithubRelease {
    #[serde(default)]
    tag_name: String,
    #[serde(default)]
    body: Option<String>,
    #[serde(default)]
    html_url: Option<String>,
    #[serde(default)]
    assets: Vec<ReleaseAsset>,
}

/// `true` solo se `latest` è una tripletta numerica strettamente maggiore di `current`.
///
/// Il confronto ignora il prefisso `v` e i suffissi non numerici (`1.2.0-beta.1`, `1.2.0+build`),
/// senza tirare dentro la crate `semver`: gli input non interpretabili danno `false`, così un tag
/// strano non produce un falso "aggiornamento disponibile".
pub fn is_newer(current: &str, latest: &str) -> bool {
    match (version_triplet(current), version_triplet(latest)) {
        (Some(current), Some(latest)) => latest > current,
        _ => false,
    }
}

fn version_triplet(value: &str) -> Option<[u64; 3]> {
    let trimmed = value.trim();
    let without_prefix = trimmed
        .strip_prefix('v')
        .or_else(|| trimmed.strip_prefix('V'))
        .unwrap_or(trimmed);
    let core = without_prefix.split(['-', '+']).next().unwrap_or("");

    let mut parts = core.split('.');
    let mut numbers = [0u64; 3];
    for slot in &mut numbers {
        *slot = parts.next()?.parse().ok()?;
    }
    Some(numbers)
}

/// Eseguibile da proporre per `os`/`arch` (valori di `std::env::consts`), parametrizzato per i test.
///
/// Ordine di preferenza: installer `.exe` prima di `.msi` su Windows. Piattaforme senza asset
/// dedicato restituiscono `None`: il banner userà la pagina della release.
pub fn select_asset(assets: &[ReleaseAsset], os: &str, arch: &str) -> Option<DownloadTarget> {
    let preferences: &[(&str, &str)] = match (os, arch) {
        ("windows", "x86_64") => &[
            ("-windows-x64-setup.exe", WINDOWS_SETUP_LABEL),
            ("-windows-x64.msi", WINDOWS_MSI_LABEL),
        ],
        ("macos", "aarch64") => &[("-macos-aarch64.dmg", MACOS_APPLE_SILICON_LABEL)],
        ("macos", "x86_64") => &[("-macos-x64.dmg", MACOS_INTEL_LABEL)],
        _ => &[],
    };

    preferences.iter().find_map(|(suffix, label)| {
        assets
            .iter()
            .find(|asset| asset.name.ends_with(suffix))
            .map(|asset| DownloadTarget {
                url: asset.url.clone(),
                label: (*label).to_string(),
            })
    })
}

/// Note della release: corpo grezzo troncato a [`MAX_NOTES_CHARS`] caratteri, stringa vuota se
/// assente. Il taglio è per caratteri, quindi non spezza un carattere UTF-8 a metà.
pub fn notes_from_body(body: Option<&str>) -> String {
    let text = body.unwrap_or("").trim();
    if text.chars().count() <= MAX_NOTES_CHARS {
        return text.to_string();
    }
    let truncated: String = text.chars().take(MAX_NOTES_CHARS).collect();
    format!("{truncated}…")
}

fn build_update_info(current: &str, release: &GithubRelease, os: &str, arch: &str) -> UpdateInfo {
    let latest = release.tag_name.trim().to_string();
    let target = select_asset(&release.assets, os, arch);

    UpdateInfo {
        current: current.to_string(),
        available: is_newer(current, &latest),
        latest,
        notes: notes_from_body(release.body.as_deref()),
        release_url: release
            .html_url
            .clone()
            .filter(|url| !url.trim().is_empty())
            .unwrap_or_else(|| format!("https://github.com/{RELEASES_REPO}/releases/latest")),
        download_url: target.as_ref().map(|target| target.url.clone()),
        download_label: target.map(|target| target.label),
    }
}

/// Legge l'ultima release e la confronta con `current` (bloccante: va chiamata fuori dall'event loop).
pub fn check_latest_release(current: &str) -> Result<UpdateInfo, CommandError> {
    let client = reqwest::blocking::Client::builder()
        .timeout(REQUEST_TIMEOUT)
        .build()
        .map_err(|error| CommandError::Update {
            message: format!("client HTTP non disponibile: {error}"),
        })?;

    let response = client
        .get(LATEST_RELEASE_ENDPOINT)
        .header(reqwest::header::USER_AGENT, format!("Tombolone/{current}"))
        .header(reqwest::header::ACCEPT, "application/vnd.github+json")
        .send()
        .map_err(request_error)?;

    let status = response.status();
    if !status.is_success() {
        return Err(CommandError::Update {
            message: format!("GitHub ha risposto {status} all'ultima release"),
        });
    }

    let release: GithubRelease = response.json().map_err(|error| CommandError::Update {
        message: format!("release non interpretabile: {error}"),
    })?;

    Ok(build_update_info(
        current,
        &release,
        std::env::consts::OS,
        std::env::consts::ARCH,
    ))
}

/// Errore di rete leggibile: la UI lo ignora (nessun banner), ma il log deve dire cosa è successo.
fn request_error(error: reqwest::Error) -> CommandError {
    let cause = if error.is_timeout() {
        "richiesta scaduta"
    } else if error.is_connect() {
        "connessione non disponibile"
    } else {
        "richiesta fallita"
    };
    CommandError::Update {
        message: format!("controllo aggiornamenti non riuscito ({cause}): {error}"),
    }
}

/// Controllo lato IPC. `reqwest::blocking` gira su un thread dedicato: l'event loop della UI resta
/// libero anche con la rete lenta o assente.
#[tauri::command]
pub async fn cmd_check_update() -> Result<UpdateInfo, CommandError> {
    let current = env!("CARGO_PKG_VERSION").to_string();
    tauri::async_runtime::spawn_blocking(move || check_latest_release(&current))
        .await
        .map_err(|error| CommandError::Update {
            message: format!("controllo aggiornamenti interrotto: {error}"),
        })?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn assets(names: &[&str]) -> Vec<ReleaseAsset> {
        names
            .iter()
            .map(|name| ReleaseAsset {
                name: (*name).to_string(),
                url: format!("https://example.test/{name}"),
            })
            .collect()
    }

    #[test]
    fn a_patch_release_is_newer() {
        assert!(is_newer("1.0.0", "1.0.1"));
    }

    #[test]
    fn an_older_release_is_not_newer() {
        assert!(!is_newer("1.0.1", "1.0.0"));
    }

    #[test]
    fn the_same_version_is_not_newer() {
        assert!(!is_newer("1.2.3", "1.2.3"));
    }

    #[test]
    fn the_v_prefix_is_ignored() {
        assert!(is_newer("1.0.0", "v1.1.0"));
        assert!(is_newer("v1.0.0", "1.1.0"));
        assert!(!is_newer("v2.0.0", "v2.0.0"));
    }

    #[test]
    fn numeric_parts_are_compared_as_numbers() {
        assert!(is_newer("1.9.9", "1.10.0"));
    }

    #[test]
    fn non_numeric_suffixes_are_tolerated() {
        assert!(is_newer("1.0.0", "1.1.0-beta.1"));
        assert!(is_newer("1.0.0", "v1.1.0+build.7"));
    }

    #[test]
    fn malformed_versions_never_report_an_update() {
        assert!(!is_newer("1.0.0", ""));
        assert!(!is_newer("", "1.0.0"));
        assert!(!is_newer("1.0.0", "ultima"));
        assert!(!is_newer("1.0", "2.0"));
        assert!(!is_newer("1.0.0", "v2.x.0"));
    }

    #[test]
    fn extra_version_parts_are_not_an_update() {
        // Il confronto è a tripletta: `1.0.0.0` porta una quarta parte, quindi non è
        // interpretabile e la funzione risponde `false` (nessun falso "aggiornamento
        // disponibile", nessun panic).
        assert!(!is_newer("1.0.0", "1.0.0.0"));
    }

    #[test]
    fn windows_prefers_the_exe_installer() {
        let release_assets = assets(&[
            "Tombolone-1.1.0-windows-x64.msi",
            "Tombolone-1.1.0-windows-x64-setup.exe",
        ]);

        let target = select_asset(&release_assets, "windows", "x86_64").expect("asset Windows");

        assert_eq!(target.label, WINDOWS_SETUP_LABEL);
        assert_eq!(
            target.url,
            "https://example.test/Tombolone-1.1.0-windows-x64-setup.exe"
        );
    }

    #[test]
    fn windows_falls_back_to_the_msi() {
        let release_assets = assets(&["Tombolone-1.1.0-windows-x64.msi"]);

        let target = select_asset(&release_assets, "windows", "x86_64").expect("asset Windows");

        assert_eq!(target.label, WINDOWS_MSI_LABEL);
        assert_eq!(target.url, "https://example.test/Tombolone-1.1.0-windows-x64.msi");
    }

    #[test]
    fn macos_picks_the_asset_for_the_cpu() {
        let release_assets = assets(&[
            "Tombolone-1.1.0-macos-aarch64.dmg",
            "Tombolone-1.1.0-macos-x64.dmg",
        ]);

        let apple_silicon = select_asset(&release_assets, "macos", "aarch64").expect("asset ARM");
        let intel = select_asset(&release_assets, "macos", "x86_64").expect("asset Intel");

        assert_eq!(apple_silicon.label, MACOS_APPLE_SILICON_LABEL);
        assert_eq!(
            apple_silicon.url,
            "https://example.test/Tombolone-1.1.0-macos-aarch64.dmg"
        );
        assert_eq!(intel.label, MACOS_INTEL_LABEL);
        assert_eq!(intel.url, "https://example.test/Tombolone-1.1.0-macos-x64.dmg");
    }

    #[test]
    fn unsupported_platforms_have_no_download() {
        let release_assets = assets(&["Tombolone-1.1.0-macos-aarch64.dmg"]);

        assert_eq!(select_asset(&release_assets, "linux", "x86_64"), None);
        assert_eq!(select_asset(&release_assets, "windows", "aarch64"), None);
        assert_eq!(select_asset(&[], "macos", "aarch64"), None);
    }

    #[test]
    fn notes_are_truncated_without_breaking_utf8() {
        // Caratteri accentati a due byte: il taglio per byte spezzerebbe l'ultimo carattere.
        let body = "è".repeat(MAX_NOTES_CHARS + 10);
        let notes = notes_from_body(Some(&body));

        assert_eq!(notes.chars().count(), MAX_NOTES_CHARS + 1);
        assert!(notes.starts_with('è'));
        assert!(notes.ends_with('…'));
    }

    #[test]
    fn notes_under_the_limit_are_kept_as_they_are() {
        assert_eq!(notes_from_body(Some("  Note corte  ")), "Note corte");
        assert_eq!(notes_from_body(None), "");
        assert_eq!(notes_from_body(Some("")), "");
    }
}
