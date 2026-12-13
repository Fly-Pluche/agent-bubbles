# Homebrew Formula template for Agent Bubbles
# Publish to a tap repository (e.g. Fly-Pluche/homebrew-tap as Formula/agent-bubbles.rb)
# and populate the release tarball sha256 when cutting each GitHub tag:
#   curl -sL https://github.com/Fly-Pluche/agent-bubbles/archive/refs/tags/v0.1.0.tar.gz | shasum -a 256

class AgentBubbles < Formula
  desc "Zero-dependency modular AI chat customization engine with portable JSON theme recipes for web chat, Antigravity, Codex Desktop and DSH Harness Desktop."
  homepage "https://github.com/Fly-Pluche/agent-bubbles#readme"
  url "https://github.com/Fly-Pluche/agent-bubbles/archive/refs/tags/v0.1.0.tar.gz"
  version "0.1.0"
  # sha256 "<populate-with-release-tarball-sha256>"
  license "MIT"
  head "https://github.com/Fly-Pluche/agent-bubbles.git", branch: "main"

  depends_on "node@22"

  def install
    libexec.install "bin", "src", "types", "schemas", "assets", "playground",
                    "examples", "package.json", "theme-pack.json", "LICENSE"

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
