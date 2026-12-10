mod blob;

use blob::{BlobOp, BlobStore};
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::Manager;

/// Bounded replacement for the old 5 MB gate: 512 MB total, still enforced on file I/O.
const MAX_BACKUP_BYTES: usize = 512 * 1024 * 1024;
/// Attachments are capped at 50 MB in the web/server layers; enforce the same
/// bound at the native boundary so a compromised webview cannot fill the disk.
const MAX_BLOB_BYTES: usize = 50 * 1024 * 1024;

/// Backup paths come from a native dialog. Reject non-absolute or traversal
/// paths as defense in depth; the dialog already guarantees a user choice.
fn validate_backup_path(path: &str) -> Result<&std::path::Path, String> {
    if path.is_empty() || path.contains('\0') {
        return Err("Invalid backup path".to_string());
    }
    let candidate = std::path::Path::new(path);
    if !candidate.is_absolute()
        || candidate
            .components()
            .any(|c| c == std::path::Component::ParentDir)
    {
        return Err("Backup path must be absolute and contain no '..'".to_string());
    }
    Ok(candidate)
}

fn store(app: &tauri::AppHandle) -> Result<BlobStore, String> {
    let dir: PathBuf = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("vault");
    let store = BlobStore::new(dir);
    store.init()?;
    Ok(store)
}

#[tauri::command]
fn blob_read(app: tauri::AppHandle, name: String) -> Result<Option<Vec<u8>>, String> {
    store(&app)?.read(&name)
}

#[tauri::command]
fn blob_write(app: tauri::AppHandle, name: String, bytes: Vec<u8>) -> Result<(), String> {
    if bytes.len() > MAX_BLOB_BYTES {
        return Err("Record is too large".to_string());
    }
    store(&app)?.write(&name, bytes)
}

#[tauri::command]
fn blob_delete(app: tauri::AppHandle, name: String) -> Result<(), String> {
    store(&app)?.delete(&name)
}

#[tauri::command]
fn blob_list(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    store(&app)?.list()
}

#[tauri::command]
fn blob_batch(app: tauri::AppHandle, ops: Vec<BlobOp>) -> Result<(), String> {
    if ops.iter().any(|op| op.bytes.len() > MAX_BLOB_BYTES) {
        return Err("Record is too large".to_string());
    }
    store(&app)?.batch(ops)
}

#[tauri::command]
fn vault_clear(app: tauri::AppHandle) -> Result<(), String> {
    store(&app)?.clear()
}

#[tauri::command]
fn backup_save(path: String, bytes: Vec<u8>) -> Result<(), String> {
    if bytes.len() > MAX_BACKUP_BYTES {
        return Err("Backup file is too large".to_string());
    }
    std::fs::write(validate_backup_path(&path)?, bytes).map_err(|e| e.to_string())
}

#[tauri::command]
fn backup_open(path: String) -> Result<Vec<u8>, String> {
    let bytes = std::fs::read(validate_backup_path(&path)?).map_err(|e| e.to_string())?;
    if bytes.len() > MAX_BACKUP_BYTES {
        return Err("Backup file is too large".to_string());
    }
    Ok(bytes)
}

/// Automatic encrypted backups: atomic writes via the existing BlobStore, bounded retention.
#[tauri::command]
fn backup_auto_save(app: tauri::AppHandle, bytes: Vec<u8>, retention: usize) -> Result<(), String> {
    if bytes.len() > MAX_BACKUP_BYTES {
        return Err("Backup file is too large".to_string());
    }
    let retention = retention.clamp(1, 50);
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("backups");
    let store = BlobStore::new(dir);
    store.init()?;
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    store.write(&format!("memoirly-{stamp}.json"), bytes)?;
    let mut names = store.list()?;
    names.sort();
    while names.len() > retention {
        let oldest = names.remove(0);
        store.delete(&oldest)?;
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|_app, _args, _cwd| {}))
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            blob_read,
            blob_write,
            blob_delete,
            blob_list,
            blob_batch,
            vault_clear,
            backup_save,
            backup_open,
            backup_auto_save
        ])
        .run(tauri::generate_context!())
        .expect("error while running Memoirly");
}
