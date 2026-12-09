use colored::Colorize;
use unicode_width::UnicodeWidthStr;

use crate::{
    config::{Config, display_config_home},
    config_wizard::ConfigKind,
    error::Error,
    theme,
};

const LABEL_WIDTH: usize = 14;
const ACTION_WIDTH: usize = 26;
const NAME_WIDTH: usize = 17;
const KIND_WIDTH: usize = 18;

#[derive(Debug, Clone)]
pub(crate) struct SwitchConfigRow {
    pub name: String,
    pub kind: ConfigKind,
    pub is_active: bool,
}

pub(crate) fn render_validate_success(config: &Config, active_name: Option<&str>) -> String {
    let mut lines = Vec::new();
    let kind = kind_label(ConfigKind::from_config(config));
    let active = active_name.unwrap_or(unknown());

    lines.push(title("VIBEKING CONFIG CHECK"));
    lines.push(String::new());
    lines.push(section("Config"));
    lines.push(detail_line("Active", active_value(active, kind)));
    lines.push(detail_line("Server", path_value(&config.url)));
    lines.push(detail_line(
        "Config home",
        path_value(&display_config_home()),
    ));
    lines.push(String::new());
    lines.push(section("Checks"));
    lines.push(detail_line("Config file", ok_value("valid")));
    lines.push(detail_line("Server", ok_value("reachable")));
    lines.push(detail_line("Auth", ok_value("accepted")));
    lines.push(detail_line("Health", ok_value("healthy")));
    lines.push(String::new());
    lines.push(section("Next"));
    lines.push(action_line("ov status", "Full system diagnostics"));
    lines.push(action_line("ov config switch", "Use another config"));
    lines.push(action_line("ov config", "Add, edit, or delete configs"));

    format!("{}\n", lines.join("\n"))
}

pub(crate) fn render_validate_failure(
    config: &Config,
    active_name: Option<&str>,
    error: &Error,
) -> String {
    let mut lines = Vec::new();
    let kind = kind_label(ConfigKind::from_config(config));
    let active = active_name.unwrap_or(unknown());
    let classification = ValidationFailureKind::from_error(error);

    lines.push(title("VIBEKING CONFIG CHECK"));
    lines.push(String::new());
    lines.push(section("Config"));
    lines.push(detail_line("Active", active_value(active, kind)));
    lines.push(detail_line("Server", path_value(&config.url)));
    lines.push(detail_line(
        "Config home",
        path_value(&display_config_home()),
    ));
    lines.push(String::new());
    lines.push(section("Checks"));
    lines.push(detail_line("Config file", ok_value("valid")));
    lines.push(detail_line("Server", classification.server_check()));
    lines.push(detail_line("Auth", classification.auth_check()));
    lines.push(detail_line("Health", classification.health_check()));
    lines.push(String::new());
    lines.push(section("Issue"));
    lines.push(format!("  {}", theme::error(classification.message())));
    lines.push(String::new());
    lines.push(section("Try"));
    lines.push(action_line("ov health", "Quick server probe"));
    lines.push(action_line("ov config", "Edit this config"));
    lines.push(action_line("ov config switch", "Use another config"));

    format!("{}\n", lines.join("\n"))
}

pub(crate) fn render_switch_header(
    active_name: Option<&str>,
    active_kind: Option<ConfigKind>,
    invalid_config_names: &[String],
) -> String {
    let mut lines = Vec::new();
    lines.push(title("VIBEKING CONFIG SWITCH"));
    lines.push(String::new());
    match (active_name, active_kind) {
        (Some(name), Some(kind)) => lines.push(format!(
            "{} {}",
            theme::muted("Active:"),
            active_value(name, kind_label(kind))
        )),
        _ => lines.push(format!(
            "{} {}",
            theme::muted("Active:"),
            unknown_value("none")
        )),
    }
    if let Some(warning) = invalid_saved_configs_notice(invalid_config_names) {
        lines.push(String::new());
        lines.push(warning);
    }
    format!("{}\n", lines.join("\n"))
}

pub(crate) fn switch_labels(rows: &[SwitchConfigRow]) -> Vec<String> {
    rows.iter()
        .map(|row| {
            let name = theme::command(pad_to_display_width(&row.name, NAME_WIDTH)).bold();
            let kind = theme::strong(pad_to_display_width(kind_label(row.kind), KIND_WIDTH));
            if row.is_active {
                format!("{name}{kind}{}", theme::error("[Active]").bold())
            } else {
                format!("{name}{kind}")
            }
        })
        .collect()
}

