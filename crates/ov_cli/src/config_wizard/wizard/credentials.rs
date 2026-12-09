//! Credential choices, identity prompts, role validation, and key guidance.

use super::prompts::{InputValueLabel, LiveRegion, PromptResult, prompt_text, status_live_lines};
use crate::config::Config;
use crate::config_wizard::store::{
    ApiKeyRole, BYTEPLUS_SERVICE_URL, ConfigDraft, ConfigKind, IdentityField, build_config,
    custom_allows_empty_api_key,
    validate_candidate_config, validate_candidate_config_with_role, validate_identity_value,
};
use crate::error::{Error, Result};
use crate::theme;
use colored::Colorize;

const VIBEKING_SERVICE_API_KEY_URL: &str =
    "https://console.volcengine.com/vikingdb/vibeking/region:vibeking+cn-beijing";

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum IdentityMode {
    LocalNoKey,
    RootKey,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum CustomKeyMode {
    NoKey,
    UserKey,
    RootKey,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum CustomEditKeyAction {
    Keep,
    SetUserKey,
    SetRootKey,
    UseRootForNormal,
    ClearRootKey,
    ClearAllKeys,
}

pub(super) fn provider_labels() -> [&'static str; 2] {
    ["VibeKing Managed Service", "Custom"]
}

pub(super) fn api_key_label(optional: bool) -> &'static str {
    match optional {
        true => "API key (optional)",
        false => "API key",
    }
}

pub(super) fn custom_api_key_input_label(mode: CustomKeyMode) -> &'static str {
    match mode {
        CustomKeyMode::RootKey => "Root API key",
        CustomKeyMode::UserKey => "User API key",
        CustomKeyMode::NoKey => "API key",
    }
}

pub(super) fn custom_api_key_input_helper_lines(mode: CustomKeyMode) -> Vec<String> {
    let copy = match mode {
        CustomKeyMode::RootKey => "For self-hosted admin setup and --sudo commands.",
        CustomKeyMode::UserKey => "For normal VibeKing commands.",
        CustomKeyMode::NoKey => "Optional for local servers. Add one if auth is enabled.",
    };
    vec![theme::muted(copy).to_string()]
}

pub(super) fn custom_key_mode_labels(allow_empty: bool) -> Vec<&'static str> {
    match allow_empty {
        true => vec!["No key / local dev", "User API key", "Root API key"],
        false => vec!["User API key", "Root API key"],
    }
}

pub(super) fn custom_key_mode_for_selection(allow_empty: bool, index: usize) -> CustomKeyMode {
    match (allow_empty, index) {
        (true, 0) => CustomKeyMode::NoKey,
        (true, 1) | (false, 0) => CustomKeyMode::UserKey,
        _ => CustomKeyMode::RootKey,
    }
}

pub(super) fn edit_custom_key_actions(
    has_normal_user_key: bool,
    has_root_key: bool,
) -> Vec<CustomEditKeyAction> {
    if !has_normal_user_key && !has_root_key {
        return vec![
            CustomEditKeyAction::SetUserKey,
            CustomEditKeyAction::SetRootKey,
        ];
    }

    let mut actions = vec![
        CustomEditKeyAction::Keep,
        CustomEditKeyAction::SetUserKey,
        CustomEditKeyAction::SetRootKey,
    ];
    if has_normal_user_key && has_root_key {
        actions.push(CustomEditKeyAction::UseRootForNormal);
    }
    if has_root_key {
        actions.push(CustomEditKeyAction::ClearRootKey);
    }
    actions.push(CustomEditKeyAction::ClearAllKeys);
    actions
}

#[cfg(test)]
fn edit_custom_key_action_labels(
    has_normal_user_key: bool,
    has_root_key: bool,
) -> Vec<&'static str> {
    edit_custom_key_actions(has_normal_user_key, has_root_key)
        .into_iter()
        .map(custom_edit_key_action_label)
        .collect()
}

pub(super) fn custom_edit_key_action_label(action: CustomEditKeyAction) -> &'static str {
    match action {
        CustomEditKeyAction::Keep => "Keep existing API keys",
        CustomEditKeyAction::SetUserKey => "Set normal user API key",
        CustomEditKeyAction::SetRootKey => "Set root API key",
        CustomEditKeyAction::UseRootForNormal => "Use root key for normal commands",
        CustomEditKeyAction::ClearRootKey => "Clear root API key",
        CustomEditKeyAction::ClearAllKeys => "Clear all API keys",
    }
}

pub(super) fn root_key_redirect_labels() -> [&'static str; 3] {
    ["Continue as root key", "Re-enter user key", "Cancel"]
}

pub(super) fn root_key_redirect_helper_lines() -> Vec<String> {
    vec![
        theme::warning("This key has root access. Root keys are for admin and --sudo commands.")
            .to_string(),
    ]
}

pub(super) fn user_key_redirect_labels() -> [&'static str; 3] {
    ["Continue as user key", "Re-enter root key", "Cancel"]
}

