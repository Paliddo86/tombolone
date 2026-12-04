//! Logo della proiezione: import, normalizzazione PNG, cache della data URL.
//!
//! Il filesystem resta confinato al backend: il frontend riceve solo `data:image/png;base64,...`,
//! quindi non servono `assetProtocol`, scope fs né CSP aggiuntive.

use std::fmt;
use std::fs;
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use base64::Engine;
use image::{DynamicImage, ImageFormat};

use crate::persist::write_atomic;
use crate::settings::LOGO_EXTENSIONS;

pub const LOGO_FILE: &str = "logo.png";
/// Limite di ingresso: file più grandi vengono rifiutati prima della decodifica.
pub const MAX_LOGO_BYTES: u64 = 8 * 1024 * 1024;
/// Lato lungo massimo dell'immagine normalizzata.
pub const MAX_LOGO_SIDE: u32 = 1024;
/// Limite di decodifica: evita di allocare centinaia di MB per un PNG "bomba" (8 MB compressi).
pub const MAX_DECODE_SIDE: u32 = 12_000;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LogoError {
    UnsupportedExtension { path: String },
    NotFound { path: String },
    NotAFile { path: String },
    TooLarge { bytes: u64, max: u64 },
    NotAnImage { message: String },
    Persist { message: String },
}

impl fmt::Display for LogoError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::UnsupportedExtension { path } => write!(
                formatter,
                "Formato non supportato per il logo: {path} (ammessi: {})",
                LOGO_EXTENSIONS.join(", ")
            ),
            Self::NotFound { path } => write!(formatter, "File logo non trovato: {path}"),
            Self::NotAFile { path } => {
                write!(formatter, "Il logo non è un file regolare: {path}")
            }
            Self::TooLarge { bytes, max } => write!(
                formatter,
                "Logo troppo grande: {:.1} MB (massimo {:.0} MB)",
                *bytes as f64 / 1_048_576.0,
                *max as f64 / 1_048_576.0
            ),
            Self::NotAnImage { message } => {
                write!(formatter, "Il file non è un'immagine leggibile: {message}")
            }
            Self::Persist { message } => write!(formatter, "Salvataggio del logo fallito: {message}"),
        }
    }
}

#[derive(Default)]
enum LogoCache {
    #[default]
    Unknown,
    Missing,
    Ready(String),
}

/// Decide se rimuovere un `logo.png` non referenziato.
///
/// Solo quando le impostazioni sono note (file letto correttamente) o non esiste alcun file di
/// impostazioni: con `settings.json` illeggibile il logo potrebbe essere ancora referenziato.
pub fn should_remove_orphan(
    loaded_from_disk: bool,
    settings_exists: bool,
    has_logo: bool,
) -> bool {
    !has_logo && (loaded_from_disk || !settings_exists)
}

/// Logo normalizzato su disco (`logo.png`) + cache in memoria della data URL.
pub struct LogoStore {
    path: PathBuf,
    cache: Mutex<LogoCache>,
}

impl LogoStore {
    pub fn new(directory: impl AsRef<Path>) -> Self {
        Self {
            path: directory.as_ref().join(LOGO_FILE),
            cache: Mutex::new(LogoCache::Unknown),
        }
    }

    /// Valida, decodifica, ridimensiona e salva il logo scelto. NON tocca `Settings`:
    /// il chiamante aggiorna `logo_path` dopo il successo (vedi `cmd_set_logo`).
    pub fn import(&self, source: &Path) -> Result<PathBuf, LogoError> {
        validate_source(source)?;
        let normalized = normalize(source)?;

        if let Some(directory) = self.path.parent()
            && let Err(error) = fs::create_dir_all(directory)
        {
            return Err(LogoError::Persist {
                message: format!("{}: {error}", directory.display()),
            });
        }
        write_atomic(&self.path, &normalized).map_err(|error| LogoError::Persist {
            message: format!("{}: {error}", self.path.display()),
        })?;

        self.invalidate();
        Ok(self.path.clone())
    }