pub(crate) fn render_no_saved_configs(invalid_config_names: &[String]) -> String {
    let mut lines = Vec::new();
    lines.push(title("VIBEKING CONFIG SWITCH"));
    lines.push(String::new());
    lines.push(section("No saved configs"));
    lines.push(format!(
        "  {}",
        theme::muted("Run ov config to add and save a config first.")
    ));
    if let Some(warning) = invalid_saved_configs_notice(invalid_config_names) {
        lines.push(String::new());
        lines.push(warning);
    }
    format!("{}\n", lines.join("\n"))
}

pub(crate) fn render_switch_success(name: &str) -> String {
    format!(
        "{} {}\n{}\n",
        theme::success("✓").bold(),
        theme::success(copy_switch_success(name)).bold(),
        format!("  {}", theme::muted("Run ov status to inspect it."))
    )
}

pub(crate) fn render_switch_validation_failure(name: &str, error: &Error) -> String {
    let classification = ValidationFailureKind::from_error(error);
    format!(
        "{}\n\n{}\n  {}\n  {}\n\n{}",
        title("VIBEKING CONFIG SWITCH"),
        section("Issue"),
        theme::error(copy_target_validation_failed(name)),
        theme::muted(classification.message()),
        action_line("ov config", "Edit this config")
    )
}

fn unknown() -> &'static str {
    "unknown"
}

fn kind_label(kind: ConfigKind) -> &'static str {
    kind.compact_label()
}

fn copy_switch_success(name: &str) -> String {
    format!("Switched active config to '{name}'.")
}

fn copy_target_validation_failed(name: &str) -> String {
    format!("Target config '{name}' failed validation.")
}

fn invalid_saved_configs_notice(invalid_config_names: &[String]) -> Option<String> {
    if invalid_config_names.is_empty() {
        return None;
    }

    let names = invalid_config_names.join(", ");
    Some(format!(
        "  {}",
        theme::warning(format!(
            "Note: Saved configs with damaged JSON structure were skipped: {names}."
        ))
        .bold()
    ))
}

fn title(value: &str) -> String {
    theme::brand_title(value).bold().to_string()
}

fn section(value: &str) -> String {
    theme::heading(value).bold().to_string()
}

fn detail_line(label: &str, value: String) -> String {
    let label = theme::muted(pad_to_display_width(label, LABEL_WIDTH));
    format!("  {label}{value}")
}

fn action_line(command: &str, description: &str) -> String {
    let command = theme::command(pad_to_display_width(command, ACTION_WIDTH)).bold();
    format!("  {command}{}", theme::muted(description))
}

fn pad_to_display_width(value: &str, width: usize) -> String {
    format!(
        "{}{}",
        value,
        " ".repeat(width.saturating_sub(UnicodeWidthStr::width(value)))
    )
}

fn active_value(name: &str, kind: &str) -> String {
    format!(
        "{} {}",
        theme::config_name(name).bold(),
        theme::strong(format!("({kind})"))
    )
}

fn path_value(value: &str) -> String {
    theme::value(value).to_string()
}

fn ok_value(value: &str) -> String {
    theme::success(value).bold().to_string()
}

fn warn_value(value: &str) -> String {
    theme::warning(value).bold().to_string()
}

fn fail_value(value: &str) -> String {
    theme::error(value).bold().to_string()
}

fn unknown_value(value: &str) -> String {
    theme::muted(value).to_string()
}

#[derive(Debug, Clone, Copy)]
enum ValidationFailureKind {
    Network,
    Timeout,
    Auth,
    Unhealthy,
    Other,
}

impl ValidationFailureKind {
    fn from_error(error: &Error) -> Self {
        match error {
            Error::Network(message) if message.contains("unhealthy") => Self::Unhealthy,
            Error::Network(_) => Self::Network,
            Error::Timeout(_) => Self::Timeout,
            error @ Error::Api { .. } if error.code() == "UNAUTHENTICATED" => Self::Auth,
            _ => Self::Other,
        }
    }

    fn server_check(self) -> String {
        match self {
            Self::Network => fail_value("unreachable"),
            Self::Timeout => fail_value("timed out"),
            Self::Auth | Self::Unhealthy => ok_value("reachable"),
            Self::Other => warn_value(unknown()),
        }
    }

