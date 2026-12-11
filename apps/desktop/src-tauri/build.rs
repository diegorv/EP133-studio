use std::path::PathBuf;

// `include_str!` in main.rs reads this file through EP133_POLYFILL_PATH. Plain `cargo build`,
// `cargo run` and `cargo test` skip the Tauri `before*` hooks, so the guard names the fix instead of
// letting the compiler fail on a missing file. The rerun line makes a deleted file re-run this
// script rather than a stale successful build.
fn main() {
    let manifest_dir = PathBuf::from(std::env::var("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR"));
    let polyfill = manifest_dir.join("../dist/polyfill.js");
    println!("cargo:rerun-if-changed={}", polyfill.display());
    if !polyfill.exists() {
        panic!(
            "{} is missing; run `pnpm --filter @ep133/desktop build:polyfill`",
            polyfill.display()
        );
    }
    println!("cargo:rustc-env=EP133_POLYFILL_PATH={}", polyfill.display());

    tauri_build::build()
}
