use std::{env, fs, path::PathBuf, process::Command};

fn main() {
    let out = PathBuf::from(env::var_os("OUT_DIR").unwrap());
    let release = env::var("PROFILE").unwrap() == "release";
    for name in ["wrike-injected.js", "task-po.js"] {
        println!("cargo:rerun-if-changed=src/{name}");
        if !release {
            fs::copy(format!("src/{name}"), out.join(name)).unwrap();
        }
    }
    if release {
        println!("cargo:rerun-if-changed=../scripts/pack-wrike.mjs");
        println!("cargo:rerun-if-changed=../package-lock.json");
        let status = Command::new("node")
            .arg("../scripts/pack-wrike.mjs")
            .arg(out)
            .status()
            .expect("Node is required to pack Wrike scripts");
        assert!(status.success(), "Failed to pack Wrike scripts");
    }
    tauri_build::build()
}
