use serde::Serialize;
use serde_json::{json, Value};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use super::auth::{hex_decode, hex_encode, hmac_sha256};
use super::protocol::{decode_frame, encode_frame, IpcErrorBody, IpcRequest, IpcResponse, API_VERSION};

#[derive(Debug, Clone, Serialize)]
pub struct BridgeStatus {
    pub state: String,
    pub transport: String,
    pub connected: bool,
    pub service_version: String,
    pub detail: String,
}

impl Default for BridgeStatus {
    fn default() -> Self {
        Self {
            state: "connecting".to_string(),
            transport: "windows-named-pipes".to_string(),
            connected: false,
            service_version: String::new(),
            detail: String::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct BridgeError {
    pub code: String,
    pub message: String,
}

impl BridgeError {
    fn new(code: &str, message: &str) -> Self {
        Self {
            code: code.to_string(),
            message: message.to_string(),
        }
    }
}

impl From<String> for BridgeError {
    fn from(value: String) -> Self {
        Self::new("communication_error", &value)
    }
}

impl From<serde_json::Error> for BridgeError {
    fn from(_value: serde_json::Error) -> Self {
        Self::new("invalid_response", "invalid JSON from Core Service")
    }
}

#[cfg(windows)]
mod platform {
    use super::*;
    use std::ffi::OsString;
    use std::fs::File;
    use std::io::{Read, Write};
    use std::os::windows::ffi::OsStrExt;
    use std::os::windows::io::FromRawHandle;
    use windows_sys::Win32::Foundation::{GENERIC_READ, GENERIC_WRITE, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::Storage::FileSystem::{
        CreateFileW, OPEN_EXISTING, SECURITY_IDENTIFICATION, SECURITY_SQOS_PRESENT,
    };

    const PIPE_PATH: &str = r"\\.\pipe\inferno-core-v1";
    const ERROR_FILE_NOT_FOUND: i32 = 2;
    const ERROR_ACCESS_DENIED: i32 = 5;

    pub struct PipeClient {
        file: File,
    }

    impl PipeClient {
        fn connect() -> Result<Self, BridgeError> {
            let wide: Vec<u16> = OsString::from(PIPE_PATH)
                .encode_wide()
                .chain(std::iter::once(0))
                .collect();
            // SECURITY_SQOS_PRESENT | SECURITY_IDENTIFICATION stops a lower-privilege
            // process that squatted the pipe name from impersonating this client's
            // token context when the server queries the client identity.
            let handle = unsafe {
                CreateFileW(
                    wide.as_ptr(),
                    GENERIC_READ | GENERIC_WRITE,
                    0,
                    std::ptr::null(),
                    OPEN_EXISTING,
                    SECURITY_SQOS_PRESENT | SECURITY_IDENTIFICATION,
                    std::ptr::null_mut(),
                )
            };
            if handle == INVALID_HANDLE_VALUE {
                let code = std::io::Error::last_os_error().raw_os_error().unwrap_or(0);
                return Err(match code {
                    ERROR_FILE_NOT_FOUND => BridgeError::new(
                        "service_unavailable",
                        "INFERNO Core Service is not running",
                    ),
                    ERROR_ACCESS_DENIED => {
                        BridgeError::new("unauthorized", "named pipe access was denied")
                    }
                    _ => BridgeError::new(
                        "communication_error",
                        &format!("named pipe connection failed ({code})"),
                    ),
                });
            }
            let file = unsafe { File::from_raw_handle(handle as _) };
            let mut client = PipeClient { file };
            client.authenticate()?;
            Ok(client)
        }

        fn read_frame(&mut self) -> Result<Vec<u8>, BridgeError> {
            let mut header = [0u8; 4];
            self.file
                .read_exact(&mut header)
                .map_err(|_| BridgeError::new("communication_error", "pipe closed while reading"))?;
            let length = u32::from_le_bytes(header) as usize;
            if length == 0 || length > crate::ipc::protocol::MAX_FRAME_SIZE {
                return Err(BridgeError::new("communication_error", "invalid frame size"));
            }
            let mut body = vec![0u8; length];
            self.file
                .read_exact(&mut body)
                .map_err(|_| BridgeError::new("communication_error", "truncated pipe message"))?;
            decode_frame(&[header.as_slice(), body.as_slice()].concat())
                .map_err(BridgeError::from)
        }

        fn write_frame(&mut self, payload: &[u8]) -> Result<(), BridgeError> {
            let frame = encode_frame(payload).map_err(BridgeError::from)?;
            self.file
                .write_all(&frame)
                .map_err(|_| BridgeError::new("communication_error", "pipe closed while writing"))
        }

        fn authenticate(&mut self) -> Result<(), BridgeError> {
            let key_path = std::env::var("INFERNO_DATA_DIR").unwrap_or_else(|_| {
                let program_data = std::env::var("PROGRAMDATA")
                    .unwrap_or_else(|_| r"C:\ProgramData".to_string());
                format!("{program_data}\\SabrWare\\INFERNO")
            }) + "\\auth.key";
            let key_text = std::fs::read_to_string(key_path)
                .map_err(|_| BridgeError::new("service_unavailable", "IPC key is unavailable"))?;
            let key = hex_decode(key_text.trim())
                .map_err(|_| BridgeError::new("configuration_error", "IPC key is invalid"))?;

            let frame = self.read_frame()?;
            let challenge: serde_json::Value =
                serde_json::from_slice(&frame).map_err(|_| BridgeError::new("unauthorized", "invalid challenge"))?;
            let nonce = challenge
                .get("nonce")
                .and_then(|value| value.as_str())
                .ok_or_else(|| BridgeError::new("unauthorized", "missing challenge nonce"))?;
            let nonce_bytes = hex_decode(nonce)
                .map_err(|_| BridgeError::new("unauthorized", "invalid challenge nonce"))?;
            let mac = hex_encode(&hmac_sha256(&key, &nonce_bytes));
            let response = json!({
                "api_version": API_VERSION,
                "request_id": "auth",
                "mac": mac
            });
            let body = serde_json::to_vec(&response).map_err(BridgeError::from)?;
            self.write_frame(&body)
        }
    }

    pub fn connect() -> Result<PipeClient, BridgeError> {
        PipeClient::connect()
    }

    pub fn request(client: &mut PipeClient, request: &IpcRequest) -> Result<IpcResponse, BridgeError> {
        let body = serde_json::to_vec(request).map_err(BridgeError::from)?;
        client.write_frame(&body)?;
        let frame = client.read_frame()?;
        let response: IpcResponse = serde_json::from_slice(&frame)
            .map_err(|_| BridgeError::new("invalid_response", "invalid service response"))?;
        if response.api_version != API_VERSION {
            return Err(BridgeError::new("unsupported_version", "service API version mismatch"));
        }
        if response.request_id != request.request_id {
            return Err(BridgeError::new("invalid_response", "response correlation failed"));
        }
        Ok(response)
    }

    pub fn is_service_unavailable(error: &BridgeError) -> bool {
        error.code == "service_unavailable"
    }
}

#[cfg(not(windows))]
mod platform {
    use super::*;
    use std::io::{Read, Write};
    use std::os::unix::net::UnixStream;
    use std::path::PathBuf;

    /// Resolves the INFERNO data directory, mirroring the Go service default
    /// (config.UserConfigDir-based) so both sides agree on the socket and key.
    fn data_dir() -> Result<PathBuf, BridgeError> {
        if let Ok(dir) = std::env::var("INFERNO_DATA_DIR") {
            if !dir.is_empty() {
                return Ok(PathBuf::from(dir));
            }
        }
        if let Ok(xdg) = std::env::var("XDG_CONFIG_HOME") {
            if !xdg.is_empty() {
                return Ok(PathBuf::from(xdg).join("INFERNO"));
            }
        }
        if let Ok(home) = std::env::var("HOME") {
            if !home.is_empty() {
                if cfg!(target_os = "macos") {
                    return Ok(PathBuf::from(home)
                        .join("Library")
                        .join("Application Support")
                        .join("INFERNO"));
                }
                return Ok(PathBuf::from(home).join(".config").join("INFERNO"));
            }
        }
        Err(BridgeError::new(
            "configuration_error",
            "cannot resolve the INFERNO data directory",
        ))
    }

    pub struct PipeClient {
        stream: UnixStream,
    }

    impl PipeClient {
        fn connect() -> Result<Self, BridgeError> {
            let path = data_dir()?.join("inferno-core.sock");
            let stream = UnixStream::connect(&path).map_err(|error| match error.kind() {
                std::io::ErrorKind::NotFound => BridgeError::new(
                    "service_unavailable",
                    "INFERNO Core Service is not running",
                ),
                std::io::ErrorKind::PermissionDenied => {
                    BridgeError::new("unauthorized", "socket access was denied")
                }
                _ => BridgeError::new(
                    "communication_error",
                    &format!("socket connection failed ({error})"),
                ),
            })?;
            let mut client = PipeClient { stream };
            client.authenticate()?;
            Ok(client)
        }

        fn read_frame(&mut self) -> Result<Vec<u8>, BridgeError> {
            let mut header = [0u8; 4];
            self.stream
                .read_exact(&mut header)
                .map_err(|_| BridgeError::new("communication_error", "socket closed while reading"))?;
            let length = u32::from_le_bytes(header) as usize;
            if length == 0 || length > crate::ipc::protocol::MAX_FRAME_SIZE {
                return Err(BridgeError::new("communication_error", "invalid frame size"));
            }
            let mut body = vec![0u8; length];
            self.stream
                .read_exact(&mut body)
                .map_err(|_| BridgeError::new("communication_error", "truncated socket message"))?;
            decode_frame(&[header.as_slice(), body.as_slice()].concat())
                .map_err(BridgeError::from)
        }

        fn write_frame(&mut self, payload: &[u8]) -> Result<(), BridgeError> {
            let frame = encode_frame(payload).map_err(BridgeError::from)?;
            self.stream
                .write_all(&frame)
                .map_err(|_| BridgeError::new("communication_error", "socket closed while writing"))
        }

        fn authenticate(&mut self) -> Result<(), BridgeError> {
            let key_path = data_dir()?.join("auth.key");
            let key_text = std::fs::read_to_string(key_path)
                .map_err(|_| BridgeError::new("service_unavailable", "IPC key is unavailable"))?;
            let key = hex_decode(key_text.trim())
                .map_err(|_| BridgeError::new("configuration_error", "IPC key is invalid"))?;

            let frame = self.read_frame()?;
            let challenge: serde_json::Value =
                serde_json::from_slice(&frame)
                    .map_err(|_| BridgeError::new("unauthorized", "invalid challenge"))?;
            let nonce = challenge
                .get("nonce")
                .and_then(|value| value.as_str())
                .ok_or_else(|| BridgeError::new("unauthorized", "missing challenge nonce"))?;
            let nonce_bytes = hex_decode(nonce)
                .map_err(|_| BridgeError::new("unauthorized", "invalid challenge nonce"))?;
            let mac = hex_encode(&hmac_sha256(&key, &nonce_bytes));
            let response = json!({
                "api_version": API_VERSION,
                "request_id": "auth",
                "mac": mac
            });
            let body = serde_json::to_vec(&response).map_err(BridgeError::from)?;
            self.write_frame(&body)
        }
    }

    pub fn connect() -> Result<PipeClient, BridgeError> {
        PipeClient::connect()
    }

    pub fn request(client: &mut PipeClient, request: &IpcRequest) -> Result<IpcResponse, BridgeError> {
        let body = serde_json::to_vec(request).map_err(BridgeError::from)?;
        client.write_frame(&body)?;
        let frame = client.read_frame()?;
        let response: IpcResponse = serde_json::from_slice(&frame)
            .map_err(|_| BridgeError::new("invalid_response", "invalid service response"))?;
        if response.api_version != API_VERSION {
            return Err(BridgeError::new("unsupported_version", "service API version mismatch"));
        }
        if response.request_id != request.request_id {
            return Err(BridgeError::new("invalid_response", "response correlation failed"));
        }
        Ok(response)
    }

    pub fn is_service_unavailable(error: &BridgeError) -> bool {
        error.code == "service_unavailable"
    }
}

static NEXT_ID: AtomicU64 = AtomicU64::new(1);

pub struct IpcBridge {
    client: Mutex<Option<platform::PipeClient>>,
    status: Mutex<BridgeStatus>,
}

impl IpcBridge {
    pub fn new() -> Self {
        Self {
            client: Mutex::new(None),
            status: Mutex::new(BridgeStatus::default()),
        }
    }

    pub fn status(&self) -> BridgeStatus {
        self.status
            .lock()
            .map(|status| status.clone())
            .unwrap_or_default()
    }

    fn set_status(&self, state: &str, detail: &str, connected: bool) {
        if let Ok(mut status) = self.status.lock() {
            status.state = state.to_string();
            status.detail = detail.to_string();
            status.connected = connected;
        }
    }

    fn connect_with_backoff(&self) -> Result<platform::PipeClient, BridgeError> {
        let delays = [0u64, 150, 300];
        let mut last_error = BridgeError::new("service_unavailable", "service unavailable");
        for delay in delays {
            if delay > 0 {
                std::thread::sleep(Duration::from_millis(delay));
            }
            match platform::connect() {
                Ok(client) => return Ok(client),
                Err(error) => last_error = error,
            }
        }
        self.set_status("service_unavailable", &last_error.message, false);
        Err(last_error)
    }

    pub fn call(&self, command: &str, payload: Value) -> Result<Value, BridgeError> {
        let mut guard = self.client.lock().map_err(|_| BridgeError::new("internal_error", "bridge lock failed"))?;
        if guard.is_none() {
            self.set_status("connecting", "connecting to Core Service", false);
            *guard = Some(self.connect_with_backoff()?);
            self.set_status("connected", "named pipe connected", true);
        }
        let request_id = format!("req-{}", NEXT_ID.fetch_add(1, Ordering::Relaxed));
        let request = IpcRequest {
            api_version: API_VERSION,
            request_id: request_id.clone(),
            command: command.to_string(),
            payload,
        };
        let client = guard.as_mut().ok_or_else(|| BridgeError::new("internal_error", "missing client"))?;
        match platform::request(client, &request) {
            Ok(response) => {
                if response.success {
                    Ok(response.data.unwrap_or(Value::Null))
                } else {
                    let error = response.error.unwrap_or(IpcErrorBody {
                        code: "internal_error".to_string(),
                        message: "empty error response".to_string(),
                    });
                    Err(BridgeError::new(&error.code, &error.message))
                }
            }
            Err(error) => {
                *guard = None;
                self.set_status(
                    if platform::is_service_unavailable(&error) {
                        "service_unavailable"
                    } else {
                        "reconnecting"
                    },
                    &error.message,
                    false,
                );
                Err(error)
            }
        }
    }
}
