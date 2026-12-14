use std::fs;
use std::panic;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, OnceLock};
use std::time::Duration;

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{Emitter, Manager, WindowEvent};

static CRASH_REPORT_PATH: OnceLock<PathBuf> = OnceLock::new();

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_opener::init())
    .invoke_handler(tauri::generate_handler![
      take_pending_crash_report,
      finish_close
    ])
    .setup(|app| {
      install_app_menu(app)?;
      let report_path = app
        .path()
        .app_log_dir()
        .unwrap_or_else(|_| std::env::temp_dir())
        .join("last-panic.txt");
      if let Some(parent) = report_path.parent() {
        let _ = fs::create_dir_all(parent);
      }
      let _ = CRASH_REPORT_PATH.set(report_path.clone());
      app.handle().plugin(
        tauri_plugin_log::Builder::default()
          .level(log::LevelFilter::Info)
          .build(),
      )?;
      install_panic_report(report_path);
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}

fn connect_agents(app: &tauri::AppHandle) {
  let message = agent_setup_report(app);
  if let Some(window) = app.get_webview_window("main") {
    let _ = window.emit("mcp-setup-result", message);
  }
}

fn agent_setup_report(app: &tauri::AppHandle) -> String {
  let launcher = match agent_launcher(app) {
    Ok(path) => path,
    Err(message) => return message,
  };
  let output = match spawn_setup(&launcher) {
    Ok(output) => output,
    Err(error) => {
      return format!("Could not run {}.\n{error}", launcher.display());
    }
  };
  let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
  let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
  if output.status.success() {
    if stdout.is_empty() {
      "Connected. No assistants reported a config folder.".to_string()
    } else {
      stdout
    }
  } else if stdout.is_empty() {
    if stderr.is_empty() {
      format!("Setup exited with {}.", output.status)
    } else {
      stderr
    }
  } else if stderr.is_empty() {
    stdout
  } else {
    format!("{stdout}\n{stderr}")
  }
}

fn agent_launcher(app: &tauri::AppHandle) -> Result<PathBuf, String> {
  let name = if cfg!(windows) {
    "gridfinity-foundry-mcp.cmd"
  } else {
    "gridfinity-foundry-mcp"
  };
  if let Ok(dir) = app.path().resource_dir() {
    let candidate = dir.join("mcp").join(name);
    if candidate.is_file() {
      return Ok(candidate);
    }
  }
  let flatpak = PathBuf::from("/app/bin/gridfinity-foundry-mcp");
  if flatpak.is_file() {
    return Ok(flatpak);
  }
  Err("This build does not include the agent command.".to_string())
}

fn spawn_setup(launcher: &Path) -> std::io::Result<std::process::Output> {
  #[cfg(windows)]
  {
    Command::new("cmd")
      .arg("/C")
      .arg(launcher)
      .arg("setup")
      .output()
  }
  #[cfg(not(windows))]
  {
    Command::new(launcher).arg("setup").output()
  }
}

#[tauri::command]
fn finish_close(window: tauri::WebviewWindow) {
  let _ = window.destroy();
}

fn install_app_menu(app: &mut tauri::App) -> tauri::Result<()> {
  let handle = app.handle();
  let preferences = MenuItem::with_id(
    handle,
    "preferences",
    "Preferences…",
    true,
    Some("CmdOrCtrl+,"),
  )?;
  let import_library = MenuItem::with_id(
    handle,
    "import-library",
    "Import Library…",
    true,
    None::<&str>,
  )?;
  let export_library = MenuItem::with_id(
    handle,
    "export-library",
    "Export Library…",
    true,
    None::<&str>,
  )?;
  let connect_agents_item = MenuItem::with_id(
    handle,
    "connect-agents",
    "Connect AI assistants…",
    true,
    None::<&str>,
  )?;
  let about = MenuItem::with_id(
    handle,
    "about",
    "About Gridfinity Foundry",
    true,
    None::<&str>,
  )?;
  let help_docs = MenuItem::with_id(
    handle,
    "help",
    "Gridfinity Foundry Help",
    true,
    None::<&str>,
  )?;
  let app_menu = Submenu::with_items(
    handle,
    "Gridfinity Foundry",
    true,
    &[
      &about,
      &PredefinedMenuItem::separator(handle)?,
      &preferences,
      &connect_agents_item,
      &PredefinedMenuItem::separator(handle)?,
      &PredefinedMenuItem::quit(handle, None)?,
    ],
  )?;
  let file_menu = Submenu::with_items(
    handle,
    "File",
    true,
    &[&import_library, &export_library],
  )?;
  let help_menu = Submenu::with_items(handle, "Help", true, &[&help_docs])?;
  let menu = Menu::with_items(handle, &[&app_menu, &file_menu, &help_menu])?;
  app.set_menu(menu)?;
  app.on_menu_event(|app_handle, event| {
    let action = event.id().as_ref().to_string();
    if action == "connect-agents" {
      let app = app_handle.clone();
      std::thread::spawn(move || connect_agents(&app));
      return;
    }
    if let Some(window) = app_handle.get_webview_window("main") {
      let _ = window.emit("menu-action", action);
    }
  });
  if let Some(window) = app.get_webview_window("main") {
    let closing = Arc::new(AtomicBool::new(false));
    let emit_window = window.clone();
    window.on_window_event(move |event| {
      if let WindowEvent::CloseRequested { api, .. } = event {
        if closing.swap(true, Ordering::SeqCst) {
          return;
        }
        api.prevent_close();
        let _ = emit_window.emit("flush-library", ());
        let closer = emit_window.clone();
        std::thread::spawn(move || {
          std::thread::sleep(Duration::from_millis(1500));
          let _ = closer.destroy();
        });
      }
    });
  }
  Ok(())
}

#[tauri::command]
fn take_pending_crash_report() -> Option<String> {
  let path = CRASH_REPORT_PATH.get()?;
  let text = fs::read_to_string(path).ok()?;
  let _ = fs::remove_file(path);
  let trimmed = text.trim();
  if trimmed.is_empty() {
    None
  } else {
    Some(trimmed.to_string())
  }
}

fn install_panic_report(path: PathBuf) {
  let previous = panic::take_hook();
  panic::set_hook(Box::new(move |info| {
    let location = info
      .location()
      .map(|loc| format!("{}:{}:{}", loc.file(), loc.line(), loc.column()))
      .unwrap_or_else(|| "unknown location".to_string());
    let message = if let Some(text) = info.payload().downcast_ref::<&str>() {
      (*text).to_string()
    } else if let Some(text) = info.payload().downcast_ref::<String>() {
      text.clone()
    } else {
      "panic".to_string()
    };
    let _ = fs::write(&path, format_panic_report(&location, &message));
    previous(info);
  }));
}

pub(crate) fn format_panic_report(location: &str, message: &str) -> String {
  format!("Rust panic at {location}\n{message}\n")
}

#[cfg(test)]
mod tests {
  use super::format_panic_report;

  #[test]
  fn panic_report_includes_location_and_message() {
    let text = format_panic_report("lib.rs:10:1", "geometry exploded");
    assert!(text.contains("lib.rs:10:1"));
    assert!(text.contains("geometry exploded"));
  }
}
