#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let app = tauri::Builder::default()
    .plugin(tauri_plugin_clipboard_manager::init()); // copying needs no click or focus here, so any touch can copy
  #[cfg(target_os = "ios")]
  let app = app.plugin(tauri_plugin_haptics::init()); // iPhones have no navigator.vibrate (buzz() in site/app.js)
  app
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
    .build(tauri::generate_context!())
    .expect("error while building tauri application")
    .run(|_app, _event| {
      // A schedule's link tapped anywhere on the iPhone opens here, on the page this app carries.
      #[cfg(target_os = "ios")]
      if let tauri::RunEvent::Opened { urls } = _event
        && let (Some(url), Some(window)) = (urls.first(), tauri::Manager::get_webview_window(_app, "main"))
        && let Ok(page) = format!("tauri://localhost{}", url.path()).parse()
        && let Err(e) = window.navigate(page)
      {
        log::error!("opening a link failed: {e}");
      }
    });
}
