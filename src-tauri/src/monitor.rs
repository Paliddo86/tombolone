//! Selezione del monitor di proiezione: logica pura, testabile senza Tauri.

/// Dati minimi di un monitor necessari alla scelta (descritti in modo indipendente da Tauri).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MonitorInfo {
    pub name: Option<String>,
    pub is_primary: bool,
}

/// Primo monitor non primario, `None` se non esiste un secondo schermo.
///
/// "primario" = flag del sistema oppure nome uguale a `primary_name` (fallback per i runtime
/// che non espongono il flag). L'ordine è quello del sistema: il primo schermo secondario vince.
pub fn choose_projection_monitor(
    monitors: &[MonitorInfo],
    primary_name: Option<&str>,
) -> Option<usize> {
    monitors.iter().position(|monitor| {
        let same_name = match (monitor.name.as_deref(), primary_name) {
            (Some(name), Some(primary)) => name == primary,
            _ => false,
        };
        !monitor.is_primary && !same_name
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn monitor(name: &str, is_primary: bool) -> MonitorInfo {
        MonitorInfo {
            name: Some(name.to_string()),
            is_primary,
        }
    }

    #[test]
    fn no_monitors_means_no_target() {
        assert_eq!(choose_projection_monitor(&[], Some("built-in")), None);
    }

    #[test]
    fn single_primary_monitor_means_no_target() {
        let monitors = [monitor("built-in", true)];
        assert_eq!(choose_projection_monitor(&monitors, Some("built-in")), None);
    }

    #[test]
    fn single_monitor_without_primary_name_and_flag_is_no_target() {
        let monitors = [monitor("built-in", true)];
        assert_eq!(choose_projection_monitor(&monitors, None), None);
    }

    #[test]
    fn secondary_monitor_is_chosen_by_flag() {
        let monitors = [monitor("built-in", true), monitor("hdmi", false)];
        assert_eq!(choose_projection_monitor(&monitors, Some("built-in")), Some(1));
    }

    #[test]
    fn primary_name_wins_over_a_missing_system_flag() {
        let monitors = [monitor("built-in", false), monitor("hdmi", false)];
        assert_eq!(choose_projection_monitor(&monitors, Some("built-in")), Some(1));
    }

    #[test]
    fn first_secondary_wins_when_several_are_attached() {
        let monitors = [
            monitor("built-in", true),
            monitor("hdmi-1", false),
            monitor("hdmi-2", false),
        ];
        assert_eq!(choose_projection_monitor(&monitors, Some("built-in")), Some(1));
    }

    #[test]
    fn unnamed_monitors_fall_back_to_primary_flag() {
        let monitors = [
            MonitorInfo { name: None, is_primary: true },
            MonitorInfo { name: None, is_primary: false },
        ];
        assert_eq!(choose_projection_monitor(&monitors, Some("built-in")), Some(1));
    }
}