pub(super) fn user_key_redirect_helper_lines() -> Vec<String> {
    vec![
        theme::warning("This key does not have root access. User keys are for normal commands.")
            .to_string(),
    ]
}

pub(super) fn should_confirm_detected_root_key(
    kind: ConfigKind,
    key_mode: Option<CustomKeyMode>,
    api_key_role: Option<ApiKeyRole>,
) -> bool {
    kind == ConfigKind::Custom
        && key_mode == Some(CustomKeyMode::UserKey)
        && api_key_role == Some(ApiKeyRole::Root)
}

pub(super) fn should_confirm_detected_user_key(
    kind: ConfigKind,
    key_mode: Option<CustomKeyMode>,
    api_key_role: Option<ApiKeyRole>,
) -> bool {
    kind == ConfigKind::Custom
        && key_mode == Some(CustomKeyMode::RootKey)
        && api_key_role == Some(ApiKeyRole::Regular)
}

pub(super) fn has_non_empty(value: Option<&str>) -> bool {
    value.is_some_and(|value| !value.trim().is_empty())
}

pub(super) fn has_normal_user_key(api_key: Option<&str>, root_api_key: Option<&str>) -> bool {
    let Some(api_key) = api_key.filter(|value| !value.trim().is_empty()) else {
        return false;
    };
    root_api_key
        .filter(|value| !value.trim().is_empty())
        .is_none_or(|root_api_key| root_api_key != api_key)
}

pub(crate) fn vibeking_service_validation_failure_choices() -> [&'static str; 2] {
    ["Retry API key", "Cancel"]
}

pub(crate) fn custom_validation_failure_choices() -> [&'static str; 3] {
    ["Edit server URL", "Edit API key", "Cancel"]
}

pub(crate) fn edit_api_key_choice_labels(
    kind: ConfigKind,
    has_existing: bool,
) -> Vec<&'static str> {
    if !has_existing {
        return Vec::new();
    }

    match kind {
        ConfigKind::VibeKingService => vec!["Keep existing API key", "Replace API key"],
        ConfigKind::Custom => {
            vec!["Keep existing API key", "Replace API key", "Clear API key"]
        }
    }
}

pub(crate) fn should_prompt_root_identity(
    api_key_role: Option<ApiKeyRole>,
    api_key_was_entered: bool,
    account: Option<&str>,
    user: Option<&str>,
) -> bool {
    api_key_role == Some(ApiKeyRole::Root)
        && (api_key_was_entered || is_blank(account) || is_blank(user))
}

pub(super) struct ValidatedConfig {
    pub(super) config: Config,
    pub(super) api_key_role: Option<ApiKeyRole>,
    pub(super) root_api_key_role: Option<ApiKeyRole>,
}

pub(super) async fn validate_draft(
    ui: &mut LiveRegion,
    section: &str,
    draft: &ConfigDraft,
) -> Result<ValidatedConfig> {
    let mut config = build_config(draft)?;
    let require_api_key = draft.kind == ConfigKind::VibeKingService
        || (draft.kind == ConfigKind::Custom && !custom_allows_empty_api_key(&draft.url));
    ui.render(&status_live_lines(section, "Validating connection..."))?;
    let mut root_api_key_role = None;
    let api_key_role = if config
        .api_key
        .as_deref()
        .is_some_and(|key| !key.trim().is_empty())
    {
        let configured_root_api_key = config
            .root_api_key
            .as_deref()
            .filter(|key| !key.trim().is_empty())
            .map(str::to_string);
        let mut detection_config = config.clone();
        detection_config.account = None;
        detection_config.user = None;
        let role = validate_candidate_config_with_role(&detection_config, require_api_key).await?;
        if config.root_api_key.as_deref() == config.api_key.as_deref() {
            root_api_key_role = role;
        }
        if role == Some(ApiKeyRole::Root) {
            if configured_root_api_key.is_none() {
                config.root_api_key = config.api_key.clone();
                root_api_key_role = role;
            }
            let has_identity = config
                .account
                .as_deref()
                .is_some_and(|value| !value.trim().is_empty())
                && config
                    .user
                    .as_deref()
                    .is_some_and(|value| !value.trim().is_empty());
            if has_identity {
                validate_candidate_config(&config, require_api_key).await?;
            }
        } else {
            if let Some(root_api_key) = configured_root_api_key.as_deref() {
                if config.api_key.as_deref() == Some(root_api_key) {
                    config.root_api_key = None;
                    root_api_key_role = role;
                } else {
                    root_api_key_role = Some(
                        validate_root_api_key_role(&config, root_api_key, require_api_key).await?,
                    );
                    if root_api_key_role != Some(ApiKeyRole::Root) {
                        config.root_api_key = None;
                    }
                }
            }
            config.account = None;
            config.user = None;
        }
        role
    } else {
        validate_candidate_config(&config, require_api_key).await?;
        None
    };
    Ok(ValidatedConfig {
        config,
        api_key_role,
        root_api_key_role,
    })
}

