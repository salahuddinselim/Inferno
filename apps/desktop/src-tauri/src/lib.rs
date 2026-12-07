mod ipc;

use std::sync::Arc;

use ipc::bridge::{BridgeError, BridgeStatus, IpcBridge};
use serde::Deserialize;
use serde_json::{json, Value};
use tauri::{Manager, State};

type BridgeState = Arc<IpcBridge>;

#[derive(Debug, Deserialize, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct SystemStatus {
    product: String,
    company: String,
    version: String,
    state: String,
    transport: String,
    connected: bool,
    health: String,
}

#[derive(Debug, Deserialize, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct DashboardStats {
    total_dns_requests: i64,
    blocked_requests: i64,
    threats_blocked: i64,
    connected_devices: i64,
    source: String,
}

#[derive(Debug, Deserialize, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ProtectionStatus {
    state: String,
    mode: String,
    dns_status: String,
    last_verified: String,
    health: i32,
    source: String,
}

fn call_value(bridge: &BridgeState, command: &str, payload: Value) -> Result<Value, BridgeError> {
    bridge.call(command, payload)
}

fn call_typed<T: serde::de::DeserializeOwned>(
    bridge: &BridgeState,
    command: &str,
) -> Result<T, BridgeError> {
    let data = bridge.call(command, json!({}))?;
    serde_json::from_value(data).map_err(|_| BridgeError {
        code: "invalid_response".to_string(),
        message: "service returned an unexpected payload".to_string(),
    })
}

#[tauri::command]
fn backend_status(bridge: State<'_, BridgeState>) -> BridgeStatus {
    if !bridge.status().connected {
        let _ = bridge.call("GetSystemStatus", json!({}));
    }
    bridge.status()
}

#[tauri::command]
fn get_system_status(bridge: State<'_, BridgeState>) -> Result<SystemStatus, BridgeError> {
    call_typed(bridge.inner(), "GetSystemStatus")
}

#[tauri::command]
fn get_dashboard_stats(bridge: State<'_, BridgeState>) -> Result<DashboardStats, BridgeError> {
    call_typed(bridge.inner(), "GetDashboardStats")
}

#[tauri::command]
fn get_protection_status(bridge: State<'_, BridgeState>) -> Result<ProtectionStatus, BridgeError> {
    call_typed(bridge.inner(), "GetProtectionStatus")
}

#[tauri::command]
fn get_settings(bridge: State<'_, BridgeState>) -> Result<Value, BridgeError> {
    call_value(bridge.inner(), "GetSettings", json!({}))
}

#[tauri::command]
fn update_settings(bridge: State<'_, BridgeState>, patch: Value) -> Result<Value, BridgeError> {
    call_value(bridge.inner(), "UpdateSettings", json!({ "settings": patch }))
}

#[tauri::command]
fn get_devices(bridge: State<'_, BridgeState>) -> Result<Value, BridgeError> {
    call_value(bridge.inner(), "GetDevices", json!({}))
}

#[tauri::command]
fn get_filtering_rules(bridge: State<'_, BridgeState>) -> Result<Value, BridgeError> {
    call_value(bridge.inner(), "GetFilteringRules", json!({}))
}

#[tauri::command]
fn get_activity(bridge: State<'_, BridgeState>, query: Value) -> Result<Value, BridgeError> {
    call_value(bridge.inner(), "GetActivity", query)
}

#[tauri::command]
fn get_diagnostics(bridge: State<'_, BridgeState>) -> Result<Value, BridgeError> {
    call_value(bridge.inner(), "GetDiagnostics", json!({}))
}

#[tauri::command]
fn get_network_interfaces(bridge: State<'_, BridgeState>) -> Result<Value, BridgeError> {
    call_value(bridge.inner(), "GetNetworkInterfaces", json!({}))
}

#[tauri::command]
fn backend_events() -> Vec<String> {
    vec![
        "ServiceStatusChanged".to_string(),
        "ProtectionStatusChanged".to_string(),
        "NetworkChanged".to_string(),
        "DeviceDiscovered".to_string(),
        "BlockedDNSRequest".to_string(),
        "BlocklistUpdateCompleted".to_string(),
        "SecurityWarning".to_string(),
    ]
}

#[tauri::command]
fn minimize_window(window: tauri::Window) {
    if let Err(error) = window.minimize() {
        eprintln!("failed to minimize window: {error}");
    }
}

#[tauri::command]
fn close_window(window: tauri::Window) {
    if let Err(error) = window.close() {
        eprintln!("failed to close window: {error}");
    }
}

