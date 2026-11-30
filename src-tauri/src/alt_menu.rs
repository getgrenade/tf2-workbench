//! Alt pressed and let go alone puts a Windows window into its menu mode (the keyboard's way into a menu bar): a window with no menu
//! bar, as this one, then waits there for a click, with the cursor shown and the web view's frames held (in Play mode the mouse is
//! freed and the view freezes). The window's menu-mode command is swallowed for it; Alt + Space (the window's own menu) still opens.

#[cfg(windows)]
pub fn suppress(window: &tauri::WebviewWindow) {
    use std::ffi::c_void;
    type Hwnd = *mut c_void;
    type SubclassProc = unsafe extern "system" fn(Hwnd, u32, usize, isize, usize, usize) -> isize;
    #[link(name = "comctl32")]
    extern "system" {
        fn SetWindowSubclass(hwnd: Hwnd, proc_: SubclassProc, id: usize, data: usize) -> i32;
        fn DefSubclassProc(hwnd: Hwnd, msg: u32, wp: usize, lp: isize) -> isize;
    }
    unsafe extern "system" fn proc_(hwnd: Hwnd, msg: u32, wp: usize, lp: isize, _id: usize, _data: usize) -> isize {
        const WM_SYSCOMMAND: u32 = 0x0112;
        const SC_KEYMENU: usize = 0xF100;
        // (lp: the key that came with Alt; a space is Alt + Space, the window's menu)
        if msg == WM_SYSCOMMAND && (wp & 0xFFF0) == SC_KEYMENU && lp != b' ' as isize { return 0; }
        DefSubclassProc(hwnd, msg, wp, lp)
    }
    if let Ok(hwnd) = window.hwnd() {
        unsafe { SetWindowSubclass(hwnd.0 as Hwnd, proc_, 0x414c_544d, 0) };
    }
}

#[cfg(not(windows))]
pub fn suppress(_window: &tauri::WebviewWindow) {}