async fn validate_root_api_key_role(
    config: &Config,
    root_api_key: &str,
    require_api_key: bool,
) -> Result<ApiKeyRole> {
    let mut root_config = config.clone();
    root_config.api_key = Some(root_api_key.to_string());
    root_config.root_api_key = Some(root_api_key.to_string());
    root_config.account = None;
    root_config.user = None;

    match validate_candidate_config_with_role(&root_config, require_api_key).await? {
        Some(role) => Ok(role),
        None => Err(Error::Config(
            "Expected a root API key, but the server rejected root access.".to_string(),
        )),
    }
}

pub(super) fn root_key_normal_command_notice_lines(config: &Config) -> Vec<String> {
    if !root_key_used_for_normal_commands(config) {
        return Vec::new();
    }

    vec![
        root_key_configured_notice(),
        normal_commands_root_key_notice(),
        least_privilege_user_key_notice(),
    ]
}

fn root_key_configured_notice() -> String {
    format!(
        "{}{}",
        theme::warning("Root key").bold(),
        theme::body(" configured.")
    )
}

fn normal_commands_root_key_notice() -> String {
    format!(
        "{}{}{}{}",
        theme::strong("Normal commands"),
        theme::body(" will use this key until you set a "),
        theme::warning("separate user API key").bold(),
        theme::body("."),
    )
}

fn least_privilege_user_key_notice() -> String {
    format!(
        "{}{}{}{}{}{}{}{}{}",
        theme::body("For "),
        theme::warning("least privilege").bold(),
        theme::body(", run "),
        theme::command("ov config").bold(),
        theme::body(" -> "),
        theme::strong("Edit Config"),
        theme::body(" -> "),
        theme::strong("Set normal user API key"),
        theme::body("."),
    )
}

pub(super) fn root_key_used_for_normal_commands(config: &Config) -> bool {
    if ConfigKind::from_config(config) != ConfigKind::Custom {
        return false;
    }

    let Some(api_key) = config.api_key.as_deref().map(str::trim) else {
        return false;
    };
    let Some(root_api_key) = config.root_api_key.as_deref().map(str::trim) else {
        return false;
    };

    !api_key.is_empty() && api_key == root_api_key
}

pub(super) fn vibeking_service_api_key_helper_lines(url: &str) -> Vec<String> {
    if url.trim_end_matches('/') == BYTEPLUS_SERVICE_URL {
        return vec![
            theme::muted(format!("Server: {url}")).to_string(),
            theme::muted("Enter your BytePlus VibeKing API key.").to_string(),
        ];
    }
    vec![
        format!(
            "{} {}",
            theme::muted("Get your API key:"),
            VIBEKING_SERVICE_API_KEY_URL
        ),
        theme::muted("Go to User Management → API Key to view and copy your key.").to_string(),
    ]
}

pub(crate) fn custom_api_key_helper_lines(allow_empty: bool) -> Vec<String> {
    let copy = if allow_empty {
        "Optional for local servers. Add one if auth is enabled."
    } else {
        "Required for remote custom servers."
    };
    vec![theme::muted(copy).to_string()]
}

pub(super) fn prompt_identity_value(
    ui: &mut LiveRegion,
    section: &str,
    prompt: &str,
    field: IdentityField,
    mode: IdentityMode,
) -> Result<PromptResult<String>> {
    let (default, value_label, helper_lines) = identity_prompt_parts(mode);
    let mut error: Option<String> = None;
    loop {
        let mut lines = helper_lines.clone();
        if let Some(value) = error.as_ref() {
            lines.push(theme::error(value).to_string());
        }
        match prompt_text(
            ui,
            section,
            prompt,
            default,
            value_label,
            false,
            false,
            &lines,
        )? {
            PromptResult::Value(value) => match validate_identity_value(&value, field) {
                Ok(()) => return Ok(PromptResult::Value(value)),
                Err(next_error) => error = Some(next_error.to_string()),
            },
            PromptResult::Back => return Ok(PromptResult::Back),
            PromptResult::Quit => return Ok(PromptResult::Quit),
        }
    }
}

pub(super) fn identity_prompt_parts(
    mode: IdentityMode,
) -> (Option<&'static str>, Option<InputValueLabel>, Vec<String>) {
    match mode {
        IdentityMode::LocalNoKey => (
            Some("default"),
            Some(InputValueLabel::Default),
            vec![theme::muted("Local no-key identity.").to_string()],
        ),
        IdentityMode::RootKey => (
            None,
            None,
            vec![theme::muted("Root API keys require an explicit account and user.").to_string()],
        ),
    }
}

pub(super) fn empty_to_none(value: String) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

pub(super) fn non_empty_string(value: &str) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

pub(super) fn non_empty_str(value: &str) -> Option<&str> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed)
    }
}

fn is_blank(value: Option<&str>) -> bool {
    value.is_none_or(|value| value.trim().is_empty())
}

#[cfg(test)]
#[path = "tests/credentials.rs"]
mod tests;
