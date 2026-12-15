/**
 * cli/opencode.test.ts — Unit tests for the OpenCode installer.
 */
import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { mkdirSync, rmSync, existsSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";
import os from "os";

function makeTmp(): string {
  const dir = join(
    os.tmpdir(),
    `ltm-opencode-test-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  mkdirSync(dir, { recursive: true });
  return dir;
}

function defaultConfigPath(tmpDir: string): string {
  // Tests run on linux in CI or darwin locally — always use .config path since
  // we're not in a real darwin environment with ~/Library
  return join(tmpDir, ".config", "opencode", "opencode.json");
}

describe("installOpenCode", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = makeTmp();
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it("creates new config with correct shape when no config exists", async () => {
    const { installOpenCode } = await import("../../cli/opencode.js");
    const result = await installOpenCode({ homedir: tmpDir });
    expect(result.status).toBe("installed");

    // OpenCode reads ~/.config/opencode on every platform, macOS included.
    const created = join(tmpDir, ".config", "opencode", "opencode.json");
    expect(existsSync(created)).toBe(true);

    const cfg = JSON.parse(readFileSync(created, "utf8")) as Record<string, unknown>;
    expect(cfg["$schema"]).toBe("https://opencode.ai/config.json");
    expect(Array.isArray(cfg["plugins"])).toBe(true);
    expect((cfg["plugins"] as string[]).some((p) => p.includes("@rohirik/opencode-ltm"))).toBe(true);
  });

  it("patches existing config by adding to plugin array", async () => {
    // Create existing config
    const configDir = join(tmpDir, ".config", "opencode");
    mkdirSync(configDir, { recursive: true });
    const configPath = join(configDir, "opencode.json");
    writeFileSync(
      configPath,
      JSON.stringify({ $schema: "https://opencode.ai/config.json", theme: "dark", plugin: [] }),
      "utf8",
    );

    const { installOpenCode } = await import("../../cli/opencode.js");
    const result = await installOpenCode({ homedir: tmpDir });
    expect(result.status).toBe("installed");

    const cfg = JSON.parse(readFileSync(configPath, "utf8")) as Record<string, unknown>;
    expect(cfg["theme"]).toBe("dark");
    const plugins = cfg["plugin"] as string[];
    expect(plugins.some((p) => p.includes("@rohirik/opencode-ltm"))).toBe(true);
  });

  it("preserves other keys in existing config", async () => {
    const configDir = join(tmpDir, ".config", "opencode");
    mkdirSync(configDir, { recursive: true });
    const configPath = join(configDir, "opencode.json");
    writeFileSync(
      configPath,
      JSON.stringify({
        $schema: "https://opencode.ai/config.json",
        model: "claude-opus-4",
        keybindings: "vim",
        plugin: ["@other/tool@1.0.0"],
      }),
      "utf8",
    );

    const { installOpenCode } = await import("../../cli/opencode.js");
    await installOpenCode({ homedir: tmpDir });

    const cfg = JSON.parse(readFileSync(configPath, "utf8")) as Record<string, unknown>;
    expect(cfg["model"]).toBe("claude-opus-4");
    expect(cfg["keybindings"]).toBe("vim");
    const plugins = cfg["plugin"] as string[];
    expect(plugins).toContain("@other/tool@1.0.0");
    expect(plugins.some((p) => p.includes("@rohirik/opencode-ltm"))).toBe(true);
  });

  it("keeps explicit legacy pins and installs the supported pin on V1", async () => {
    const { installOpenCode } = await import("../../cli/opencode.js");
    expect((await installOpenCode({ homedir: tmpDir, hostMajor: 1 })).status).toBe("installed");
    const path = defaultConfigPath(tmpDir);
    const expected = readFileSync(path, "utf8");
    expect(JSON.parse(expected).plugin).toEqual(["@rohirik/opencode-ltm@2.19.0"]);
    expect((await installOpenCode({ homedir: tmpDir, hostMajor: 1 })).status).toBe("skipped");
    expect(readFileSync(path, "utf8")).toBe(expected);
  });

  it("adds the V2 entry without modifying other plugin entries or the legacy array", async () => {
    const { installOpenCode } = await import("../../cli/opencode.js");
    const path = defaultConfigPath(tmpDir);
    mkdirSync(join(tmpDir, ".config", "opencode"), { recursive: true });
    const plugin = ["@other/legacy"];
    const plugins = [{ package: "@other/similar", options: { allow: true } }];
    writeFileSync(path, JSON.stringify({ plugin, plugins, theme: "dark" }));
    expect((await installOpenCode({ homedir: tmpDir, hostMajor: 2 })).status).toBe("installed");
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ plugin, plugins: [...plugins, "@rohirik/opencode-ltm@latest"], theme: "dark" });
    expect((await installOpenCode({ homedir: tmpDir, hostMajor: 2 })).status).toBe("skipped");
  });

  it("recognizes a V2 object entry without replacing its settings", async () => {
    const { installOpenCode } = await import("../../cli/opencode.js");
    const path = defaultConfigPath(tmpDir);
    mkdirSync(join(tmpDir, ".config", "opencode"), { recursive: true });
    const before = JSON.stringify({ plugins: [{ package: "@rohirik/opencode-ltm@2.22.0", options: { custom: true } }] });
    writeFileSync(path, before);
    expect((await installOpenCode({ homedir: tmpDir, hostMajor: 2 })).status).toBe("skipped");
    expect(readFileSync(path, "utf8")).toBe(before);
  });

  it("does not deploy Aegis agents, skills or plugins", async () => {
    const { installOpenCode } = await import("../../cli/opencode.js");
    expect((await installOpenCode({ homedir: tmpDir })).status).toBe("installed");
    for (const dir of ["agents", "skills", "plugins"]) {
      expect(existsSync(join(tmpDir, ".config", "opencode", dir))).toBe(false);
    }
  });

  it.each(['{ "theme": ', '[]', '{"plugins": null}', '{"plugins": "custom"}'])("preserves unsupported configuration %s", async (before) => {
    const { installOpenCode } = await import("../../cli/opencode.js");
    const path = defaultConfigPath(tmpDir);
    mkdirSync(join(tmpDir, ".config", "opencode"), { recursive: true });
    writeFileSync(path, before);
    expect((await installOpenCode({ homedir: tmpDir, hostMajor: 2 })).status).toBe("error");
    expect(readFileSync(path, "utf8")).toBe(before);
  });

  it("does not shadow commented JSONC with a newly created .json", async () => {
    const { installOpenCode } = await import("../../cli/opencode.js");
    const path = defaultConfigPath(tmpDir);
    mkdirSync(join(tmpDir, ".config", "opencode"), { recursive: true });
    const before = '{ /* theme */ "theme": "dark" }';
    writeFileSync(path + "c", before);
    expect((await installOpenCode({ homedir: tmpDir })).status).toBe("error");
    expect(readFileSync(path + "c", "utf8")).toBe(before);
    expect(existsSync(path)).toBe(false);
  });

  it("dryRun=true does not write any files", async () => {
    const { installOpenCode } = await import("../../cli/opencode.js");
    const result = await installOpenCode({ homedir: tmpDir, dryRun: true });
    expect(result.status).toBe("installed");

    const linuxPath = join(tmpDir, ".config", "opencode", "opencode.json");
    const darwinPath = join(tmpDir, "Library", "Application Support", "opencode", "opencode.json");
    expect(existsSync(linuxPath)).toBe(false);
    expect(existsSync(darwinPath)).toBe(false);
  });
});