    fn auth_check(self) -> String {
        match self {
            Self::Auth => fail_value("rejected"),
            Self::Network | Self::Timeout => warn_value("not checked"),
            Self::Unhealthy => ok_value("accepted"),
            Self::Other => warn_value(unknown()),
        }
    }

    fn health_check(self) -> String {
        match self {
            Self::Unhealthy => fail_value("unhealthy"),
            Self::Network | Self::Timeout | Self::Auth => warn_value("not checked"),
            Self::Other => warn_value(unknown()),
        }
    }

    fn message(self) -> &'static str {
        match self {
            Self::Network => "Could not reach the configured VibeKing server.",
            Self::Timeout => "VibeKing did not respond before the configured timeout expired.",
            Self::Auth => "VibeKing rejected the API key for this config.",
            Self::Unhealthy => "VibeKing is reachable but reported an unhealthy state.",
            Self::Other => "The active config could not be validated.",
        }
    }
}

#[cfg(test)]
mod tests {
    use crate::{config::Config, config_wizard::ConfigKind, error::Error};

    #[test]
    fn validate_success_rendering_is_styled_and_actionable() {
        let config = sample_config();

        colored::control::set_override(true);
        let rendered = super::render_validate_success(&config, Some("VPS"));
        colored::control::unset_override();

        assert!(rendered.contains("\u{1b}["));

        let plain = strip_ansi(&rendered);
        assert!(plain.contains("VIBEKING CONFIG CHECK"));
        assert!(plain.contains("Active        VPS (Custom)"));
        assert!(plain.contains("Server        http://127.0.0.1:1933"));
        assert!(plain.contains("Config file   valid"));
        assert!(plain.contains("Server        reachable"));
        assert!(plain.contains("Auth          accepted"));
        assert!(plain.contains("Health        healthy"));
        assert!(plain.contains("ov status                 Full system diagnostics"));
        assert!(plain.contains("ov config switch          Use another config"));
    }

    #[test]
    fn validate_failure_rendering_hides_raw_error_and_suggests_recovery() {
        let config = sample_config();
        let error = Error::Network("connection refused at 127.0.0.1:1933".to_string());

        let rendered = super::render_validate_failure(&config, Some("VPS"), &error);
        let plain = strip_ansi(&rendered);

        assert!(plain.contains("VIBEKING CONFIG CHECK"));
        assert!(plain.contains("Server        unreachable"));
        assert!(plain.contains("Auth          not checked"));
        assert!(plain.contains("Could not reach the configured VibeKing server."));
        assert!(plain.contains("ov health                 Quick server probe"));
        assert!(!plain.contains("connection refused"));
    }

    #[test]
    fn switch_labels_mark_active_once_without_url() {
        let labels = super::switch_labels(&[
            super::SwitchConfigRow {
                name: "local".to_string(),
                kind: ConfigKind::Custom,
                is_active: true,
            },
            super::SwitchConfigRow {
                name: "ov-service-799f84".to_string(),
                kind: ConfigKind::VibeKingService,
                is_active: false,
            },
        ]);

        let plain = strip_ansi(&labels.join("\n"));
        assert!(plain.lines().any(|line| line.contains("local")
            && line.contains("Custom")
            && line.contains("[Active]")));
        assert!(plain.lines().any(|line| line.contains("ov-service-799f84")
            && line.contains("VibeKing Service")
            && !line.contains("VolcEngine Cloud")
            && !line.contains("[Active]")));
        assert_eq!(plain.matches("[Active]").count(), 1);
        assert!(!plain.contains("http://"));
        assert!(!plain.contains("https://"));
    }

    fn sample_config() -> Config {
        Config {
            url: "http://127.0.0.1:1933".to_string(),
            ..Config::default()
        }
    }

    fn strip_ansi(input: &str) -> String {
        let mut output = String::with_capacity(input.len());
        let mut chars = input.chars().peekable();

        while let Some(ch) = chars.next() {
            if ch == '\u{1b}' && chars.peek() == Some(&'[') {
                chars.next();
                for next in chars.by_ref() {
                    if next.is_ascii_alphabetic() {
                        break;
                    }
                }
                continue;
            }
            output.push(ch);
        }

        output
    }
}
