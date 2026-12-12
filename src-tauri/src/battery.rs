//! The laptop's battery, for the low-battery banner.
//!
//! The service that started Phase 8 was lost to a flat laptop with no way to
//! charge it. Windows' own warning comes at a minute or so; the banner this
//! feeds comes at 20%, early enough that "open Hot Dads on the phone" has
//! minutes rather than seconds. It only ever informs: nothing here can stop the
//! till (ADR, banners never block).

use serde::Serialize;

#[derive(Clone, Copy, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BatteryStatus {
    pub on_battery: bool,
    pub percent: u8,
}

/// `None` when there is nothing to report: a desktop with no battery, a
/// reading Windows marks unknown, or any platform but Windows. The banner
/// treats `None` as "no banner", never as an error.
#[tauri::command]
pub fn battery_status() -> Option<BatteryStatus> {
    read()
}

#[cfg(windows)]
fn read() -> Option<BatteryStatus> {
    use windows_sys::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
    let mut s: SYSTEM_POWER_STATUS = unsafe { std::mem::zeroed() };
    // SAFETY: a plain out-parameter struct, zeroed and owned here.
    if unsafe { GetSystemPowerStatus(&mut s) } == 0 {
        return None;
    }
    interpret(s.ACLineStatus, s.BatteryFlag, s.BatteryLifePercent)
}

#[cfg(not(windows))]
fn read() -> Option<BatteryStatus> {
    None
}

/// Windows' three bytes, read. 128 in the flag is "no battery"; 255 anywhere
/// is "unknown". AC 0 is on battery, 1 is plugged in.
#[cfg_attr(not(windows), allow(dead_code))]
fn interpret(ac_line: u8, flag: u8, percent: u8) -> Option<BatteryStatus> {
    if flag == 255 || flag & 128 != 0 || percent > 100 || ac_line == 255 {
        return None;
    }
    Some(BatteryStatus { on_battery: ac_line == 0, percent })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn readings() {
        assert_eq!(interpret(0, 0, 18), Some(BatteryStatus { on_battery: true, percent: 18 }));
        assert_eq!(interpret(1, 8, 64), Some(BatteryStatus { on_battery: false, percent: 64 }));
        // No battery (a desktop), unknown percent, unknown power: no banner.
        assert_eq!(interpret(1, 128, 255), None);
        assert_eq!(interpret(0, 0, 255), None);
        assert_eq!(interpret(255, 0, 50), None);
    }
}
