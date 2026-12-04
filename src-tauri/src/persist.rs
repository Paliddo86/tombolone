//! Scrittura atomica su file, condivisa da impostazioni, stato partita e logo.
//!
//! Contratto: `{file_name}.tmp` nella stessa directory → `sync_all` → `rename` → `sync` della
//! directory (Unix). Su qualunque errore il temporaneo viene rimosso: nessun residuo su disco.

use std::fs::{self, File};
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};

/// `logo.png` → `logo.png.tmp` (stesso nome + suffisso, non `logo.tmp`).
fn temporary_path(path: &Path) -> std::io::Result<PathBuf> {
    let file_name = path.file_name().ok_or_else(|| {
        std::io::Error::new(
            ErrorKind::InvalidInput,
            format!("percorso senza nome file: {}", path.display()),
        )
    })?;
    let mut temporary = file_name.to_os_string();
    temporary.push(".tmp");
    Ok(path.with_file_name(temporary))
}

pub(crate) fn write_atomic(path: &Path, contents: &[u8]) -> std::io::Result<()> {
    let temporary = temporary_path(path)?;
    let result = write_and_rename(path, &temporary, contents);

    if result.is_err()
        && let Err(cleanup) = fs::remove_file(&temporary)
        && cleanup.kind() != ErrorKind::NotFound
    {
        eprintln!(
            "[persist] rimozione del temporaneo {} fallita: {cleanup}",
            temporary.display()
        );
    }

    result
}

fn write_and_rename(path: &Path, temporary: &Path, contents: &[u8]) -> std::io::Result<()> {
    {
        let mut file = File::create(temporary)?;
        file.write_all(contents)?;
        file.sync_all()?;
    }
    fs::rename(temporary, path)?;

    #[cfg(unix)]
    if let Some(directory) = path.parent() {
        File::open(directory)?.sync_all()?;
    }

    Ok(())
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
            "tombolone-persist-{}-{stamp}-{name}",
            std::process::id()
        ));
        fs::create_dir_all(&directory).expect("directory di test");
        directory
    }

    fn leftovers(directory: &Path) -> Vec<String> {
        fs::read_dir(directory)
            .expect("lettura directory")
            .map(|entry| entry.expect("entry").file_name().to_string_lossy().into_owned())
            .filter(|name| name.ends_with(".tmp"))
            .collect()
    }

    #[test]
    fn temporary_name_appends_tmp_to_full_file_name() {
        assert_eq!(
            temporary_path(Path::new("/tmp/logo.png")).expect("nome valido"),
            PathBuf::from("/tmp/logo.png.tmp")
        );
        assert_eq!(
            temporary_path(Path::new("/tmp/settings.json")).expect("nome valido"),
            PathBuf::from("/tmp/settings.json.tmp")
        );
    }

    #[test]
    fn write_replaces_content_and_leaves_no_temporary() {
        let directory = test_dir("ok");
        let target = directory.join("logo.png");
        fs::write(&target, b"vecchio").expect("fixture");

        write_atomic(&target, b"nuovo").expect("scrittura");

        assert_eq!(fs::read(&target).expect("lettura"), b"nuovo");
        assert!(leftovers(&directory).is_empty(), "nessun .tmp residuo");
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn missing_parent_directory_leaves_no_temporary() {
        let directory = test_dir("missing-parent");
        let target = directory.join("assente").join("settings.json");

        let error = write_atomic(&target, b"x").expect_err("directory inesistente");

        assert_eq!(error.kind(), ErrorKind::NotFound);
        assert!(leftovers(&directory).is_empty());
        fs::remove_dir_all(directory).expect("cleanup");
    }

    #[test]
    fn rename_failure_removes_the_temporary() {
        let directory = test_dir("rename-failure");
        // Il target è una directory: `rename` fallisce dopo che il .tmp è stato creato.
        let target = directory.join("state.json");
        fs::create_dir(&target).expect("directory target");

        let error = write_atomic(&target, b"contenuto").expect_err("rename fallisce");

        assert!(error.kind() != ErrorKind::NotFound, "errore atteso dal rename");
        assert!(
            leftovers(&directory).is_empty(),
            "il .tmp deve essere rimosso su errore"
        );
        fs::remove_dir_all(directory).expect("cleanup");
    }
}
