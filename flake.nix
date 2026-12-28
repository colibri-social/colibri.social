{
  description = "Colibri is a next-generation social chat app built on the AT protocol.";

  nixConfig = {
    extra-substituters = [ "https://colibri-social.cachix.org" ];
    extra-trusted-public-keys = [
      "colibri-social.cachix.org-1:KYhrIJSEvn9u5QnWIRADiWKAY8pFv9rDBC0qTgMdLcU="
    ];
  };

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";

  outputs =
    { self, nixpkgs }:
    let
      systems = [
        "x86_64-linux"
        "aarch64-darwin"
      ];
      forAllSystems = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    in
    {
      devShells = forAllSystems (
        pkgs:
        let
          shellPkgs = import nixpkgs {
            system = pkgs.stdenv.hostPlatform.system;
            config.allowUnfreePredicate = pkg: pkgs.lib.getName pkg == "corefonts";
          };
        in
        {
          default = shellPkgs.callPackage ./nix/shell.nix {
            package = self.packages.${pkgs.stdenv.hostPlatform.system}.default;
          };
        }
      );

      packages = forAllSystems (pkgs: {
        default = pkgs.callPackage ./nix/package.nix { };
      });
    };
}