    /// Rimuove il logo normalizzato (idempotente) e svuota la cache.
    pub fn clear(&self) -> Result<(), LogoError> {
        match fs::remove_file(&self.path) {
            Ok(()) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(error) => {
                return Err(LogoError::Persist {
                    message: format!("{}: {error}", self.path.display()),
                });
            }
        }
        self.invalidate();
        Ok(())
    }

    /// Byte del logo corrente, per ripristinarlo se un passo successivo fallisce.
    pub fn snapshot(&self) -> Result<Option<Vec<u8>>, LogoError> {
        match fs::read(&self.path) {
            Ok(bytes) => Ok(Some(bytes)),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(error) => Err(LogoError::Persist {
                message: format!("{}: {error}", self.path.display()),
            }),
        }
    }

    /// Riporta il file allo stato di `snapshot` (`None` = il logo non c'era): rollback best-effort.
    pub fn restore(&self, previous: Option<Vec<u8>>) -> Result<(), LogoError> {
        match previous {
            Some(bytes) => {
                if let Some(directory) = self.path.parent()
                    && let Err(error) = fs::create_dir_all(directory)
                {
                    return Err(LogoError::Persist {
                        message: format!("{}: {error}", directory.display()),
                    });
                }
                write_atomic(&self.path, &bytes).map_err(|error| LogoError::Persist {
                    message: format!("{}: {error}", self.path.display()),
                })?;
            }
            None => {
                if let Err(error) = fs::remove_file(&self.path)
                    && error.kind() != std::io::ErrorKind::NotFound
                {
                    return Err(LogoError::Persist {
                        message: format!("{}: {error}", self.path.display()),
                    });
                }
            }
        }
        self.invalidate();
        Ok(())
    }

    /// Rimuove un `logo.png` non referenziato da `settings.logo_path` (orfano da crash o
    /// rollback delle impostazioni). Ritorna `true` se il file è stato eliminato.
    pub fn remove_orphan(&self) -> Result<bool, LogoError> {
        match fs::remove_file(&self.path) {
            Ok(()) => {
                self.invalidate();
                println!(
                    "[logo] rimosso logo orfano non referenziato: {}",
                    self.path.display()
                );
                Ok(true)
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
            Err(error) => Err(LogoError::Persist {
                message: format!("{}: {error}", self.path.display()),
            }),
        }
    }

    /// Data URL del logo corrente (`None` se non esiste), servita dalla cache quando possibile.
    pub fn data_url(&self) -> Result<Option<String>, LogoError> {
        let mut cache = self.cache.lock().map_err(|_| LogoError::Persist {
            message: "cache logo non disponibile (lock avvelenato)".to_string(),
        })?;

        match &*cache {
            LogoCache::Ready(value) => return Ok(Some(value.clone())),
            LogoCache::Missing => return Ok(None),
            LogoCache::Unknown => {}
        }

        let bytes = match fs::read(&self.path) {
            Ok(bytes) => bytes,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                *cache = LogoCache::Missing;
                return Ok(None);
            }
            Err(error) => {
                return Err(LogoError::Persist {
                    message: format!("{}: {error}", self.path.display()),
                });
            }
        };

        let value = to_data_url(&bytes);
        *cache = LogoCache::Ready(value.clone());
        Ok(Some(value))
    }

    fn invalidate(&self) {
        match self.cache.lock() {
            Ok(mut cache) => *cache = LogoCache::Unknown,
            // Lock avvelenato: la cache resta stantia, ma il problema va visto nei log.
            Err(error) => eprintln!(
                "[logo] cache non invalidata: lock avvelenato ({error}); possibile logo stantio"
            ),
        }
    }
}

