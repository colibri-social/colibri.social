{
  lib,
  stdenv,
  rustPlatform,
  runCommand,
  cef-binary,
  cmake,
  ninja,
  fetchPnpmDeps,
  cargo-tauri,
  glib-networking,
  nodejs_24,
  pnpm,
  pnpmConfigHook,
  openssl,
  pkg-config,
  webkitgtk_4_1,
  wrapGAppsHook3,
  makeDesktopItem,
  copyDesktopItems,
  makeBinaryWrapper,
  gtk3,
  libsoup_3,
  glib,
  pipewire,
  libGL,
  libayatana-appindicator,
}:

let
  # nixpkgs cef-binary doesnt match the expected one by cef-dll-sys
  cef =
    (cef-binary.override {
      version = "158.0.7";
      gitRevision = "8900448";
      chromiumVersion = "158.0.8127.108";
      srcHashes.x86_64-linux = "sha256-wwANHEBdCD7MhgeQihwhGh6gacIIoSneMtH99GI4EIU=";
    }).overrideAttrs
      (old: {
        installPhase = lib.concatStringsSep "\n" (
          lib.filter (
            line: !(lib.hasInfix "/libEGL.so" line || lib.hasInfix "/libGLESv2.so" line)
          ) (lib.splitString "\n" old.installPhase)
        );
      });

  # cef-dll-sys assumes a flat layout (like from download-cef)
  # nix doesnt download it that way so we symlink this into the correct structure
  cefDir = runCommand "cef-dir-${cef.version}" { } ''
    mkdir -p $out/locales
    ln -s ${cef}/${cef.buildType}/* $out/
    for f in ${cef}/Resources/*; do
      [ "$(basename "$f")" = locales ] || ln -s "$f" $out/
    done
    ln -s ${cef}/Resources/locales/* $out/locales/
    ln -s ${cef}/include ${cef}/cmake ${cef}/libcef_dll \
          ${cef}/CMakeLists.txt ${cef}/CREDITS.html $out/
    echo '{"type": "minimal", "name": "cef_binary_${cef.version}", "sha1": ""}' > $out/archive.json
  '';
in
rustPlatform.buildRustPackage (
  finalAttrs:
  {
    pname = "colibri-social";
    version = (lib.importJSON ../packages/wrapper/package.json).version;

    src = lib.fileset.toSource {
      root = ../.;
      fileset = lib.fileset.gitTracked ../.;
    };

    cargoRoot = "packages/wrapper/src-tauri";
    buildAndTestSubdir = finalAttrs.cargoRoot;

    # check phase runs cargo test which compiles everything a second time
    doCheck = false;

    cargoLock.lockFile = ../packages/wrapper/src-tauri/Cargo.lock;

    pnpmDeps = fetchPnpmDeps {
      inherit (finalAttrs) pname version src;
      fetcherVersion = 5;
      hash = "sha256-wd6DRjvyJkl9S0/KaVGsfggnv592Avc3WDEljccMWhQ=";
    };

    nativeBuildInputs = [
      cargo-tauri.hook
      nodejs_24
      pnpm
      pnpmConfigHook
      pkg-config
    ]
    ++ lib.optionals stdenv.hostPlatform.isLinux [
      rustPlatform.bindgenHook
      cmake
      ninja
      wrapGAppsHook3
      copyDesktopItems
    ]
    ++ lib.optionals stdenv.hostPlatform.isDarwin [
      makeBinaryWrapper
    ];

    # cmake in the inputs auto injects cmake stuff so we disable it
    dontUseCmakeConfigure = true;

    passthru = lib.optionalAttrs stdenv.hostPlatform.isLinux { inherit cefDir; };

    buildInputs = [
      openssl
    ]
    ++ lib.optionals stdenv.hostPlatform.isLinux [
      glib-networking
      webkitgtk_4_1
      gtk3
      libsoup_3
      glib
      pipewire.dev
      libayatana-appindicator
    ];

    env = lib.optionalAttrs stdenv.hostPlatform.isLinux { CEF_PATH = "${cefDir}"; };

    cargoBuildNoDefaultFeatures = true;
    cargoBuildFeatures = [ "sentry" ];

    tauriBuildFlags = lib.optionals stdenv.hostPlatform.isDarwin [
      "--config"
      (builtins.toJSON {
        bundle.macOS.minimumSystemVersion = "11.0";
        bundle.createUpdaterArtifacts = false;
      })
    ];

    postInstall = lib.optionalString stdenv.hostPlatform.isDarwin ''
      makeBinaryWrapper "$out/Applications/Colibri Social.app/Contents/MacOS/colibri-social" $out/bin/colibri-social
    '';

    postPatch = ''
      rm ${finalAttrs.cargoRoot}/capabilities/updater.json
    '';

    desktopItems = lib.optionals stdenv.hostPlatform.isLinux [
      (makeDesktopItem {
        name = "colibri-social";
        desktopName = "Colibri Social";
        comment = "Next-generation social chat on the AT Protocol";
        exec = "colibri-social %u";
        icon = "colibri-social";
        startupWMClass = "colibri-social";
        categories = [
          "Network"
          "InstantMessaging"
          "Chat"
        ];
        mimeTypes = [
          "x-scheme-handler/social.colibri"
          "x-scheme-handler/social.colibri.spaces"
        ];
      })
    ];

    meta = {
      mainProgram = "colibri-social";
      platforms = [
        "x86_64-linux"
        "aarch64-darwin"
      ];
    };
  }
  // lib.optionalAttrs stdenv.hostPlatform.isLinux {
    buildPhase = ''
      runHook preBuild
      export CARGO_PROFILE_RELEASE_STRIP=false
      pushd ${finalAttrs.cargoRoot}
      cargo tauri build --no-bundle -- -j $NIX_BUILD_CORES --offline --no-default-features --features sentry
      popd
      runHook postBuild
    '';

    installPhase = ''
      runHook preInstall
      install -Dm755 ${finalAttrs.cargoRoot}/target/release/colibri-social $out/bin/colibri-social

      # copy over the runtime libraries from our cef install
      mkdir -p $out/lib/colibri-social
      for f in libcef.so libvk_swiftshader.so libvulkan.so.1 \
               vk_swiftshader_icd.json icudtl.dat v8_context_snapshot.bin \
               resources.pak chrome_100_percent.pak chrome_200_percent.pak locales; do
        cp -rL ${cefDir}/$f $out/lib/colibri-social/
      done

      # icons for desktop entry
      icons=${finalAttrs.cargoRoot}/icons
      for size in 32 64 128; do
        install -Dm644 $icons/''${size}x''${size}.png \
          $out/share/icons/hicolor/''${size}x''${size}/apps/colibri-social.png
      done
      install -Dm644 $icons/128x128@2x.png $out/share/icons/hicolor/256x256/apps/colibri-social.png
      install -Dm644 $icons/512x512.png $out/share/icons/hicolor/512x512/apps/colibri-social.png
      runHook postInstall
    '';

    postFixup = ''
      # these libs are loaded by the bundled cef libraries at runtime so we need to add it to their rpath
      chmod -R u+w $out/lib/colibri-social
      patchelf --add-rpath ${
        lib.makeLibraryPath [
          libGL
        ]
      } \
        $out/lib/colibri-social/libcef.so
        pathelf --add-rpath ${lib.makeLibraryPath [libayatana-appindicator]} \
        $out/bin/colibri-social
    postFixup = ''
      # these libs are loaded by the bundled cef libraries at runtime so we need to add it to their rpath
      chmod -R u+w $out/lib/colibri-social
      patchelf --add-rpath ${
        lib.makeLibraryPath [
          libGL
        ]
      } \
        $out/lib/colibri-social/libcef.so
      patchelf --add-rpath ${
        lib.makeLibraryPath [
          libayatana-appindicator
        ]
      } \
        $out/bin/.colibri-social-wrapped
    '';
  }
)
