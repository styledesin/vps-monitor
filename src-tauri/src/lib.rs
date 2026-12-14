mod config;
mod models;
mod parser;
mod ssh;

use config::Server;
use ssh::{Monitor, Reading};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager, State, WindowEvent,
};

#[tauri::command]
fn validate_server(server: Server) -> Result<(), &'static str> {
    server.validate()
}

#[tauri::command]
async fn sample_server(
    monitor: State<'_, Monitor>,
    server: Server,
) -> Result<Reading, &'static str> {
    monitor.sample(server).await
}

#[tauri::command]
async fn test_connection(monitor: State<'_, Monitor>, server: Server) -> Result<(), &'static str> {
    monitor.test(server).await
}

#[tauri::command]
async fn disconnect_ssh(monitor: State<'_, Monitor>) -> Result<(), &'static str> {
    monitor.disconnect().await;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(Monitor::default())
        .setup(|app| {
            let show = MenuItem::with_id(app, "show", "Show VPS Monitor", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &quit])?;
            let mut tray = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("VPS Monitor")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => show_main(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        show_main(tray.app_handle());
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let _ = window.hide();
                api.prevent_close();
            }
        })
        .invoke_handler(tauri::generate_handler![
            validate_server,
            sample_server,
            test_connection,
            disconnect_ssh,
        ])
        .run(tauri::generate_context!())
        .expect("error while running VPS Monitor");
}

fn show_main(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.set_focus();
    }
}
