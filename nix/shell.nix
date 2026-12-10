{
  lib,
  stdenv,
  mkShell,
  nodejs_24,
  pnpm,
  typescript,
  playwright-driver,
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
}
// lib.optionalAttrs stdenv.hostPlatform.isLinux {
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
