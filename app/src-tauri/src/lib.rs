#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_clipboard_manager::init())  // copying needs no click or focus here, so any touch can copy
    .setup(|app| {
      std::panic::set_hook(Box::new(|p| log::error!("{p}")));  // a panic's own message goes to stderr, which Android drops
      // Errors and warnings go to the system log (Android's logcat) in every build; debug builds say more. The page's own
      // errors go to the server (site/report.js), which this app shows. Logcat only: a log file nobody reads could stop the
      // app opening on a full phone.
      app.handle().plugin(
        tauri_plugin_log::Builder::default()
          .targets([tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::Stdout)])
          .level(if cfg!(debug_assertions) { log::LevelFilter::Info } else { log::LevelFilter::Warn })
          .build(),
      )?;
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
