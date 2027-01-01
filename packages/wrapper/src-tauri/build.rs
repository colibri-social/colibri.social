fn xcode_clang() -> Option<std::path::PathBuf> {
    let output = std::process::Command::new("xcrun")
        .args(["-f", "clang"])
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let path = String::from_utf8(output.stdout).ok()?;
    let path = path.trim();
    if path.is_empty() {
        None
    } else {
        Some(std::path::PathBuf::from(path))
    }
}

fn app_version() -> String {
    println!("cargo:rerun-if-changed=../package.json");

    let package = std::fs::read_to_string("../package.json").expect("package.json is missing");
    let package: serde_json::Value =
        serde_json::from_str(&package).expect("package.json is invalid");

    package["version"]
        .as_str()
        .expect("package.json has no version")
        .to_string()
}

fn main() {
    println!("cargo:rustc-env=COLIBRI_VERSION={}", app_version());

    let target_os = std::env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
    if target_os == "macos" || target_os == "ios" {
        let mut build = cc::Build::new();
        if let Some(clang) = xcode_clang() {
            build.compiler(clang);
        }
        build
            .file("src/web_auth.m")
            .file("src/apns.m")
            .file("src/time_format.m")
            .flag("-fobjc-arc")
            .compile("colibri_web_auth");
        println!("cargo:rustc-link-lib=framework=AuthenticationServices");
        println!("cargo:rustc-link-lib=framework=UserNotifications");
        if target_os == "ios" {
            println!("cargo:rustc-link-lib=framework=UIKit");
            println!("cargo:rustc-link-lib=framework=Photos");
        } else {
            println!("cargo:rustc-link-lib=framework=AppKit");
        }
        println!("cargo:rerun-if-changed=src/web_auth.m");
        println!("cargo:rerun-if-changed=src/apns.m");
        println!("cargo:rerun-if-changed=src/time_format.m");
    }
    if target_os == "linux" {
        println!("cargo:rustc-link-arg-bins=-Wl,-rpath,$ORIGIN:$ORIGIN/../lib/colibri-social:$ORIGIN/../lib");
    }
    tauri_build::build()
}
