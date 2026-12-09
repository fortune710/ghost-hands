mod overlay;
mod platform;
mod shortcuts;
mod tray;

use tauri::Manager;

#[tauri::command]
fn show_diagnostics<R: tauri::Runtime>(app: tauri::AppHandle<R>) -> Result<(), String> {
    let window = app.get_webview_window("diagnostics").ok_or("diagnostics window missing")?;
    window.show().map_err(|e| e.to_string())?;
    window.set_focus().map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_clipboard_manager::init())
        .setup(|app| {
            tray::init(app.handle())?;
            shortcuts::register(app.handle())?;

            if let Some(overlay) = app.get_webview_window("overlay") {
                // Click-through + topmost — platform shims refine this further.
                let _ = overlay.set_ignore_cursor_events(true);
                let _ = overlay.set_always_on_top(true);
                overlay::apply_platform_overlay_flags(&overlay)?;
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "diagnostics" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            overlay::show_overlay,
            overlay::hide_overlay,
            overlay::set_click_through,
            show_diagnostics
        ])
        .run(tauri::generate_context!())
        .expect("error while running Ghost Hands");
}
