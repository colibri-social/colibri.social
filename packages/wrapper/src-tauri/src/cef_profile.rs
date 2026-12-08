use std::ffi::OsString;
use std::path::{Path, PathBuf};

const PROFILE_DIR: &str = "cef";
const DISK_CACHE_DIR: &str = "cef-cache";

#[derive(Debug, PartialEq, Eq)]
enum Step {
    UseNew,
    UseOld,
    Move,
}

pub struct Locations {
    profile: PathBuf,
    legacy_profile: PathBuf,
    disk_cache: PathBuf,
}

impl Locations {
    pub fn from_env(identifier: &str) -> Option<Self> {
        let var = |name: &str| std::env::var_os(name);

        let data = xdg_base(var("XDG_DATA_HOME"), var("HOME"), ".local/share")?;
        let cache = xdg_base(var("XDG_CACHE_HOME"), var("HOME"), ".cache")?;

        Some(Self {
            profile: data.join(identifier).join(PROFILE_DIR),
            legacy_profile: cache.join(identifier).join(PROFILE_DIR),
            disk_cache: cache.join(identifier).join(DISK_CACHE_DIR),
        })
    }

    pub fn disk_cache(&self) -> &Path {
        &self.disk_cache
    }

    pub fn profile_without_migrating(&self) -> PathBuf {
        match step(self.profile.exists(), self.legacy_profile.exists(), true) {
            Step::UseOld => self.legacy_profile.clone(),
            Step::UseNew | Step::Move => self.profile.clone(),
        }
    }

    pub fn migrate(&self) -> PathBuf {
        let decision = step(
            self.profile.exists(),
            self.legacy_profile.exists(),
            held_by_live_process(&self.legacy_profile),
        );

        match decision {
            Step::UseNew => self.profile.clone(),
            Step::UseOld => self.legacy_profile.clone(),
            Step::Move => match move_dir(&self.legacy_profile, &self.profile) {
                Ok(()) => self.profile.clone(),
                Err(error) => {
                    diag!(
                        "could not move the browser profile from {} to {}: {error}",
                        self.legacy_profile.display(),
                        self.profile.display()
                    );
                    self.legacy_profile.clone()
                }
            },
        }
    }
}

fn xdg_base(xdg: Option<OsString>, home: Option<OsString>, fallback: &str) -> Option<PathBuf> {
    let xdg = xdg.map(PathBuf::from).filter(|path| path.is_absolute());

    xdg.or_else(|| {
        home.map(PathBuf::from)
            .filter(|path| path.is_absolute())
            .map(|home| home.join(fallback))
    })
}

fn step(new_exists: bool, old_exists: bool, old_in_use: bool) -> Step {
    if new_exists || !old_exists {
        return Step::UseNew;
    }

    if old_in_use {
        return Step::UseOld;
    }

    Step::Move
}

fn move_dir(from: &Path, to: &Path) -> std::io::Result<()> {
    if let Some(parent) = to.parent() {
        std::fs::create_dir_all(parent)?;
    }

    std::fs::rename(from, to)
}

fn held_by_live_process(profile: &Path) -> bool {
    let Ok(target) = std::fs::read_link(profile.join("SingletonLock")) else {
        return false;
    };

    let target = target.to_string_lossy();

    let Some((host, pid)) = target.rsplit_once('-') else {
        return false;
    };

    let Ok(pid) = pid.parse::<u32>() else {
        return false;
    };

    let our_host = std::fs::read_to_string("/proc/sys/kernel/hostname")
        .map(|host| host.trim().to_owned())
        .unwrap_or_default();

    if !our_host.is_empty() && host != our_host {
        return false;
    }

    pid != std::process::id() && Path::new(&format!("/proc/{pid}")).exists()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("colibri-cef-profile-{name}-{}", std::process::id()));

        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();

        dir
    }

    fn locations(root: &Path) -> Locations {
        Locations {
            profile: root.join("data/app/cef"),
            legacy_profile: root.join("cache/app/cef"),
            disk_cache: root.join("cache/app/cef-cache"),
        }
    }

    #[test]
    fn a_fresh_install_uses_the_data_dir() {
        assert_eq!(step(false, false, false), Step::UseNew);
    }

    #[test]
    fn an_existing_data_dir_wins_over_a_leftover_cache_dir() {
        assert_eq!(step(true, true, false), Step::UseNew);
    }

    #[test]
    fn a_legacy_profile_moves_to_the_data_dir() {
        assert_eq!(step(false, true, false), Step::Move);
    }

    #[test]
    fn a_legacy_profile_in_use_stays_put() {
        assert_eq!(step(false, true, true), Step::UseOld);
    }

    #[test]
    fn xdg_dirs_must_be_absolute() {
        assert_eq!(
            xdg_base(Some("relative".into()), Some("/home/nel".into()), ".cache"),
            Some(PathBuf::from("/home/nel/.cache"))
        );
        assert_eq!(
            xdg_base(
                Some("/xdg/data".into()),
                Some("/home/nel".into()),
                ".local/share"
            ),
            Some(PathBuf::from("/xdg/data"))
        );
        assert_eq!(xdg_base(None, None, ".cache"), None);
    }

    #[test]
    fn migrate_moves_the_profile_contents() {
        let root = scratch("move");
        let locations = locations(&root);

        std::fs::create_dir_all(&locations.legacy_profile).unwrap();
        std::fs::write(locations.legacy_profile.join("Cookies"), "session").unwrap();

        assert_eq!(locations.migrate(), locations.profile);
        assert!(!locations.legacy_profile.exists());

        assert_eq!(
            std::fs::read_to_string(locations.profile.join("Cookies")).unwrap(),
            "session"
        );

        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn a_failed_move_keeps_the_legacy_profile() {
        let root = scratch("blocked");
        let locations = locations(&root);

        std::fs::create_dir_all(&locations.legacy_profile).unwrap();
        std::fs::create_dir_all(root.join("data")).unwrap();
        std::fs::write(root.join("data/app"), "not a directory").unwrap();

        assert_eq!(locations.migrate(), locations.legacy_profile);
        assert!(locations.legacy_profile.exists());

        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn helpers_never_move_anything() {
        let root = scratch("helper");
        let locations = locations(&root);

        std::fs::create_dir_all(&locations.legacy_profile).unwrap();

        assert_eq!(
            locations.profile_without_migrating(),
            locations.legacy_profile
        );
        assert!(locations.legacy_profile.exists());

        let _ = std::fs::remove_dir_all(root);
    }
}
