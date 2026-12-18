use tauri::Manager;
use std::process::{Command, Child, Stdio};
use std::sync::Mutex;
use std::fs::File;

struct BackendProcess(Mutex<Option<Child>>);

impl Drop for BackendProcess {
    fn drop(&mut self) {
        if let Some(mut child) = self.0.get_mut().ok().and_then(|mut c| c.take()) {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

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

      let binaries_dir = resource_dir.join("binaries");
      let backend_bin = binaries_dir.join("coolkb-backend");

      // Log file at ~/Library/Logs/酷库/backend.log
      let log_dir = dirs::home_dir()
        .unwrap_or_default()
        .join("Library")
        .join("Logs")
        .join("酷库");
      std::fs::create_dir_all(&log_dir).ok();
      let log_file = File::create(log_dir.join("backend.log"))
        .expect("failed to create log file");
      let log_file_err = log_file.try_clone()
        .expect("failed to clone log file");

      let child = Command::new(&backend_bin)
        .env("BACKEND_PORT", "3333")
        .env("BACKEND_HOST", "127.0.0.1")
        .current_dir(&binaries_dir)
        .stdout(Stdio::from(log_file))
        .stderr(Stdio::from(log_file_err))
        .spawn()
        .expect("failed to spawn backend process");

      app.manage(BackendProcess(Mutex::new(Some(child))));

      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}