mod blob;

use blob::{BlobOp, BlobStore};
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::Manager;

/// Bounded replacement for the old 5 MB gate: 512 MB total, still enforced on file I/O.
const MAX_BACKUP_BYTES: usize = 512 * 1024 * 1024;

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
    std::fs::write(&path, bytes).map_err(|e| e.to_string())
}

#[tauri::command]
fn backup_open(path: String) -> Result<Vec<u8>, String> {
    let bytes = std::fs::read(&path).map_err(|e| e.to_string())?;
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
