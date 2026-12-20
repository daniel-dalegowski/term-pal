# Home Manager module for term-pal.
#
# Usage, in a home-manager config:
#
#   imports = [ /path/to/term-pal/nix/module.nix ];
#   programs.term-pal.enable = true;
#
{ config, lib, pkgs, ... }:
let
  cfg = config.programs.term-pal;
in
{
  options.programs.term-pal = {
    enable = lib.mkEnableOption "term-pal, a terminal color palette editor with live previews";

    package = lib.mkOption {
      type = lib.types.package;
      default = pkgs.callPackage ./package.nix { };
      description = "The term-pal package to install.";
    };
  };

  config = lib.mkIf cfg.enable {
    home.packages = [ cfg.package ];
  };
}
