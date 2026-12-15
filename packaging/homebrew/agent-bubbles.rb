# STATUS: UNRELEASED TEMPLATE (not yet published to a Homebrew tap).
# Do not advertise `brew tap Fly-Pluche/tap` until a public tap repository exists.
# Maintainers: copy to Formula/agent-bubbles.rb in the tap repo and populate
# the release tarball sha256 when cutting a GitHub tag:
#   curl -sL https://github.com/Fly-Pluche/agent-bubbles/archive/refs/tags/v0.2.0.tar.gz | shasum -a 256

class AgentBubbles < Formula
  desc "Zero-dependency modular AI chat bubble & theme customization engine — glassmorphism bubbles, live particle backdrops, typing FX & pure-MIT SVG companions for web AI chats, Antigravity, Codex Desktop & DSH, plus optional editor/terminal color sync."
  homepage "https://github.com/Fly-Pluche/agent-bubbles#readme"
  url "https://github.com/Fly-Pluche/agent-bubbles/archive/refs/tags/v0.2.0.tar.gz"
  version "0.2.0"
  # sha256 "<populate-with-release-tarball-sha256>"
  license "MIT"
  head "https://github.com/Fly-Pluche/agent-bubbles.git", branch: "main"

  depends_on "node@22"

  def install
    libexec.install "bin", "src", "types", "schemas", "assets", "playground",
                    "examples", "package.json", "theme-pack.json", "LICENSE"
    rm_f Dir[libexec/"assets/chibi/*.webp"]

    (bin/"agent-bubbles").write <<~EOS
      #!/bin/sh
      exec "#{Formula["node@22"].opt_bin}/node" "#{libexec}/bin/cli.mjs" "$@"
    EOS
    chmod 0755, bin/"agent-bubbles"
  end

  test do
    require "json"

    assert_match version.to_s, shell_output("#{bin}/agent-bubbles info")

    info_output = shell_output("#{bin}/agent-bubbles info --json")
    info = JSON.parse(info_output)
    assert_equal "agent-bubbles", info["name"]
    assert_equal version.to_s, info["version"]
    assert_match "ThemeRecipe v2", shell_output("#{bin}/agent-bubbles list")
  end
end
