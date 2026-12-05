//! Impostazioni persistite: modello, validazione e scrittura atomica del JSON.
//!
//! Unica autorità: il file `settings.json` in `app_config_dir`. Lettura tollerante (file mancante
//! o corrotto → default, con log) e nessun panic sul percorso di avvio.

use std::fmt;
use std::fs;
use std::path::Path;
use std::io::ErrorKind;
use std::path::PathBuf;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

use crate::persist::write_atomic;

pub const SETTINGS_FILE: &str = "settings.json";
pub const DEFAULT_TITLE: &str = "Tombolone";
pub const MAX_TITLE_LEN: usize = 80;
pub const DEFAULT_AUTHOR_NAME: &str = "Paliddo86";
pub const DEFAULT_AUTHOR_YEAR: u32 = 2026;
/// Estensioni accettate per il logo (PLAN §5.5).
pub const LOGO_EXTENSIONS: [&str; 4] = ["png", "jpg", "jpeg", "webp"];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Theme {
    #[default]
    Classic,
    Dark,
    HighContrast,
}

/// Come si presenta la finestra di proiezione.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProjectionMode {
    /// Borderless a copertura totale del monitor scelto (default, uso proiettore).
    #[default]
    Fullscreen,
    /// Finestra con decorazioni di sistema, ridimensionabile e spostabile.
    Windowed,
}

/// Dati autore: **sola lettura a runtime**. Il valore persistito/compilato vince sempre su quello
/// inviato dalla UI (vedi `SettingsStore::replace`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct AuthorInfo {
    pub name: String,
    pub email: Option<String>,
    pub website: Option<String>,
    pub location: Option<String>,
    pub year: u32,
}

