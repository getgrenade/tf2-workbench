//! The app's backend without Tauri (see game.rs).
#![recursion_limit = "256"]
pub mod dispatch;
pub mod game;
pub mod ingame;
pub mod map;
pub mod payload;
pub mod state;
pub mod voice;
