fn main() {
    // Windows resources (version info + icon) only rebuild when the build script reruns,
    // so track the icon assets explicitly instead of relying on Tauri's defaults.
    println!("cargo:rerun-if-changed=icons/icon.ico");
    println!("cargo:rerun-if-changed=icons");
    tauri_build::build()
}