fn validate_source(source: &Path) -> Result<(), LogoError> {
    let extension = source
        .extension()
        .and_then(|value| value.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();
    if !LOGO_EXTENSIONS.contains(&extension.as_str()) {
        return Err(LogoError::UnsupportedExtension {
            path: source.display().to_string(),
        });
    }

    let metadata = fs::metadata(source).map_err(|_| LogoError::NotFound {
        path: source.display().to_string(),
    })?;
    if !metadata.is_file() {
        // FIFO, socket o directory: non sono immagini e la lettura potrebbe bloccare.
        return Err(LogoError::NotAFile {
            path: source.display().to_string(),
        });
    }
    if metadata.len() > MAX_LOGO_BYTES {
        return Err(LogoError::TooLarge {
            bytes: metadata.len(),
            max: MAX_LOGO_BYTES,
        });
    }
    Ok(())
}

/// Decodifica e ridimensiona a `MAX_LOGO_SIDE` sul lato lungo, mantenendo le proporzioni.
fn normalize(source: &Path) -> Result<Vec<u8>, LogoError> {
    let mut reader = image::ImageReader::open(source)
        .map_err(|error| LogoError::NotAnImage {
            message: error.to_string(),
        })?
        .with_guessed_format()
        .map_err(|error| LogoError::NotAnImage {
            message: error.to_string(),
        })?;
    // `Limits` è `#[non_exhaustive]`: si parte dai default e si alzano i due limiti stretti.
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(MAX_DECODE_SIDE);
    limits.max_image_height = Some(MAX_DECODE_SIDE);
    reader.limits(limits);

    let decoded = reader.decode().map_err(|error| LogoError::NotAnImage {
        message: error.to_string(),
    })?;

    let resized = if decoded.width() > MAX_LOGO_SIDE || decoded.height() > MAX_LOGO_SIDE {
        decoded.resize(MAX_LOGO_SIDE, MAX_LOGO_SIDE, image::imageops::FilterType::Lanczos3)
    } else {
        decoded
    };

    let mut buffer = Cursor::new(Vec::new());
    DynamicImage::ImageRgba8(resized.to_rgba8())
        .write_to(&mut buffer, ImageFormat::Png)
        .map_err(|error| LogoError::Persist {
            message: format!("codifica PNG fallita: {error}"),
        })?;
    Ok(buffer.into_inner())
}

fn to_data_url(png_bytes: &[u8]) -> String {
    let encoded = base64::engine::general_purpose::STANDARD.encode(png_bytes);
    format!("data:image/png;base64,{encoded}")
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
            "tombolone-logo-{}-{stamp}-{name}",
            std::process::id()
        ));
        fs::create_dir_all(&directory).expect("directory di test");
        directory
    }

    fn write_png(path: &Path, width: u32, height: u32) {
        let image = image::RgbaImage::from_fn(width, height, |x, y| {
            image::Rgba([(x % 256) as u8, (y % 256) as u8, 128, 255])
        });
        DynamicImage::ImageRgba8(image)
            .save(path)
            .expect("fixture PNG scritta");
    }

    #[test]
    fn non_image_extension_is_rejected() {
        let directory = test_dir("extension");
        let source = directory.join("logo.txt");
        fs::write(&source, b"non e' un'immagine").expect("fixture");
        let store = LogoStore::new(&directory);

        let error = store.import(&source).expect_err("estensione rifiutata");

        assert!(matches!(error, LogoError::UnsupportedExtension { .. }));
        assert!(!&store.path.exists());
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn missing_file_is_rejected() {
        let directory = test_dir("missing");
        let store = LogoStore::new(&directory);

        let error = store
            .import(&directory.join("manca.png"))
            .expect_err("file assente");

        assert!(matches!(error, LogoError::NotFound { .. }));
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn oversized_file_is_rejected_before_decoding() {
        let directory = test_dir("oversize");
        let source = directory.join("grande.png");
        let file = fs::File::create(&source).expect("fixture");
        // File sparso: dimensione logica oltre il limite senza scrivere 8 MB reali.
        file.set_len(MAX_LOGO_BYTES + 1).expect("set_len");
        drop(file);
        let store = LogoStore::new(&directory);

        let error = store.import(&source).expect_err("file troppo grande");

        assert!(matches!(error, LogoError::TooLarge { .. }));
        assert!(!&store.path.exists());
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn non_decodable_file_is_rejected_without_saving() {
        let directory = test_dir("not-image");
        let source = directory.join("finto.png");
        fs::write(&source, b"questi byte non sono un PNG").expect("fixture");
        let store = LogoStore::new(&directory);

        let error = store.import(&source).expect_err("decodifica fallita");

        assert!(matches!(error, LogoError::NotAnImage { .. }));
        assert!(!&store.path.exists(), "nessun logo salvato su errore");
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn import_resizes_long_side_and_keeps_aspect() {
        let directory = test_dir("resize");
        let source = directory.join("wide.png");
        write_png(&source, 2000, 500);
        let store = LogoStore::new(&directory);

        store.import(&source).expect("import valido");

        let saved = image::open(&store.path).expect("logo rileggibile");
        assert_eq!((saved.width(), saved.height()), (MAX_LOGO_SIDE, 256));
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn data_url_has_png_prefix_for_generated_logo() {
        let directory = test_dir("data-url");
        let source = directory.join("logo.png");
        write_png(&source, 64, 32);
        let store = LogoStore::new(&directory);

        store.import(&source).expect("import valido");
        let data_url = store
            .data_url()
            .expect("lettura data url")
            .expect("logo presente");

        assert!(data_url.starts_with("data:image/png;base64,"));
        let payload = data_url
            .trim_start_matches("data:image/png;base64,")
            .to_string();
        let decoded = base64::engine::general_purpose::STANDARD
            .decode(payload)
            .expect("base64 valido");
        assert_eq!(&decoded[..8], b"\x89PNG\r\n\x1a\n", "firma PNG");
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn removal_rejects_directories() {
        let directory = test_dir("not-a-file");
        let source = directory.join("cartella.png");
        fs::create_dir(&source).expect("directory con estensione immagine");
        let store = LogoStore::new(&directory);

        let error = store.import(&source).expect_err("directory rifiutata");

        assert!(matches!(error, LogoError::NotAFile { .. }));
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn orphan_removal_requires_known_settings() {
        // Impostazioni lette e senza logo → orfano da rimuovere.
        assert!(should_remove_orphan(true, true, false));
        // Nessun file di impostazioni → il logo non è referenziabile.
        assert!(should_remove_orphan(false, false, false));
        // Impostazioni illeggibili: non si tocca nulla.
        assert!(!should_remove_orphan(false, true, false));
        // Logo referenziato: mai orfano.
        assert!(!should_remove_orphan(true, true, true));
        assert!(!should_remove_orphan(false, false, true));
    }

    #[test]
    fn restore_brings_back_previous_bytes() {
        let directory = test_dir("restore");
        let store = LogoStore::new(&directory);
        let previous = store.snapshot().expect("snapshot iniziale");
        assert_eq!(previous, None);

        store
            .restore(Some(b"contenuto precedente".to_vec()))
            .expect("ripristino");
        assert_eq!(fs::read(&store.path).expect("file"), b"contenuto precedente");

        store.restore(None).expect("rimozione");
        assert!(!store.path.exists());
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn orphan_logo_is_removed() {
        let directory = test_dir("orphan");
        let source = directory.join("scelto.png");
        write_png(&source, 32, 32);
        let store = LogoStore::new(&directory);
        store.import(&source).expect("import valido");
        assert!(fs::read(&store.path).is_ok(), "logo presente");

        let removed = store.remove_orphan().expect("rimozione orfano");

        assert!(removed, "orfano rimosso");
        assert!(!store.path.exists());
        assert_eq!(store.data_url().expect("lettura"), None);
        assert!(!store.remove_orphan().expect("idempotente"), "secondo giro: nulla da fare");
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn clear_removes_file_and_invalidates_cache() {
        let directory = test_dir("clear");
        let source = directory.join("logo.png");
        write_png(&source, 32, 32);
        let store = LogoStore::new(&directory);
        store.import(&source).expect("import valido");
        assert!(store.data_url().expect("lettura").is_some());

        store.clear().expect("clear");

        assert!(!&store.path.exists(), "file logo rimosso");
        assert_eq!(store.data_url().expect("lettura"), None, "cache invalidata");
        store.clear().expect("clear idempotente");
        fs::remove_dir_all(directory).expect("cleanup");
    }
}
