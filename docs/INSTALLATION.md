# Installation and Uninstallation (SabrWare / INFERNO)

## Building the installer

```powershell
powershell -File scripts\build-installer.ps1
```

The script builds the Go Core Service, places it in `apps/desktop/src-tauri/resources/`, and runs the Tauri bundle step. It requires Go 1.24+ and the Tauri prerequisites (WebView2, Rust, MSVC build tools). If Go is not on PATH, set `INFERNO_GO` to the `go.exe` path.

Artifacts (x64):

- `apps/desktop/src-tauri/target/release/bundle/nsis/INFERNO_0.1.0_x64-setup.exe`
- `apps/desktop/src-tauri/target/release/bundle/msi/INFERNO_0.1.0_x64_en-US.msi`

Both bundles contain the desktop application and `resources/inferno-service.exe`.

## Installing

Run `INFERNO_0.1.0_x64-setup.exe`. The NSIS installer supports per-user installation without administrator privileges. For silent installation:

```
INFERNO_0.1.0_x64-setup.exe /S /D=<install-directory>
```

On first launch the desktop app checks the named pipe. If the Core Service is not running, it starts the bundled `inferno-service.exe` detached, with `INFERNO_DATA_DIR` set to `%PROGRAMDATA%\SabrWare\INFERNO`. The service creates the database, log directory and per-install IPC key there. The desktop UI then connects over the authenticated named pipe.

## Runtime files

| Path | Purpose |
| --- | --- |
| `%PROGRAMDATA%\SabrWare\INFERNO\inferno.db` | SQLite database (WAL mode) |
| `%PROGRAMDATA%\SabrWare\INFERNO\auth.key` | Per-install IPC HMAC key (DACL restricted) |
| `%PROGRAMDATA%\SabrWare\INFERNO\logs\` | Structured service logs |

## Uninstalling

Use Windows Settings → Apps, or run `uninstall.exe` from the install directory. This removes the installed application files. It does **not** automatically delete `%PROGRAMDATA%\SabrWare\INFERNO` so user settings and database data are preserved. Delete that directory manually if a clean uninstall is required.

Stop the Core Service process before removing files:

```
Stop-Process -Name inferno-service
```

## Current limitations

- The Core Service is a detached per-user process launched by the desktop app, not yet a registered Windows Service (SCM). It continues running after the UI closes, but it is not configured for machine-wide auto-start or SCM recovery actions. That work belongs to the Windows Service milestone.
- No DNS filtering, firewall rules or network configuration changes are performed.
- The installer does not yet perform automatic cleanup of firewall or network settings, because INFERNO has not changed any.
- Installer signing requires a certificate and is not configured.