impl Default for AuthorInfo {
    fn default() -> Self {
        Self {
            name: DEFAULT_AUTHOR_NAME.to_string(),
            email: None,
            website: None,
            location: None,
            year: DEFAULT_AUTHOR_YEAR,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    pub title: String,
    pub logo_path: Option<PathBuf>,
    pub theme: Theme,
    /// Campo aggiunto dopo la v1: i `settings.json` esistenti senza la chiave restano validi e
    /// ricadono su `ProjectionMode::default()` grazie a `#[serde(default)]` sul container.
    pub projection_mode: ProjectionMode,
    /// Mostra il titolo nella banda della proiezione (default: true).
    pub show_title: bool,
    /// Mostra il logo nella banda della proiezione (default: true).
    pub show_logo: bool,
    pub author: AuthorInfo,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            title: DEFAULT_TITLE.to_string(),
            logo_path: None,
            theme: Theme::default(),
            projection_mode: ProjectionMode::default(),
            show_title: true,
            show_logo: true,
            author: AuthorInfo::default(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SettingsError {
    TitleTooLong { max: usize, len: usize },
    TitleHasControlChars,
    LogoNotFound { path: String },
    LogoUnsupportedExtension { path: String },
    PersistFailed { message: String },
    StoreUnavailable,
}

impl fmt::Display for SettingsError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::TitleTooLong { max, len } => {
                write!(formatter, "Il titolo è troppo lungo ({len} caratteri, massimo {max})")
            }
            Self::TitleHasControlChars => {
                write!(formatter, "Il titolo contiene caratteri di controllo non ammessi")
            }
            Self::LogoNotFound { path } => {
                write!(formatter, "Il file logo non esiste: {path}")
            }
            Self::LogoUnsupportedExtension { path } => write!(
                formatter,
                "Estensione immagine non ammessa per il logo: {path} (ammesse: {})",
                LOGO_EXTENSIONS.join(", ")
            ),
            Self::PersistFailed { message } => {
                write!(formatter, "Salvataggio impostazioni fallito: {message}")
            }
            Self::StoreUnavailable => {
                write!(formatter, "Impostazioni non disponibili (lock avvelenato)")
            }
        }
    }
}

/// Normalizza il titolo: trim, vuoto → default, poi validazione. Non muta l'input.
pub fn normalize_title(raw: &str) -> Result<String, SettingsError> {
    let trimmed = raw.trim();
    if trimmed.chars().any(char::is_control) {
        return Err(SettingsError::TitleHasControlChars);
    }
    let len = trimmed.chars().count();
    if len > MAX_TITLE_LEN {
        return Err(SettingsError::TitleTooLong {
            max: MAX_TITLE_LEN,
            len,
        });
    }
    if trimmed.is_empty() {
        return Ok(DEFAULT_TITLE.to_string());
    }
    Ok(trimmed.to_string())
}

fn validate_logo_path(path: &Path) -> Result<(), SettingsError> {
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();

    if !LOGO_EXTENSIONS.contains(&extension.as_str()) {
        return Err(SettingsError::LogoUnsupportedExtension {
            path: path.display().to_string(),
        });
    }
    if !path.is_file() {
        return Err(SettingsError::LogoNotFound {
            path: path.display().to_string(),
        });
    }
    Ok(())
}

/// Copia validata e normalizzata delle impostazioni candidate.
pub fn validate(candidate: &Settings) -> Result<Settings, SettingsError> {
    if let Some(logo) = candidate.logo_path.as_deref() {
        validate_logo_path(logo)?;
    }

    Ok(Settings {
        title: normalize_title(&candidate.title)?,
        logo_path: candidate.logo_path.clone(),
        theme: candidate.theme,
        projection_mode: candidate.projection_mode,
        show_title: candidate.show_title,
        show_logo: candidate.show_logo,
        author: candidate.author.clone(),
    })
}

/// Ripara i valori caricati da disco: titolo non valido → default, logo sparito/invalido → rimosso.
/// Non si butta l'intero file per un solo campo incoerente.
fn sanitize_for_load(settings: Settings) -> Settings {
    let mut result = settings;

    if let Some(logo) = result.logo_path.clone()
        && validate_logo_path(&logo).is_err()
    {
        eprintln!(
            "[settings] logo non più valido ({}); lo rimuovo dalle impostazioni",
            logo.display()
        );
        result.logo_path = None;
    }

    result.title = normalize_title(&result.title)
        .unwrap_or_else(|_| DEFAULT_TITLE.to_string());
    result
}

/// Legge le impostazioni e riporta se il file è stato letto davvero.
fn load_settings(path: &Path) -> (Settings, bool) {
    let raw = match fs::read_to_string(path) {
        Ok(raw) => raw,
        Err(error) if error.kind() == ErrorKind::NotFound => return (Settings::default(), false),
        Err(error) => {
            eprintln!(
                "[settings] lettura {} fallita ({error}); uso i default",
                path.display()
            );
            return (Settings::default(), false);
        }
    };

    match serde_json::from_str::<Settings>(&raw) {
        Ok(settings) => (sanitize_for_load(settings), true),
        Err(error) => {
            eprintln!(
                "[settings] JSON non valido in {} ({error}); uso i default",
                path.display()
            );
            (Settings::default(), false)
        }
    }
}

/// Impostazioni correnti + percorso del file su cui persistere.
pub struct SettingsStore {
    path: PathBuf,
    current: Mutex<Settings>,
    /// `true` solo se `settings.json` è stato letto e deserializzato con successo.
    loaded_from_disk: bool,
}

impl SettingsStore {
    /// Carica tollerante: file mancante o corrotto → default. Crea la directory se assente.
    pub fn load(path: PathBuf) -> Self {
        if let Some(directory) = path.parent()
            && let Err(error) = fs::create_dir_all(directory)
        {
            eprintln!(
                "[settings] creazione directory {} fallita ({error})",
                directory.display()
            );
        }
        let (current, loaded_from_disk) = load_settings(&path);
        Self {
            path,
            current: Mutex::new(current),
            loaded_from_disk,
        }
    }

    /// `true` se il file su disco è stato letto correttamente (default solo per file mancante o
    /// corrotto). Serve a non prendere decisioni distruttive su impostazioni che non conosciamo.
    pub fn loaded_from_disk(&self) -> bool {
        self.loaded_from_disk
    }

