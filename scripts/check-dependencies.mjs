import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const dependencyControlFiles = new Set([
    ".npmrc",
    "package.json",
    "pnpm-lock.yaml",
    "pnpm-workspace.yaml",
]);

export function isDependencyControlFile(file) {
    return dependencyControlFiles.has(file);
}

export function buildCheckCommands(mode, changedFiles) {
    const commands = [["exec", "knip", "--dependencies"]];

    if (mode === "ci") {
        return [...commands, ["dedupe", "--check"], ["audit", "--audit-level=moderate"]];
    }

    if (mode === "pr") {
        if (changedFiles == null || changedFiles.some(isDependencyControlFile)) {
            commands.push(["dedupe", "--check"], ["audit", "--audit-level=moderate"]);
        }

        return commands;
    }

    if (mode !== "commit") {
        throw new Error(`Unsupported dependency check mode: ${mode}`);
    }

    if ((changedFiles ?? []).some(isDependencyControlFile)) {
        commands.push(["dedupe", "--check"], ["audit", "--audit-level=high"]);
    }

    return commands;
}

export function getStagedFiles(exec = execFileSync) {
    return exec("git", ["diff", "--cached", "--name-only", "--diff-filter=ACMRD"], {
        encoding: "utf8",
    })
        .split("\n")
        .filter(Boolean);
}

export function resolvePrBaseRef(argv = process.argv.slice(3), env = process.env) {
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === "--base" && argv[i + 1]) {
            return argv[i + 1].trim() || null;
        }
        if (arg.startsWith("--base=")) {
            return arg.slice("--base=".length).trim() || null;
        }
        if (!arg.startsWith("-")) {
            return arg.trim() || null;
        }
    }

    return env.DEPENDENCY_CHECK_BASE_REF?.trim() || null;
}

export function getChangedFilesSinceBase(baseRef, exec = execFileSync) {
    const trimmedBase = baseRef?.trim();
    if (!trimmedBase || trimmedBase.startsWith("-")) {
        return null;
    }

    try {
        return exec(
            "git",
            ["diff", "--name-only", "--diff-filter=ACMRD", `${trimmedBase}...HEAD`],
            {
                encoding: "utf8",
                stdio: ["ignore", "pipe", "pipe"],
            },
        )
            .split("\n")
            .filter(Boolean);
    } catch {
        return null;
    }
}

export function resolvePnpmCommand(npmExecPath) {
    if (!npmExecPath) {
        return { command: "pnpm", args: [] };
    }

    // npm_execpath 只有在是 JS 入口时才需要交给 node；standalone 的 pnpm
    // （如 @pnpm/exe 二进制）本身就是可执行文件，交给 node 会被当成源码解析。
    if (/\.[cm]?js$/.test(npmExecPath)) {
        return { command: process.execPath, args: [npmExecPath] };
    }

    return { command: npmExecPath, args: [] };
}

function runPnpm(args) {
    const { command, args: prefix } = resolvePnpmCommand(process.env.npm_execpath);
    execFileSync(command, [...prefix, ...args], { stdio: "inherit" });
}

function main() {
    const mode = process.argv[2] ?? "commit";
    let changedFiles = [];

    if (mode === "commit") {
        changedFiles = getStagedFiles();
    } else if (mode === "pr") {
        const baseRef = resolvePrBaseRef(process.argv.slice(3), process.env);
        changedFiles = getChangedFilesSinceBase(baseRef);

        if (changedFiles === null) {
            console.warn("Could not resolve PR base ref; falling back to full dependency audit.");
        } else if (!changedFiles.some(isDependencyControlFile)) {
            console.log(
                `No dependency control files changed against ${baseRef}; skipping pnpm dedupe and pnpm audit.`,
            );
        }
    }

    for (const args of buildCheckCommands(mode, changedFiles)) {
        runPnpm(args);
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    main();
}
