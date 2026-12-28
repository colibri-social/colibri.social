{
  lib,
  stdenv,
  mkShell,
  nodejs_24,
  pnpm,
  typescript,
  playwright-driver,
  corefonts,
  makeFontsConf,
  git,
  python3,
  clippy,
  rustfmt,
  desktop-file-utils,
  libGL,
  xz,
  # the package from ./package.nix
  package,
}:

mkShell (
{
  inputsFrom = [ package ];

  packages = [
    nodejs_24
    pnpm
    typescript
    git
    python3
    clippy
    rustfmt
    desktop-file-utils
  ];

  # NixOS can't run the generic pnpm binary downloaded for package.json's version.
  shellHook = lib.optionalString stdenv.hostPlatform.isLinux ''
    if [ -e /etc/NIXOS ]; then
      export npm_config_manage_package_manager_versions=false
    fi
  '';
}
// lib.optionalAttrs stdenv.hostPlatform.isLinux {
  # Browser tests use Arial as the metric-adjusted webfont fallback.
  FONTCONFIG_FILE = makeFontsConf {
    fontDirectories = [ corefonts ];
  };
  PLAYWRIGHT_CHROMIUM_EXECUTABLE = "${playwright-driver.components.chromium-headless-shell}/chrome-headless-shell-linux64/chrome-headless-shell";
  PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = "1";
  PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = "true";

  CEF_PATH = package.cefDir;
  LD_LIBRARY_PATH =
    lib.makeLibraryPath [
      stdenv.cc.cc.lib
      xz
      libGL
    ]
    + ":/run/opengl-driver/lib";
}
)
