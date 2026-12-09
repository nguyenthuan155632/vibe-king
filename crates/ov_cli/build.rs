use std::env;

fn main() {
    println!("cargo:rerun-if-env-changed=VIBEKING_VERSION");
    println!("cargo:rerun-if-env-changed=SETUPTOOLS_SCM_PRETEND_VERSION_FOR_VIBEKING");

    let version = env::var("VIBEKING_VERSION")
        .ok()
        .filter(|value| !value.trim().is_empty())
        .or_else(|| {
            env::var("SETUPTOOLS_SCM_PRETEND_VERSION_FOR_VIBEKING")
                .ok()
                .filter(|value| !value.trim().is_empty())
        })
        .unwrap_or_else(|| env::var("CARGO_PKG_VERSION").expect("CARGO_PKG_VERSION must be set"));

    println!("cargo:rustc-env=VIBEKING_CLI_VERSION={version}");
}
