use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use tokio::sync::watch;

pub type CancelRx = watch::Receiver<bool>;

/// Thread-safe registry of active in-flight AI stream cancellations keyed by `request_id`.
#[derive(Clone, Default)]
pub struct CancellationRegistry {
    active: Arc<Mutex<HashMap<String, watch::Sender<bool>>>>,
}

/// RAII guard removing `request_id` from the registry when an AI request finishes or aborts.
pub struct CancelGuard {
    key: String,
    active: Arc<Mutex<HashMap<String, watch::Sender<bool>>>>,
}

impl Drop for CancelGuard {
    fn drop(&mut self) {
        if let Ok(mut map) = self.active.lock() {
            map.remove(&self.key);
        }
    }
}

impl CancellationRegistry {
    pub fn new() -> Self {
        Self::default()
    }

    /// Registers a new cancellable request and returns its cleanup guard + watch receiver.
    pub fn register(&self, request_id: &str) -> (CancelGuard, CancelRx) {
        let (tx, rx) = watch::channel(false);
        if let Ok(mut map) = self.active.lock() {
            map.insert(request_id.to_string(), tx);
        }
        let guard = CancelGuard {
            key: request_id.to_string(),
            active: Arc::clone(&self.active),
        };
        (guard, rx)
    }

    /// Signals cancellation for `request_id`. Returns `true` if an active stream was found.
    pub fn cancel(&self, request_id: &str) -> bool {
        if let Ok(map) = self.active.lock() {
            if let Some(tx) = map.get(request_id) {
                let _ = tx.send(true);
                return true;
            }
        }
        false
    }
}

/// Helper creating an unattached never-cancelled watch receiver (useful for tests & one-shot jobs).
pub fn never_cancel_rx() -> CancelRx {
    let (_tx, rx) = watch::channel(false);
    rx
}

pub fn is_cancelled(rx: &CancelRx) -> bool {
    *rx.borrow()
}
