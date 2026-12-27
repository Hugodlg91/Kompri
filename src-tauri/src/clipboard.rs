//! Copy a file (not its path) to the clipboard, so that it can be pasted into
//! Explorer or a chat app. Windows only, using the `CF_HDROP` format.

/// Absolute form of `path`, only if it is an existing file.
/// Not `canonicalize`: its `\\?\` prefix is not understood by paste targets.
#[cfg(any(windows, test))]
fn existing_file_path(path: &str) -> Result<std::path::PathBuf, String> {
    std::path::absolute(path)
        .ok()
        .filter(|p| p.is_file())
        .ok_or_else(|| "file_not_found".to_string())
}

/// `CF_HDROP` memory block: a `DROPFILES` header followed by a UTF-16 path list.
#[cfg(windows)]
fn build_hdrop_payload(path: &std::path::Path) -> Vec<u8> {
    use std::os::windows::ffi::OsStrExt;

    // pFiles (offset of the list), pt.x, pt.y, fNC, fWide.
    let header: [u32; 5] = [20, 0, 0, 0, 1];
    // The path ends with a NUL, and a second NUL ends the list.
    let list = path.as_os_str().encode_wide().chain([0, 0]);
    header
        .into_iter()
        .flat_map(u32::to_le_bytes)
        .chain(list.flat_map(u16::to_le_bytes))
        .collect()
}

#[cfg(windows)]
mod win {
    use windows_sys::Win32::Foundation::{GlobalFree, HGLOBAL, HWND};
    use windows_sys::Win32::System::DataExchange::{
        CloseClipboard, EmptyClipboard, OpenClipboard, SetClipboardData,
    };
    use windows_sys::Win32::System::Memory::{
        GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE,
    };
    use windows_sys::Win32::System::Ole::CF_HDROP;

    /// Movable global memory block holding a copy of `bytes`.
    /// The caller owns it until the clipboard accepts it.
    pub fn global_from_bytes(bytes: &[u8]) -> Option<HGLOBAL> {
        // SAFETY: the block is `bytes.len()` long and locked while written.
        unsafe {
            let handle = GlobalAlloc(GMEM_MOVEABLE, bytes.len());
            if handle.is_null() {
                return None;
            }
            let target = GlobalLock(handle);
            if target.is_null() {
                GlobalFree(handle);
                return None;
            }
            std::ptr::copy_nonoverlapping(bytes.as_ptr(), target.cast::<u8>(), bytes.len());
            GlobalUnlock(handle);
            Some(handle)
        }
    }

    /// Another process may hold the clipboard for a moment.
    fn open_clipboard(hwnd: HWND) -> bool {
        for attempt in 0..5 {
            if attempt > 0 {
                std::thread::sleep(std::time::Duration::from_millis(20));
            }
            // SAFETY: `hwnd` is the live window of the calling thread.
            if unsafe { OpenClipboard(hwnd) } != 0 {
                return true;
            }
        }
        false
    }

    /// Replace the clipboard content with a `CF_HDROP` block.
    /// Must run on the thread that owns `hwnd`.
    pub fn set_clipboard_hdrop(hwnd: HWND, payload: &[u8]) -> Result<(), String> {
        let unavailable = || "clipboard_unavailable".to_string();
        // Allocated before emptying: a failure keeps the user's clipboard.
        let handle = global_from_bytes(payload).ok_or_else(unavailable)?;

        let mut accepted = false;
        if open_clipboard(hwnd) {
            // SAFETY: the clipboard is open, and `handle` is a movable block that
            // the system owns once `SetClipboardData` succeeds.
            unsafe {
                accepted = EmptyClipboard() != 0
                    && !SetClipboardData(u32::from(CF_HDROP), handle).is_null();
                CloseClipboard();
            }
        }
        if accepted {
            return Ok(());
        }
        // SAFETY: the clipboard did not take ownership of the block.
        unsafe { GlobalFree(handle) };
        Err(unavailable())
    }
}

/// Put the file at `path` on the clipboard.
#[tauri::command(rename_all = "snake_case")]
pub async fn copy_file_to_clipboard(
    window: tauri::WebviewWindow,
    path: String,
) -> Result<(), String> {
    #[cfg(windows)]
    {
        let payload = build_hdrop_payload(&existing_file_path(&path)?);
        let (tx, mut rx) = tauri::async_runtime::channel(1);
        let owner = window.clone();
        // The clipboard owner must be a window of the calling thread.
        window
            .run_on_main_thread(move || {
                let result = owner
                    .hwnd()
                    .map_err(|_| "clipboard_unavailable".to_string())
                    .and_then(|hwnd| win::set_clipboard_hdrop(hwnd.0, &payload));
                let _ = tx.try_send(result);
            })
            .map_err(|_| "clipboard_unavailable".to_string())?;
        rx.recv()
            .await
            .unwrap_or_else(|| Err("clipboard_unavailable".to_string()))
    }
    #[cfg(not(windows))]
    {
        let _ = (window, path);
        Err("unsupported_platform".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_missing_path_is_file_not_found() {
        let missing = std::env::temp_dir().join("kompri-clipboard-missing-file.mp4");
        for path in [
            missing.to_string_lossy().into_owned(),
            // A directory is not a file, and an empty path is not one either.
            std::env::temp_dir().to_string_lossy().into_owned(),
            String::new(),
        ] {
            assert_eq!(existing_file_path(&path), Err("file_not_found".to_string()));
        }
    }

    #[test]
    fn test_existing_file_path_is_absolute() {
        // Cargo runs tests from the package directory.
        let path = existing_file_path("./Cargo.toml").expect("manifest exists");
        assert!(path.is_absolute());
        #[cfg(windows)]
        {
            let text = path.to_string_lossy();
            assert!(!text.contains('/') && !text.starts_with(r"\\?\"), "{text}");
        }
    }

    /// Reads the payload back with the Shell API, without touching the clipboard.
    #[cfg(windows)]
    #[test]
    fn test_hdrop_payload_is_read_back_by_shell() {
        use windows_sys::Win32::Foundation::GlobalFree;
        use windows_sys::Win32::UI::Shell::{DragQueryFileW, DROPFILES};

        let path = r"C:\Vidéos\Été & l'extrait (ça marche) 日本.mp4";
        let payload = build_hdrop_payload(std::path::Path::new(path));
        assert_eq!(std::mem::size_of::<DROPFILES>(), 20);
        assert_eq!(&payload[payload.len() - 4..], [0; 4]);

        let handle = win::global_from_bytes(&payload).expect("global memory");
        let mut name = [0u16; 260];
        // SAFETY: `handle` holds a complete DROPFILES block and `name` is large enough.
        let (count, len) = unsafe {
            let count = DragQueryFileW(handle, u32::MAX, std::ptr::null_mut(), 0);
            let len = DragQueryFileW(handle, 0, name.as_mut_ptr(), name.len() as u32);
            GlobalFree(handle);
            (count, len)
        };
        assert_eq!(count, 1);
        assert_eq!(String::from_utf16(&name[..len as usize]).unwrap(), path);
    }
}
