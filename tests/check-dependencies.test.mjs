import assert from "node:assert/strict";
import test from "node:test";

import {
    buildCheckCommands,
    getChangedFilesSinceBase,
    getStagedFiles,
    isDependencyControlFile,
    resolvePnpmCommand,
    resolvePrBaseRef,
} from "../scripts/check-dependencies.mjs";

test("recognizes dependency control files", () => {
    for (const file of ["package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml", ".npmrc"]) {
        assert.equal(isDependencyControlFile(file), true, file);
    }

    assert.equal(isDependencyControlFile("src/pages/index.astro"), false);
});

test("commit mode skips network checks for ordinary source changes", () => {
    assert.deepEqual(buildCheckCommands("commit", ["src/pages/index.astro"]), [
        ["exec", "knip", "--dependencies"],
    ]);
});

test("commit mode audits dependency control changes at high severity", () => {
    assert.deepEqual(buildCheckCommands("commit", ["package.json"]), [
        ["exec", "knip", "--dependencies"],
        ["dedupe", "--check"],
        ["audit", "--audit-level=high"],
    ]);
});

test("staged dependency control deletions are included", () => {
    let invocation;
    const files = getStagedFiles((command, args, options) => {
        invocation = { command, args, options };
        return ".npmrc\n";
    });

    assert.deepEqual(files, [".npmrc"]);
    assert.deepEqual(invocation, {
        command: "git",
        args: ["diff", "--cached", "--name-only", "--diff-filter=ACMRD"],
        options: { encoding: "utf8" },
    });
    assert.equal(files.some(isDependencyControlFile), true);
});

test("ci mode always audits at moderate severity", () => {
    assert.deepEqual(buildCheckCommands("ci", []), [
        ["exec", "knip", "--dependencies"],
        ["dedupe", "--check"],
        ["audit", "--audit-level=moderate"],
    ]);
});

test("pr mode skips dedupe and audit when no dependency control files changed", () => {
    assert.deepEqual(buildCheckCommands("pr", ["src/pages/privacy.astro", "public/_headers"]), [
        ["exec", "knip", "--dependencies"],
    ]);
    assert.deepEqual(buildCheckCommands("pr", []), [["exec", "knip", "--dependencies"]]);
});

test("pr mode runs dedupe and moderate audit when any dependency control file changed", () => {
    for (const file of [".npmrc", "package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml"]) {
        assert.deepEqual(
            buildCheckCommands("pr", ["src/pages/index.astro", file]),
            [
                ["exec", "knip", "--dependencies"],
                ["dedupe", "--check"],
                ["audit", "--audit-level=moderate"],
            ],
            file,
        );
    }
});

test("pr mode falls back to full dedupe and moderate audit when base diff cannot be resolved", () => {
    assert.deepEqual(buildCheckCommands("pr", null), [
        ["exec", "knip", "--dependencies"],
        ["dedupe", "--check"],
        ["audit", "--audit-level=moderate"],
    ]);
    assert.deepEqual(buildCheckCommands("pr", undefined), [
        ["exec", "knip", "--dependencies"],
        ["dedupe", "--check"],
        ["audit", "--audit-level=moderate"],
    ]);
});

test("resolvePrBaseRef prefers CLI arguments over DEPENDENCY_CHECK_BASE_REF", () => {
    assert.equal(
        resolvePrBaseRef(["origin/main"], { DEPENDENCY_CHECK_BASE_REF: "abc123" }),
        "origin/main",
    );
    assert.equal(
        resolvePrBaseRef(["--base", "deadbeef"], { DEPENDENCY_CHECK_BASE_REF: "abc123" }),
        "deadbeef",
    );
    assert.equal(
        resolvePrBaseRef(["--base=cafebabe"], { DEPENDENCY_CHECK_BASE_REF: "abc123" }),
        "cafebabe",
    );
    assert.equal(resolvePrBaseRef([], { DEPENDENCY_CHECK_BASE_REF: "  abc123  " }), "abc123");
    assert.equal(resolvePrBaseRef([], {}), null);
});

test("getChangedFilesSinceBase queries git diff against base...HEAD", () => {
    let invocation;
    const files = getChangedFilesSinceBase("abc1234", (command, args, options) => {
        invocation = { command, args, options };
        return "src/pages/privacy.astro\npackage.json\n";
    });

    assert.deepEqual(files, ["src/pages/privacy.astro", "package.json"]);
    assert.deepEqual(invocation, {
        command: "git",
        args: ["diff", "--name-only", "--diff-filter=ACMRD", "abc1234...HEAD"],
        options: { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    });
});

test("getChangedFilesSinceBase returns null when base ref is missing, flag-like, or git diff fails", () => {
    assert.equal(getChangedFilesSinceBase(null), null);
    assert.equal(getChangedFilesSinceBase("   "), null);
    assert.equal(
        getChangedFilesSinceBase("--output=evil", () => {
            throw new Error("should not invoke git for flag-like base ref");
        }),
        null,
    );
    assert.equal(
        getChangedFilesSinceBase("missing-sha", () => {
            throw new Error("unknown revision");
        }),
        null,
    );
});

test("rejects unsupported modes", () => {
    assert.throws(() => buildCheckCommands("unknown", []), /Unsupported dependency check mode/);
});

test("runs a standalone pnpm binary directly instead of through node", () => {
    assert.deepEqual(resolvePnpmCommand("/opt/pnpm/@pnpm/exe/pnpm"), {
        command: "/opt/pnpm/@pnpm/exe/pnpm",
        args: [],
    });
});

test("runs a JavaScript pnpm entry point through the current node", () => {
    for (const entry of ["/usr/lib/node_modules/pnpm/bin/pnpm.cjs", "/tmp/pnpm.mjs"]) {
        assert.deepEqual(resolvePnpmCommand(entry), {
            command: process.execPath,
            args: [entry],
        });
    }
});

test("falls back to pnpm on PATH without npm_execpath", () => {
    assert.deepEqual(resolvePnpmCommand(undefined), { command: "pnpm", args: [] });
});
