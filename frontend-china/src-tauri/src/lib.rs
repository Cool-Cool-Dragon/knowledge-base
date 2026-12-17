use tauri::Manager;
use tauri_plugin_shell::ShellExt;
use tauri_plugin_shell::process::CommandChild;
use std::sync::Mutex;

struct BackendProcess(Mutex<Option<CommandChild>>);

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

      // Get the resource directory where _internal is bundled
      let resource_dir = app.path().resource_dir()
        .expect("failed to get resource directory");

      // Start backend process
      // Note: sidecar automatically runs from resource_dir, so .env in _internal/ will be found
      let backend = app.shell()
        .sidecar("coolkb-backend")
        .expect("failed to create sidecar command")
        .env("BACKEND_PORT", "3333")
        .env("BACKEND_HOST", "127.0.0.1");

      let (_receiver, child) = backend.spawn()
        .expect("failed to spawn backend process");

      // Store child process to keep it alive
      app.manage(BackendProcess(Mutex::new(Some(child))));

      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}