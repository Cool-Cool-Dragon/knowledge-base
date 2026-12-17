use tauri::Manager;
use std::process::{Command, Child, Stdio};
use std::sync::Mutex;

struct BackendProcess(Mutex<Option<Child>>);

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_shell::init())
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_fs::init())
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }

      let resource_dir = app.path().resource_dir()
        .expect("failed to get resource directory");

      // _internal/ is at Resources/binaries/_internal/
      // backend binary is at Resources/binaries/coolkb-backend (copied alongside _internal)
      let binaries_dir = resource_dir.join("binaries");
      let backend_bin = binaries_dir.join("coolkb-backend");

      let child = Command::new(&backend_bin)
        .env("BACKEND_PORT", "3333")
        .env("BACKEND_HOST", "127.0.0.1")
        .current_dir(&binaries_dir)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .expect("failed to spawn backend process");

      app.manage(BackendProcess(Mutex::new(Some(child))));

      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}