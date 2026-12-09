//! CLI startup, configuration gates, and exit handling.

mod dispatch;

use crate::CliContext;
use crate::cli::preprocess::{
    CliInvocation, named_compile_conflict, plain_help_misuse, pre_parse_requires_cli_config_file,
    preprocess_cli_args,
};
use crate::cli::{Cli, UploadCliOptions, legacy_upload_option_error};
use crate::config::Config;
use crate::error::Error;
use crate::error_ui;
use crate::help_ui;
use crate::output::OutputFormat;
use clap::Parser;
use std::ffi::OsString;

fn resolve_output_format(cli_output: Option<OutputFormat>, config: &Config) -> OutputFormat {
    cli_output.unwrap_or_else(|| OutputFormat::from(config.output.as_str()))
}

fn render_explicit_help_request(args: &[OsString]) -> Option<String> {
    if !args
        .iter()
        .skip(1)
        .any(|arg| matches!(arg.to_str(), Some("-h" | "--help")))
    {
        return None;
    }

    let error = Cli::try_parse_from(args).err()?;
    if error.kind() != clap::error::ErrorKind::DisplayHelp {
        return None;
    }

    if help_ui::is_top_level_help_request(args) {
        return Some(help_ui::render_top_level_help());
    }
    help_ui::render_command_help_request(args).or_else(|| Some(error.to_string()))
}

pub(crate) async fn run() {
    let args = preprocess_cli_args(std::env::args_os().collect());
    if let Some(help) = render_explicit_help_request(&args) {
        print!("{help}");
        return;
    }
    let invocation = CliInvocation::parse(args);
    let args = &invocation.display_args;
    let command_display = error_ui::display_command(args);
    if help_ui::is_top_level_help_request(args) {
        print!("{}", help_ui::render_top_level_help());
        return;
    }
    if let Some(help) = help_ui::render_command_help_request(args) {
        print!("{help}");
        return;
    }
    if let Some(flag) = named_compile_conflict(args) {
        let (title, message, guidance) = (
            "Command Error",
            format!("--compile-name cannot be combined with {flag}."),
            "Save inputs with ov compile create --compile-name <name>, then run ov compile --compile-name <name>.\nSee https://docs.vibeking.invalid/en/getting-started/13-compile#submit-compilation",
        );
        error_ui::print_report(&error_ui::ErrorReport::new(title, message), false);
        eprintln!("\n{guidance}");
        std::process::exit(2);
    }
    if let Some(misuse) = plain_help_misuse(args) {
        let report = error_ui::report_for_plain_help_error(&command_display, misuse.help_command);
        error_ui::print_report(&report, false);
        std::process::exit(2);
    }

    let mut preloaded_required_config = if pre_parse_requires_cli_config_file(args) {
        match Config::load_required() {
            Ok(config) => Some(config),
            Err(e) => {
                error_ui::print_runtime_error(
                    &command_display,
                    &e,
                    invocation.output,
                    invocation.compact,
                    false,
                );
                std::process::exit(2);
            }
        }
    } else {
        None
    };

    let cli = match invocation.cli {
        Ok(cli) => cli,
        Err(error) => {
            if error.exit_code() == 0 {
                let _ = error.print();
            } else {
                let report = error_ui::report_for_clap_error(args, &error.to_string());
                error_ui::print_report(&report, false);
            }
            std::process::exit(error.exit_code());
        }
    };

    let output_override = cli.output;
    let compact = cli.compact;
    let legacy_upload_options = UploadCliOptions {
        progress: cli.progress,
        no_progress: cli.no_progress,
        verbose: cli.verbose,
    };
    if let Some(message) = legacy_upload_option_error(legacy_upload_options, &cli.command) {
        let report = error_ui::report_for_message_error(
            &command_display,
            "Command Error",
            message,
            vec![
                error_ui::ErrorAction::new("ov add-resource --help", "Show add-resource options"),
                error_ui::ErrorAction::new("ov add-skill --help", "Show add-skill options"),
            ],
        );
        error_ui::print_report(&report, false);
        std::process::exit(2);
    }

    // Check this before loading config so misplaced --sudo reports the command rule directly.
    if cli.sudo && !cli.command.supports_sudo() {
        let (title, message, actions) = (
            "Command Error",
            "--sudo is only supported for admin, system, reindex, task status, and task list commands.",
            vec![
                error_ui::ErrorAction::new("ov admin --help", "Show admin commands"),
                error_ui::ErrorAction::new("ov system --help", "Show system commands"),
                error_ui::ErrorAction::new("ov reindex --help", "Show reindex options"),
                error_ui::ErrorAction::new("ov task --help", "Show task commands"),
            ],
        );
        let report = error_ui::report_for_message_error(&command_display, title, message, actions);
        error_ui::print_report(&report, false);
        std::process::exit(2);
    }

    let config_result = if cli.command.requires_cli_config_file() {
        match preloaded_required_config.take() {
            Some(config) => Ok(config),
            None => Config::load_required(),
        }
    } else {
        Config::load_default()
    };
    let config = match config_result {
        Ok(config) => config,
        Err(e) => {
            error_ui::print_runtime_error(
                &command_display,
                &e,
                invocation.output,
                compact,
                cli.verbose,
            );
            std::process::exit(2);
        }
    };
    let output_format = resolve_output_format(output_override, &config);
    if !cli.command.allows_invalid_runtime_config()
        && let Err(e) = config.validate_runtime_values()
    {
        error_ui::print_runtime_error(&command_display, &e, output_format, compact, cli.verbose);
        std::process::exit(2);
    }
    let ctx = CliContext::from_config(
        config,
        output_format,
        compact,
        cli.account.clone(),
        cli.user.clone(),
        cli.actor_peer_id.clone(),
        cli.sudo,
        None,
        None,
        if cli.profile { Some(true) } else { None },
    );
    let verbose_errors = ctx.is_verbose();

    // Check if --sudo is used but root_api_key is not configured
    if ctx.sudo && ctx.config.root_api_key.is_none() {
        let (title, message, actions) = (
            "Configuration Error",
            "--sudo requires root_api_key in ~/.vibeking/ovcli.conf.",
            vec![
                error_ui::ErrorAction::new("ov config", "Edit the active config"),
                error_ui::ErrorAction::new("ov config show", "Show the active config"),
            ],
        );
        let report = error_ui::report_for_message_error(&command_display, title, message, actions);
        error_ui::print_report(&report, false);
        std::process::exit(2);
    };

    let result = dispatch::dispatch(cli.command, ctx, legacy_upload_options).await;

    if let Err(e) = result {
        if e.code() == "INTERRUPTED" {
            if matches!(output_format, OutputFormat::Json) {
                error_ui::print_runtime_error(
                    &command_display,
                    &e,
                    output_format,
                    compact,
                    verbose_errors,
                );
            } else if let Error::Api { message, .. } = &e {
                eprintln!("{message}");
            }
            std::process::exit(130);
        }
        if !matches!(e, Error::AlreadyReported) {
            error_ui::print_runtime_error(
                &command_display,
                &e,
                output_format,
                compact,
                verbose_errors,
            );
        }
        std::process::exit(1);
    }
}

#[cfg(test)]
#[path = "tests.rs"]
mod tests;
