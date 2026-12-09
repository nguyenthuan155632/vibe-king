use crate::app::{render_explicit_help_request, resolve_output_format};
use crate::cli::Cli;
use crate::cli::tests::os_args;
use crate::config::Config;
use crate::output::OutputFormat;
use clap::Parser;

#[test]
fn configured_output_is_used_unless_cli_overrides_it() {
    let config = Config {
        output: "json".to_string(),
        ..Config::default()
    };

    assert_eq!(resolve_output_format(None, &config), OutputFormat::Json);
    assert_eq!(
        resolve_output_format(Some(OutputFormat::Table), &config),
        OutputFormat::Table
    );
    let cli = Cli::try_parse_from(["ov", "status"]).unwrap();
    assert_eq!(cli.output, None);

    let invalid_config = Config {
        output: "yaml".to_string(),
        ..Config::default()
    };
    assert_eq!(
        resolve_output_format(None, &invalid_config),
        OutputFormat::Table,
        "repair commands need a safe fallback for invalid persisted output"
    );
}

#[test]
fn only_explicit_clap_help_renders_before_parsing() {
    for args in [
        ["ov", "--help"].as_slice(),
        ["ov", "-h"].as_slice(),
        ["ov", "status", "--help"].as_slice(),
        ["ov", "system", "wait", "-h"].as_slice(),
    ] {
        assert!(
            render_explicit_help_request(&os_args(args)).is_some(),
            "{args:?} should render explicit help"
        );
    }

    for args in [
        ["ov", "status"].as_slice(),
        ["ov", "task"].as_slice(),
        ["ov", "-help"].as_slice(),
        ["ov", "--account", "--help", "status"].as_slice(),
    ] {
        assert!(
            render_explicit_help_request(&os_args(args)).is_none(),
            "{args:?} should not render explicit help"
        );
    }
}
