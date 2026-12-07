use serde::{Deserialize, Serialize};
use serde_json::Value;

pub const API_VERSION: &str = "1";
pub const MAX_FRAME_SIZE: usize = 1 << 20;

#[derive(Debug, Serialize)]
pub struct IpcRequest {
    pub api_version: &'static str,
    pub request_id: String,
    pub command: String,
    pub payload: Value,
}

#[derive(Debug, Deserialize)]
pub struct IpcErrorBody {
    pub code: String,
    pub message: String,
}

#[derive(Debug, Deserialize)]
pub struct IpcResponse {
    pub api_version: String,
    pub request_id: String,
    pub success: bool,
    pub data: Option<Value>,
    pub error: Option<IpcErrorBody>,
}

pub fn encode_frame(payload: &[u8]) -> Result<Vec<u8>, String> {
    if payload.is_empty() || payload.len() > MAX_FRAME_SIZE {
        return Err("invalid_frame_size".to_string());
    }
    let mut frame = Vec::with_capacity(payload.len() + 4);
    frame.extend_from_slice(&(payload.len() as u32).to_le_bytes());
    frame.extend_from_slice(payload);
    Ok(frame)
}

pub fn decode_frame(frame: &[u8]) -> Result<Vec<u8>, String> {
    if frame.len() < 4 {
        return Err("invalid_frame".to_string());
    }
    let length = u32::from_le_bytes([frame[0], frame[1], frame[2], frame[3]]) as usize;
    if length == 0 || length > MAX_FRAME_SIZE || frame.len() < 4 + length {
        return Err("invalid_frame".to_string());
    }
    Ok(frame[4..4 + length].to_vec())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn frame_round_trip() {
        let payload = br#"{"api_version":"1"}"#;
        let frame = encode_frame(payload).unwrap();
        assert_eq!(decode_frame(&frame).unwrap(), payload.to_vec());
    }

    #[test]
    fn frame_validation() {
        assert!(encode_frame(&[]).is_err());
        assert!(decode_frame(&[0, 0, 0, 0]).is_err());
        assert!(decode_frame(&[0xff, 0xff, 0xff, 0x7f, 1]).is_err());
        assert!(decode_frame(&[10, 0, 0, 0, 1]).is_err());
    }

    #[test]
    fn response_parsing() {
        let body = br#"{"api_version":"1","request_id":"r1","success":false,"error":{"code":"unauthorized","message":"denied"}}"#;
        let response: IpcResponse = serde_json::from_slice(body).unwrap();
        assert!(!response.success);
        assert_eq!(response.error.unwrap().code, "unauthorized");
    }
}
