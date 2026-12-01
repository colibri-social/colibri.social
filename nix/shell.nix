{
  lib,
  stdenv,
  mkShell,
  nodejs_24,
  pnpm,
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
    git
    python3
    clippy
    rustfmt
    desktop-file-utils
  ];

}
// lib.optionalAttrs stdenv.hostPlatform.isLinux {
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
