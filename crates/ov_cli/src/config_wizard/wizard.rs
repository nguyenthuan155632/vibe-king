//! Interactive configuration entry point and main menu.

mod add;
mod admin;
mod credentials;
mod edit;
mod profiles;
mod prompts;
mod status;
mod users;

#[cfg(test)]
mod test_support;

use self::add::run_add_config;
use self::edit::run_edit_config;
use self::profiles::{run_delete_config, run_switch_config};
use self::prompts::{LiveRegion, PromptResult, print_cancelled, prompt_select};
use self::status::{live_status_box_frame, print_full_header, print_status_box};
use self::users::run_user_management;
use crate::config_wizard::store::ConfigStore;
use crate::error::Result;

pub async fn run_config_wizard() -> Result<()> {
    let store = ConfigStore::new()?;
    run_config_wizard_with_store(store).await
}

async fn run_config_wizard_with_store(store: ConfigStore) -> Result<()> {
    let mut ui = LiveRegion::default();
    print_full_header(live_status_box_frame().mode);
    print_status_box(&store).await?;

    loop {
        match prompt_select(
            &mut ui,
            "What would you like to configure?",
            "Choose action",
            &main_action_labels(),
            0,
            &[],
        )? {
            PromptResult::Value(0) => {
                if run_add_config(&store, &mut ui).await? {
                    return Ok(());
                }
            }
            PromptResult::Value(1) => {
                if run_switch_config(&store, &mut ui).await? {
                    return Ok(());
                }
            }
            PromptResult::Value(2) => {
                if run_edit_config(&store, &mut ui).await? {
                    return Ok(());
                }
            }
            PromptResult::Value(3) => {
                if run_delete_config(&store, &mut ui)? {
                    return Ok(());
                }
            }
            PromptResult::Value(4) => {
                if run_user_management(&store, &mut ui).await? {
                    return Ok(());
                }
            }
            PromptResult::Back | PromptResult::Quit => {
                print_cancelled(&mut ui)?;
                return Ok(());
            }
            PromptResult::Value(_) => unreachable!("selection is constrained by action list"),
        }
    }
}

pub(crate) fn main_action_labels() -> [&'static str; 5] {
    [
        "Add Config",
        "Switch Config",
        "Edit Config",
        "Delete Config",
        "User Management",
    ]
}

#[cfg(test)]
mod tests {
    use super::main_action_labels;

    #[test]
    fn wizard_main_actions_include_switch_config() {
        assert_eq!(
            main_action_labels().as_slice(),
            [
                "Add Config",
                "Switch Config",
                "Edit Config",
                "Delete Config",
                "User Management",
            ]
            .as_slice()
        );
    }
}