fn start_core_service_if_needed(app: &tauri::App) {
    let Ok(resource_dir) = app.path().resource_dir() else {
        return;
    };
    let candidates = [
        resource_dir.join("resources").join(service_binary_name()),
        resource_dir.join(service_binary_name()),
    ];
    let Some(path) = candidates.iter().find(|candidate| candidate.is_file()) else {
        return;
    };
    let bridge = IpcBridge::new();
    if bridge.call("GetSystemStatus", json!({})).is_ok() {
        return;
    }
    let mut command = std::process::Command::new(path);
    command.env("INFERNO_DATA_DIR", default_data_dir());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const DETACHED_PROCESS: u32 = 0x0000_0008;
        const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
        command.creation_flags(DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP);
    }
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        command.process_group(0);
    }
    match command.spawn() {
        Ok(_) => {
            // Give the freshly spawned service a bounded window to open the
            // named pipe / unix socket so the UI's first probe usually
            // succeeds instead of waiting for the next 15-second poll.
            for _ in 0..8 {
                std::thread::sleep(std::time::Duration::from_millis(300));
                if bridge.call("GetSystemStatus", json!({})).is_ok() {
                    break;
                }
            }
        }
        Err(error) => eprintln!("failed to start INFERNO Core Service: {error}"),
    }
}

/// Platform binary name of the bundled Core Service.
fn service_binary_name() -> &'static str {
    if cfg!(windows) {
        "inferno-service.exe"
    } else {
        "inferno-service"
    }
}

/// Default data directory, mirroring the Go service config default so the
/// spawned service and this process agree on the auth key and socket/pipe.
fn default_data_dir() -> String {
    #[cfg(windows)]
    {
        let program_data =
            std::env::var("PROGRAMDATA").unwrap_or_else(|_| r"C:\ProgramData".to_string());
        format!("{program_data}\\SabrWare\\INFERNO")
    }
    #[cfg(not(windows))]
    {
        if let Ok(dir) = std::env::var("INFERNO_DATA_DIR") {
            if !dir.is_empty() {
                return dir;
            }
        }
        if let Ok(xdg) = std::env::var("XDG_CONFIG_HOME") {
            if !xdg.is_empty() {
                return format!("{xdg}/INFERNO");
            }
        }
        if let Ok(home) = std::env::var("HOME") {
            if cfg!(target_os = "macos") {
                return format!("{home}/Library/Application Support/INFERNO");
            }
            return format!("{home}/.config/INFERNO");
        }
        "/tmp/INFERNO".to_string()
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_minimizable(true);
                let _ = window.set_closable(true);
                let _ = window.set_maximizable(false);
                let _ = window.set_resizable(false);
                let _ = window.center();
                let _ = window.set_focus();
            }
            start_core_service_if_needed(app);
            Ok(())
        })
        .manage(Arc::new(IpcBridge::new()))
        .invoke_handler(tauri::generate_handler![
            backend_status,
            get_system_status,
            get_dashboard_stats,
            get_protection_status,
            get_settings,
            update_settings,
            get_devices,
            get_filtering_rules,
            get_activity,
            get_diagnostics,
            get_network_interfaces,
            backend_events,
            minimize_window,
            close_window
        ])
        .run(tauri::generate_context!())
        .expect("error while running INFERNO");
}

#[cfg(all(test, windows))]
mod integration_tests {
    use super::ipc::bridge::IpcBridge;
    use serde_json::json;

    #[test]
    #[ignore = "requires a running INFERNO Core Service and INFERNO_DATA_DIR"]
    fn bridge_connects_to_core_service() {
        let bridge = IpcBridge::new();
        let data = bridge.call("GetSystemStatus", json!({})).expect("bridge call failed");
        assert_eq!(data.get("company").and_then(|v| v.as_str()), Some("SabrWare"));
        assert_eq!(bridge.status().state, "connected");
    }

    #[test]
    #[ignore = "requires a running INFERNO Core Service and INFERNO_DATA_DIR"]
    fn bridge_all_commands() {
        let bridge = IpcBridge::new();
        for command in [
            "GetSystemStatus",
            "GetDashboardStats",
            "GetProtectionStatus",
            "GetSettings",
            "GetDevices",
            "GetFilteringRules",
            "GetActivity",
            "GetDiagnostics",
            "GetNetworkInterfaces",
        ] {
            let payload = if command == "GetActivity" {
                json!({"search":"","category":"all","device":"all","date":"all","decision":"all","page":1,"pageSize":10})
            } else {
                json!({})
            };
            match bridge.call(command, payload) {
                Ok(_) => println!("OK {command}"),
                Err(error) => panic!("FAILED {command}: {:?}", error),
            }
        }
    }
}