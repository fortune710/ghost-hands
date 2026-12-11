//! Configure the overlay's native window on the AppKit main thread.
use objc2_app_kit::{NSScreenSaverWindowLevel, NSWindow, NSWindowCollectionBehavior};
use tauri::{Runtime, WebviewWindow};

pub fn configure_overlay<R: Runtime>(
    window: &WebviewWindow<R>,
) -> Result<(), Box<dyn std::error::Error>> {
    window.with_webview(|webview| {
        // Tauri runs this callback on the main thread and owns the NSWindow for
        // the duration of the callback. Preserve unrelated collection flags.
        if let Some(native) = unsafe { (webview.ns_window() as *mut NSWindow).as_ref() } {
            unsafe {
                let mut behavior = native.collectionBehavior();
                behavior.remove(
                    NSWindowCollectionBehavior::MoveToActiveSpace
                        | NSWindowCollectionBehavior::FullScreenPrimary
                        | NSWindowCollectionBehavior::FullScreenNone,
                );
                behavior.insert(
                    NSWindowCollectionBehavior::CanJoinAllSpaces
                        | NSWindowCollectionBehavior::FullScreenAuxiliary
                        | NSWindowCollectionBehavior::IgnoresCycle,
                );
                native.setCollectionBehavior(behavior);
            }
            native.setLevel(NSScreenSaverWindowLevel);
        }
    })?;
    Ok(())
}
