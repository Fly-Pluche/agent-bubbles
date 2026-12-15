{
  description = "Zero-dependency modular AI chat bubble & theme customization engine — glassmorphism bubbles, live particle backdrops, typing FX & pure-MIT SVG companions for web AI chats, Antigravity, Codex Desktop & DSH, plus optional editor/terminal color sync.";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
  };

  outputs = { self, nixpkgs }:
    let
      systems = [
        "x86_64-linux"
        "aarch64-linux"
        "x86_64-darwin"
        "aarch64-darwin"
      ];

      forAllSystems = f:
        nixpkgs.lib.genAttrs systems (system:
          f {
            inherit system;
            pkgs = nixpkgs.legacyPackages.${system};
          });
    in
    {
      packages = forAllSystems ({ pkgs, ... }:
        let
          agent-bubbles = pkgs.stdenvNoCC.mkDerivation {
            pname = "agent-bubbles";
            version = "0.2.0";
            src = pkgs.lib.cleanSource ./.;

            nativeBuildInputs = [ pkgs.makeWrapper ];
            buildInputs = [ pkgs.nodejs_22 ];
            dontBuild = true;

            installPhase = ''
              runHook preInstall

              mkdir -p "$out/lib/agent-bubbles" "$out/bin"
              cp -r \
                bin \
                src \
                types \
                schemas \
                assets \
                playground \
                examples \
                package.json \
                theme-pack.json \
                LICENSE \
                "$out/lib/agent-bubbles/"
              rm -f "$out/lib/agent-bubbles/assets/chibi/"*.webp

              makeWrapper "${pkgs.nodejs_22}/bin/node" "$out/bin/agent-bubbles" \
                --add-flags "$out/lib/agent-bubbles/bin/cli.mjs"

              runHook postInstall
            '';

            meta = with pkgs.lib; {
              description = "Zero-dependency modular AI chat bubble & theme customization engine — glassmorphism bubbles, live particle backdrops, typing FX & pure-MIT SVG companions for web AI chats, Antigravity, Codex Desktop & DSH, plus optional editor/terminal color sync.";
              homepage = "https://github.com/Fly-Pluche/agent-bubbles#readme";
              license = licenses.mit;
              mainProgram = "agent-bubbles";
              platforms = platforms.unix;
            };
          };
        in
        {
          inherit agent-bubbles;
          default = agent-bubbles;
        });

      apps = forAllSystems ({ system, ... }:
        let
          program = "${self.packages.${system}.agent-bubbles}/bin/agent-bubbles";
        in
        {
          default = {
            type = "app";
            inherit program;
          };
          agent-bubbles = {
            type = "app";
            inherit program;
          };
        });

      devShells = forAllSystems ({ pkgs, ... }: {
        default = pkgs.mkShell {
          name = "agent-bubbles-dev";
          packages = [ pkgs.nodejs_22 ];
          shellHook = ''
            echo "Agent Bubbles dev shell ready (Node $(node --version))"
            echo "Run: npm run check && npm run validate:recipes && npm test"
          '';
        };
      });
    };
}
