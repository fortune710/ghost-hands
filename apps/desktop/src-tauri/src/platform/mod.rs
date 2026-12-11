use tauri::{Runtime, WebviewWindow};

#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "windows")]
mod windows;

#[cfg(target_os = "windows")]
pub use windows::{hide_overlay as windows_hide_overlay, show_overlay as windows_show_overlay};

/// Apply OS-specific always-on-top / spaces / click-through flags for the overlay.
pub fn configure_overlay<R: Runtime>(
    window: &WebviewWindow<R>,
) -> Result<(), Box<dyn std::error::Error>> {
    #[cfg(target_os = "macos")]
    {
        macos::configure_overlay(window)
    }
    #[cfg(target_os = "windows")]
    {
        windows::configure_overlay(window)
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        // Linux is post-MVP; keep a no-op shim so `cargo check` works in CI/Linux VMs.
        let _ = window;
        Ok(())
    }
}