    pub fn get(&self) -> Result<Settings, SettingsError> {
        self.current
            .lock()
            .map(|settings| settings.clone())
            .map_err(|_| SettingsError::StoreUnavailable)
    }

    /// Valida, persiste su disco e solo dopo sostituisce lo stato in memoria.
    ///
    /// `author` è immutabile a runtime: la copia inviata dalla UI viene ignorata e resta quella
    /// già in memoria (compilata o precedentemente persistita).
    pub fn replace(&self, candidate: Settings) -> Result<Settings, SettingsError> {
        let mut stored = self
            .current
            .lock()
            .map_err(|_| SettingsError::StoreUnavailable)?;

        let mut normalized = validate(&candidate)?;
        normalized.author = stored.author.clone();

        let json = serde_json::to_vec_pretty(&normalized).map_err(|error| {
            SettingsError::PersistFailed {
                message: error.to_string(),
            }
        })?;
        write_atomic(&self.path, &json).map_err(|error| SettingsError::PersistFailed {
            message: format!("{}: {error}", self.path.display()),
        })?;

        *stored = normalized.clone();
        Ok(normalized)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn test_dir(name: &str) -> PathBuf {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("orologio valido")
            .as_nanos();
        let directory = std::env::temp_dir().join(format!(
            "tombolone-settings-{}-{stamp}-{name}",
            std::process::id()
        ));
        fs::create_dir_all(&directory).expect("directory di test");
        directory
    }

    fn store_in(directory: &Path) -> SettingsStore {
        SettingsStore::load(directory.join(SETTINGS_FILE))
    }

    #[test]
    fn defaults_match_the_credits_contract() {
        let settings = Settings::default();

        assert_eq!(settings.title, "Tombolone");
        assert_eq!(settings.theme, Theme::Classic);
        assert_eq!(settings.logo_path, None);
        assert_eq!(settings.author.name, "Paliddo86");
        assert_eq!(settings.author.year, 2026);
        assert_eq!(settings.author.email, None);
        assert_eq!(settings.author.website, None);
        assert_eq!(settings.author.location, None);
    }

    #[test]
    fn projection_mode_defaults_to_fullscreen() {
        assert_eq!(Settings::default().projection_mode, ProjectionMode::Fullscreen);
        assert_eq!(ProjectionMode::default(), ProjectionMode::Fullscreen);
    }

    #[test]
    fn projection_mode_roundtrips_both_values() {
        for mode in [ProjectionMode::Fullscreen, ProjectionMode::Windowed] {
            let settings = Settings {
                projection_mode: mode,
                ..Settings::default()
            };

            let json = serde_json::to_string(&settings).expect("serializzazione");
            let parsed: Settings = serde_json::from_str(&json).expect("deserializzazione");

            assert_eq!(parsed.projection_mode, mode);
        }

        let windowed = serde_json::to_string(&Settings {
            projection_mode: ProjectionMode::Windowed,
            ..Settings::default()
        })
        .expect("serializzazione");
        assert!(windowed.contains("\"projection_mode\":\"windowed\""));
    }

    #[test]
    fn legacy_settings_without_projection_mode_are_fullscreen() {
        let legacy = r#"{ "title": "Sala", "theme": "dark" }"#;

        let parsed: Settings = serde_json::from_str(legacy).expect("settings legacy");

        assert_eq!(parsed.projection_mode, ProjectionMode::Fullscreen);
        assert_eq!(parsed.title, "Sala");
        assert_eq!(parsed.theme, Theme::Dark);
    }

    #[test]
    fn visibility_flags_default_to_true() {
        let settings = Settings::default();

        assert!(settings.show_title, "titolo visibile di default");
        assert!(settings.show_logo, "logo visibile di default");
    }

    #[test]
    fn legacy_settings_without_visibility_flags_show_both() {
        // settings.json scritto prima dell'introduzione dei flag: niente chiavi -> entrambi true.
        let legacy = r#"{ "title": "Sala", "projection_mode": "windowed" }"#;

        let parsed: Settings = serde_json::from_str(legacy).expect("settings legacy");

        assert!(parsed.show_title);
        assert!(parsed.show_logo);
    }

    #[test]
    fn visibility_flags_roundtrip() {
        let settings = Settings {
            show_title: false,
            show_logo: false,
            ..Settings::default()
        };

        let json = serde_json::to_string(&settings).expect("serializzazione");
        let parsed: Settings = serde_json::from_str(&json).expect("deserializzazione");

        assert!(!parsed.show_title);
        assert!(!parsed.show_logo);
    }

    #[test]
    fn validate_preserves_visibility_flags() {
        let candidate = Settings {
            show_title: false,
            show_logo: true,
            ..Settings::default()
        };

        let validated = validate(&candidate).expect("valido");

        assert!(!validated.show_title, "validate non deve azzerare i flag");
        assert!(validated.show_logo);
    }

    #[test]
    fn settings_roundtrip_through_json() {
        let settings = Settings {
            title: "Tombolone di prova".to_string(),
            logo_path: Some(PathBuf::from("/tmp/logo.png")),
            theme: Theme::HighContrast,
            projection_mode: ProjectionMode::Windowed,
            show_title: false,
            show_logo: true,
            author: AuthorInfo::default(),
        };

        let json = serde_json::to_string(&settings).expect("serializzazione");
        let parsed: Settings = serde_json::from_str(&json).expect("deserializzazione");

        assert_eq!(parsed, settings);
        assert!(json.contains("\"high_contrast\""), "tema serializzato in snake_case");
    }

    #[test]
    fn title_too_long_is_rejected() {
        let directory = test_dir("title-long");
        let store = store_in(&directory);
        let candidate = Settings {
            title: "a".repeat(MAX_TITLE_LEN + 1),
            ..Settings::default()
        };

        let error = store.replace(candidate).expect_err("titolo troppo lungo");

        assert!(matches!(error, SettingsError::TitleTooLong { .. }));
        assert!(!directory.join(SETTINGS_FILE).exists(), "niente file su input invalido");
        assert_eq!(store.get().expect("stato").title, DEFAULT_TITLE);
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn blank_title_falls_back_to_default() {
        let directory = test_dir("title-blank");
        let store = store_in(&directory);
        let candidate = Settings {
            title: "   ".to_string(),
            ..Settings::default()
        };

        let saved = store.replace(candidate).expect("titolo vuoto normalizzato");

        assert_eq!(saved.title, DEFAULT_TITLE);
        assert_eq!(store.get().expect("stato").title, DEFAULT_TITLE);
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn title_with_control_chars_is_rejected() {
        let directory = test_dir("title-control");
        let store = store_in(&directory);
        let candidate = Settings {
            title: "Tombo\u{7}lone".to_string(),
            ..Settings::default()
        };

        let error = store.replace(candidate).expect_err("carattere di controllo");

        assert_eq!(error, SettingsError::TitleHasControlChars);
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn missing_file_yields_defaults() {
        let directory = test_dir("missing");
        let store = store_in(&directory);

        assert_eq!(store.get().expect("stato"), Settings::default());
        assert!(!store.loaded_from_disk(), "nessun file letto");
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn valid_file_sets_loaded_from_disk() {
        let directory = test_dir("loaded-flag");
        let path = directory.join(SETTINGS_FILE);
        fs::write(&path, br#"{ "title": "Sala", "theme": "dark" }"#).expect("fixture");

        let store = SettingsStore::load(path);

        assert!(store.loaded_from_disk());
        assert_eq!(store.get().expect("stato").title, "Sala");
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn corrupted_file_does_not_set_loaded_from_disk() {
        let directory = test_dir("corrupted-flag");
        let path = directory.join(SETTINGS_FILE);
        fs::write(&path, b"{ non json").expect("fixture");

        let store = SettingsStore::load(path);

        assert!(
            !store.loaded_from_disk(),
            "file corrotto: le impostazioni su disco non sono note"
        );
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn corrupted_file_yields_defaults_without_panic() {
        let directory = test_dir("corrupted");
        let path = directory.join(SETTINGS_FILE);
        fs::write(&path, b"{ questo non e' json").expect("scrittura fixture");

        let store = SettingsStore::load(path.clone());

        assert_eq!(store.get().expect("stato"), Settings::default());
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn replace_persists_and_reloads() {
        let directory = test_dir("reload");
        let store = store_in(&directory);
        let candidate = Settings {
            title: "  Sala parrocchiale  ".to_string(),
            theme: Theme::Dark,
            ..Settings::default()
        };

        store.replace(candidate).expect("salvataggio");

        let reloaded = store_in(&directory);
        let settings = reloaded.get().expect("stato ricaricato");
        assert_eq!(settings.title, "Sala parrocchiale");
        assert_eq!(settings.theme, Theme::Dark);
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn atomic_write_leaves_no_temporary_file() {
        let directory = test_dir("atomic");
        let store = store_in(&directory);

        store.replace(Settings::default()).expect("salvataggio");

        let entries: Vec<String> = fs::read_dir(&directory)
            .expect("lettura directory")
            .map(|entry| entry.expect("entry").file_name().to_string_lossy().into_owned())
            .collect();
        assert_eq!(entries, vec![SETTINGS_FILE.to_string()], "nessun *.tmp residuo");
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn logo_must_exist() {
        let directory = test_dir("logo-missing");
        let store = store_in(&directory);
        let candidate = Settings {
            logo_path: Some(directory.join("manca.png")),
            ..Settings::default()
        };

        let error = store.replace(candidate).expect_err("logo inesistente");

        assert!(matches!(error, SettingsError::LogoNotFound { .. }));
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn logo_extension_must_be_an_image() {
        let directory = test_dir("logo-extension");
        let store = store_in(&directory);
        let document = directory.join("logo.txt");
        fs::write(&document, b"non e' un'immagine").expect("scrittura fixture");
        let candidate = Settings {
            logo_path: Some(document),
            ..Settings::default()
        };

        let error = store.replace(candidate).expect_err("estensione non ammessa");

        assert!(matches!(error, SettingsError::LogoUnsupportedExtension { .. }));
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn logo_with_allowed_extension_is_accepted() {
        let directory = test_dir("logo-ok");
        let store = store_in(&directory);
        let image = directory.join("logo.PNG");
        fs::write(&image, b"finta immagine").expect("scrittura fixture");
        let candidate = Settings {
            logo_path: Some(image.clone()),
            ..Settings::default()
        };

        let saved = store.replace(candidate).expect("logo valido");

        assert_eq!(saved.logo_path, Some(image));
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn missing_logo_is_dropped_but_other_fields_survive() {
        let directory = test_dir("logo-gone");
        let path = directory.join(SETTINGS_FILE);
        // JSON costruito con serde: su Windows il percorso contiene `\` che, interpolato a mano,
        // rende il file non valido (`invalid escape`).
        let fixture = serde_json::json!({
            "title": "Festa",
            "theme": "dark",
            "logo_path": directory.join("sparito.png").display().to_string(),
        });
        fs::write(&path, fixture.to_string()).expect("scrittura fixture");

        let store = SettingsStore::load(path);
        let settings = store.get().expect("stato");

        assert_eq!(settings.title, "Festa");
        assert_eq!(settings.theme, Theme::Dark);
        assert_eq!(settings.logo_path, None, "logo inesistente rimosso, non tutto il file");
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn author_is_read_only_at_runtime() {
        let directory = test_dir("author");
        let store = store_in(&directory);
        let tampered = Settings {
            author: AuthorInfo {
                name: "Attaccante".to_string(),
                email: Some("attacker@example.com".to_string()),
                website: None,
                location: None,
                year: 1999,
            },
            ..Settings::default()
        };

        let saved = store.replace(tampered).expect("salvataggio");

        assert_eq!(saved.author, AuthorInfo::default(), "author non modificabile da UI");
        assert_eq!(store.get().expect("stato").author, AuthorInfo::default());
        fs::remove_dir_all(directory).expect("cleanup");
    }
}
