use std::sync::atomic::{AtomicU64, Ordering};
use std::time::SystemTime;

/// A fixed "now" in Unix microseconds, or 0 for the real clock. Only `seed-demo` sets it,
/// so the history it writes can be backdated; nothing a server runs ever does.
static OVERRIDE_US: AtomicU64 = AtomicU64::new(0);

/// Make every clock read return `us` (Unix microseconds) until cleared with `None`.
pub fn set_override(us: Option<u64>) {
    OVERRIDE_US.store(us.unwrap_or(0), Ordering::Relaxed);
}

fn real_us() -> u64 {
    SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .unwrap()
        .as_micros() as u64
}

/// Current Unix time in whole seconds (UTC). Used for all created/updated/expiry timestamps.
pub fn now_sec() -> u64 {
    now_us() / 1_000_000
}

/// Current Unix time in milliseconds (UTC), signed so it can be differenced against a
/// client's own clock without underflowing when the client is behind.
pub fn now_ms() -> i64 {
    (now_us() / 1_000) as i64
}

/// Current Unix time in microseconds (UTC). Used where seconds are too coarse to order
/// writes, e.g. the contact feed's `contact_key`.
pub fn now_us() -> u64 {
    match OVERRIDE_US.load(Ordering::Relaxed) {
        0 => real_us(),
        us => us,
    }
}
