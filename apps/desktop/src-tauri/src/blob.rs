use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

/// Opaque byte storage. This module never sees a password, key or plaintext.
/// Names are validated so a webview command cannot escape the vault folder.
pub struct BlobStore {
    dir: PathBuf,
}

#[derive(Clone, serde::Serialize, serde::Deserialize)]
pub struct BlobOp {
    pub op: String, // "put" | "delete"
    pub name: String,
    #[serde(default)]
    pub bytes: Vec<u8>,
}

impl BlobStore {
    pub fn new(dir: PathBuf) -> Self {
        Self { dir }
    }

    pub fn init(&self) -> Result<(), String> {
        fs::create_dir_all(&self.dir).map_err(|e| e.to_string())?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&self.dir, fs::Permissions::from_mode(0o700))
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    fn path(&self, name: &str) -> Result<PathBuf, String> {
        if name.is_empty()
            || name.len() > 128
            || name.contains("..")
            || name.contains('/')
            || name.contains('\\')
        {
            return Err("Invalid blob name".to_string());
        }
        if !name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
        {
            return Err("Invalid blob name".to_string());
        }
        Ok(self.dir.join(name))
    }

    pub fn read(&self, name: &str) -> Result<Option<Vec<u8>>, String> {
        let path = self.path(name)?;
        match fs::read(&path) {
            Ok(bytes) => Ok(Some(bytes)),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }

    /// Write temp -> fsync -> rename, so a crash cannot leave a half-written record.
    pub fn write(&self, name: &str, bytes: Vec<u8>) -> Result<(), String> {
        let target = self.path(name)?;
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|e| e.to_string())?
            .as_nanos();
        let temporary = self.dir.join(format!(".{name}.{nonce}.tmp"));
        {
            let mut file = fs::File::create(&temporary).map_err(|e| e.to_string())?;
            file.write_all(&bytes).map_err(|e| e.to_string())?;
            file.sync_all().map_err(|e| e.to_string())?;
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                file.set_permissions(fs::Permissions::from_mode(0o600))
                    .map_err(|e| e.to_string())?;
            }
        }
        fs::rename(&temporary, &target).map_err(|e| e.to_string())?;
        #[cfg(unix)]
        {
            if let Ok(dir) = fs::File::open(&self.dir) {
                let _ = dir.sync_all();
            }
        }
        Ok(())
    }

    pub fn delete(&self, name: &str) -> Result<(), String> {
        let path = self.path(name)?;
        match fs::remove_file(&path) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(e.to_string()),
        }
    }

    pub fn list(&self) -> Result<Vec<String>, String> {
        let mut names = Vec::new();
        for entry in fs::read_dir(&self.dir).map_err(|e| e.to_string())? {
            let entry = entry.map_err(|e| e.to_string())?;
            let name = entry.file_name().to_string_lossy().to_string();
            if !name.starts_with('.') && Path::new(&name).extension().is_some() {
                names.push(name);
            }
        }
        names.sort();
        Ok(names)
    }

    pub fn batch(&self, ops: Vec<BlobOp>) -> Result<(), String> {
        // Validate every name before applying anything: a bad op cannot leave a partial batch.
        for op in &ops {
            self.path(&op.name)?;
        }
        for op in ops {
            if op.op == "put" {
                self.write(&op.name, op.bytes)?;
            } else if op.op == "delete" {
                self.delete(&op.name)?;
            } else {
                return Err("Unknown blob operation".to_string());
            }
        }
        Ok(())
    }

    pub fn clear(&self) -> Result<(), String> {
        for name in self.list()? {
            self.delete(&name)?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_store(tag: &str) -> (BlobStore, PathBuf) {
        let unique = format!("memoirly-blob-test-{tag}-{}", std::process::id());
        let dir = std::env::temp_dir().join(unique);
        let store = BlobStore::new(dir.clone());
        store.init().unwrap();
        (store, dir)
    }

    #[test]
    fn atomic_write_and_read() {
        let (store, _) = test_store("write");
        store.write("header.blob", vec![1, 2, 3]).unwrap();
        assert_eq!(store.read("header.blob").unwrap(), Some(vec![1, 2, 3]));
    }

    #[test]
    fn interrupted_temp_file_does_not_corrupt_final_record() {
        let (store, dir) = test_store("crash");
        store.write("day.blob", vec![9, 9, 9]).unwrap();
        // Simulate a crash that left a temp file behind, then rewrite.
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        fs::write(dir.join(format!(".day.blob.{nonce}.tmp")), vec![0]).unwrap();
        store.write("day.blob", vec![7, 7]).unwrap();
        assert_eq!(store.read("day.blob").unwrap(), Some(vec![7, 7]));
    }

    #[cfg(unix)]
    #[test]
    fn unix_permissions_are_user_only() {
        use std::os::unix::fs::PermissionsExt;
        let (store, dir) = test_store("perms");
        store.write("secret.blob", vec![1]).unwrap();
        let mode = fs::metadata(dir.join("secret.blob"))
            .unwrap()
            .permissions()
            .mode()
            & 0o777;
        assert_eq!(mode, 0o600);
        let dir_mode = fs::metadata(&dir).unwrap().permissions().mode() & 0o777;
        assert_eq!(dir_mode, 0o700);
    }

    #[test]
    fn path_traversal_is_rejected() {
        let (store, _) = test_store("traversal");
        assert!(store.read("../escape").is_err());
        assert!(store.write("a/b", vec![1]).is_err());
        assert!(store.read("..").is_err());
    }

    #[test]
    fn batch_is_validated_before_applying() {
        let (store, _) = test_store("batch");
        assert!(store
            .batch(vec![
                BlobOp {
                    op: "put".into(),
                    name: "good.blob".into(),
                    bytes: vec![1]
                },
                BlobOp {
                    op: "put".into(),
                    name: "../bad".into(),
                    bytes: vec![2]
                },
            ])
            .is_err());
        assert_eq!(store.read("good.blob").unwrap(), None);
    }
}
