import { CheckJsonReport } from './check-report.js';
import type {
  CliExecutionSession,
  ParsedCheckCommand,
  ParsedDiffCommand,
  ParsedImpactCommand,
  ParsedViewCommand,
} from './cli-session.js';
import type { ContrapunctumConfig } from './config.js';
import type {
  ArchSnapshotData,
  CompileDiagnostic,
  GraphvizLayoutEngine,
  LayoutBundleV1,
  ModelCompiler,
  RefFileSystem,
  ResolvedRef,
  VirtualFile,
} from './contracts.js';
import { diffSnapshots, evaluateTwoWayDrift, extractBlastRadius, toCanonicalDot } from './graph-ops.js';
import type {
  ArtifactFileWriter,
  CliOutputWriter,
  LocalSpaResponse,
  LocalSpaServer,
  SlashActionGitHubPort,
} from './ports.js';
import { SlashCommandCommentCard } from './slash-command.js';
import { SlashCommandAuthorizationGate } from './slash-gate.js';

export interface SlashActionEnv {
  readonly isPullRequest: boolean;
  readonly authorAssociation: string;
  readonly commentBody: string;
  readonly owner: string;
  readonly repo: string;
  readonly prNumber: number;
  readonly actor: string;
  readonly studioBaseUrl: string;
}

export interface CliHandlerDependencies {
  readonly output: CliOutputWriter;
  readonly artifactWriter: ArtifactFileWriter;
  readonly worktreeFs: RefFileSystem;
  readonly gitFs: RefFileSystem;
  readonly compiler: ModelCompiler;
  readonly layoutEngine: GraphvizLayoutEngine;
  readonly spaServer: LocalSpaServer;
  readonly githubPort?: SlashActionGitHubPort;
  readonly slashEnv?: SlashActionEnv;
  readonly registerShutdownSignal?: (onSignal: (sig: 'SIGINT' | 'SIGTERM') => Promise<void>) => void;
}

export interface CliCommandHandler {
  execute(session: CliExecutionSession): Promise<CliExecutionSession>;
}

async function loadC4Files(
  fs: RefFileSystem,
  ref: ResolvedRef,
  config: ContrapunctumConfig,
): Promise<{ c4Files: readonly VirtualFile[]; allFiles: readonly string[] }> {
  const entries = await fs.listFiles(ref);
  const allFiles = entries.map((e) => e.path).sort();
  const c4Paths = allFiles.filter((p) => p.endsWith('.c4'));
  const roots = config.architectureRoots.map((r) => r.replace(/\/+$/, ''));
  const filteredC4 =
    roots.length === 0 ? c4Paths : c4Paths.filter((p) => roots.some((r) => p.startsWith(`${r}/`) || p === r));
  const selected = filteredC4.length > 0 ? filteredC4 : c4Paths;
  const c4Files: VirtualFile[] = [];
  for (const path of selected) {
    c4Files.push({ path, content: await fs.readFile(ref, path) });
  }
  return { c4Files, allFiles };
}

async function compileAtRef(
  fs: RefFileSystem,
  compiler: ModelCompiler,
  refStr: string,
  config: ContrapunctumConfig,
): Promise<{ resolved: ResolvedRef; snapshot: ArchSnapshotData; diagnostics: readonly CompileDiagnostic[] }> {
  const resolved = await fs.resolveRef(refStr);
  const { c4Files } = await loadC4Files(fs, resolved, config);
  const result = await compiler.compile(resolved, c4Files);
  const snapshot: ArchSnapshotData = result.snapshot ?? { ref: resolved.sha, elements: [], relations: [] };
  return { resolved, snapshot, diagnostics: result.diagnostics };
}

export class CheckCommandHandler implements CliCommandHandler {
  constructor(private readonly deps: CliHandlerDependencies) {}

  async execute(session: CliExecutionSession): Promise<CliExecutionSession> {
    const cmd = session.command as ParsedCheckCommand;
    const config = session.config;
    if (!config) {
      return session.failUsageOrEnv('Missing configuration\n');
    }

    const fs = cmd.ref === null ? this.deps.worktreeFs : this.deps.gitFs;
    const refStr = cmd.ref === null ? 'HEAD' : cmd.ref.headRef();

    let resolved: ResolvedRef;
    try {
      resolved = await fs.resolveRef(refStr);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return session.failUsageOrEnv(`${msg}\n`);
    }

    const { c4Files, allFiles } = await loadC4Files(fs, resolved, config);
    const compileResult = await this.deps.compiler.compile(resolved, c4Files);
    const driftDiagnostics =
      compileResult.snapshot !== null ? evaluateTwoWayDrift(compileResult.snapshot, allFiles, config) : [];
    const report = CheckJsonReport.create(refStr, [...compileResult.diagnostics, ...driftDiagnostics]);
    const jsonOut = report.toStdoutJson();

    if (cmd.json) {
      this.deps.output.writeStdout(jsonOut);
    } else {
      const summary = report.ok
        ? `contrapunctum check passed (${refStr})\n`
        : `contrapunctum check failed with ${report.counts.errors} error(s)\n`;
      this.deps.output.writeStdout(summary);
    }

    return report.ok ? session.completeWithOutput(jsonOut, true) : session.failDomain(jsonOut);
  }
}

export class DiffCommandHandler implements CliCommandHandler {
  constructor(private readonly deps: CliHandlerDependencies) {}

  async execute(session: CliExecutionSession): Promise<CliExecutionSession> {
    const cmd = session.command as ParsedDiffCommand;
    const config = session.config;
    if (!config) {
      return session.failUsageOrEnv('Missing configuration\n');
    }

    const baseRef = cmd.range.baseRef() ?? 'HEAD';
    const headRef = cmd.range.headRef();

    let baseCompiled: Awaited<ReturnType<typeof compileAtRef>>;
    let headCompiled: Awaited<ReturnType<typeof compileAtRef>>;
    try {
      baseCompiled = await compileAtRef(this.deps.gitFs, this.deps.compiler, baseRef, config);
      headCompiled = await compileAtRef(this.deps.gitFs, this.deps.compiler, headRef, config);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return session.failUsageOrEnv(`${msg}\n`);
    }

    const diff = diffSnapshots(baseCompiled.snapshot, headCompiled.snapshot);
    const blastRadius = extractBlastRadius(diff, headCompiled.snapshot);
    const dot = toCanonicalDot(diff, blastRadius, cmd.theme);

    const svg = await this.deps.layoutEngine.layoutSvg(dot, { theme: cmd.theme, includeBadges: true });
    const json0 = await this.deps.layoutEngine.layoutJson(dot);

    if (cmd.layoutBundlePath !== null) {
      const bundle: LayoutBundleV1 = {
        schemaVersion: '1.0',
        baseSha: baseCompiled.resolved.sha,
        headSha: headCompiled.resolved.sha,
        diff,
        blastRadius,
        views: { delta: json0 },
      };
      await this.deps.artifactWriter.writeFile(cmd.layoutBundlePath, `${JSON.stringify(bundle, null, 2)}\n`);
    }

    const out = cmd.format === 'json' ? `${JSON.stringify({ diff, blastRadius }, null, 2)}\n` : `${svg}\n`;
    this.deps.output.writeStdout(out);
    return session.completeWithOutput(out, true);
  }
}

export class ImpactCommandHandler implements CliCommandHandler {
  constructor(private readonly deps: CliHandlerDependencies) {}

  async execute(session: CliExecutionSession): Promise<CliExecutionSession> {
    const cmd = session.command as ParsedImpactCommand;
    const config = session.config;
    if (!config) {
      return session.failUsageOrEnv('Missing configuration\n');
    }

    const baseRef = cmd.target.baseRef() ?? cmd.target.headRef();
    const headRef = cmd.target.headRef();

    let baseCompiled: Awaited<ReturnType<typeof compileAtRef>>;
    let headCompiled: Awaited<ReturnType<typeof compileAtRef>>;
    try {
      baseCompiled = await compileAtRef(this.deps.gitFs, this.deps.compiler, baseRef, config);
      headCompiled = await compileAtRef(this.deps.gitFs, this.deps.compiler, headRef, config);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return session.failUsageOrEnv(`${msg}\n`);
    }

    const diff = diffSnapshots(baseCompiled.snapshot, headCompiled.snapshot);
    const blastRadius = extractBlastRadius(diff, headCompiled.snapshot);

    if (cmd.json) {
      const payload = {
        schemaVersion: '1.0',
        range: cmd.target.canonicalLabel(),
        changedElements: blastRadius.changedElements,
        changedRelations: blastRadius.inducedRelations.filter((r) => r.status !== 'unchanged'),
        neighbors1Hop: blastRadius.neighbors1Hop,
        affectedSourceFiles: blastRadius.affectedSourceFiles,
      };
      const out = `${JSON.stringify(payload, null, 2)}\n`;
      this.deps.output.writeStdout(out);
      return session.completeWithOutput(out, true);
    }

    const lines = [
      `Blast Radius (${cmd.target.canonicalLabel()}):`,
      `- Changed elements: ${blastRadius.changedElements.length}`,
      `- 1-hop neighbors: ${blastRadius.neighbors1Hop.length}`,
      `- Affected source files: ${blastRadius.affectedSourceFiles.length}`,
    ];
    const out = `${lines.join('\n')}\n`;
    this.deps.output.writeStdout(out);
    return session.completeWithOutput(out, true);
  }
}

function isSafeRepoPath(relPath: string): boolean {
  if (relPath.length === 0 || relPath.startsWith('/') || relPath.startsWith('\\')) return false;
  if (relPath.includes('\0') || relPath.includes('..')) return false;
  return true;
}

export class ViewCommandHandler implements CliCommandHandler {
  constructor(private readonly deps: CliHandlerDependencies) {}

  async execute(session: CliExecutionSession): Promise<CliExecutionSession> {
    const cmd = session.command as ParsedViewCommand;
    const config = session.config;
    if (!config) {
      return session.failUsageOrEnv('Missing configuration\n');
    }

    const baseRef = cmd.range.baseRef() ?? cmd.range.headRef();
    const headRef = cmd.range.headRef();

    let baseCompiled: Awaited<ReturnType<typeof compileAtRef>>;
    let headCompiled: Awaited<ReturnType<typeof compileAtRef>>;
    try {
      baseCompiled = await compileAtRef(this.deps.gitFs, this.deps.compiler, baseRef, config);
      headCompiled = await compileAtRef(this.deps.gitFs, this.deps.compiler, headRef, config);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return session.failUsageOrEnv(`${msg}\n`);
    }

    const diff = diffSnapshots(baseCompiled.snapshot, headCompiled.snapshot);
    const blastRadius = extractBlastRadius(diff, headCompiled.snapshot);
    const dot = toCanonicalDot(diff, blastRadius, 'light');
    const json0 = await this.deps.layoutEngine.layoutJson(dot);
    const layoutBundle: LayoutBundleV1 = {
      schemaVersion: '1.0',
      baseSha: baseCompiled.resolved.sha,
      headSha: headCompiled.resolved.sha,
      diff,
      blastRadius,
      views: { delta: json0 },
    };

    const handle = await this.deps.spaServer.start(cmd.bind, async (req): Promise<LocalSpaResponse> => {
      if (req.pathname === '/api/local/meta') {
        return {
          status: 200,
          headers: { 'content-type': 'application/json; charset=utf-8' },
          body: JSON.stringify({
            mode: 'offline-local-git',
            baseRef,
            headRef,
            baseSha: baseCompiled.resolved.sha,
            headSha: headCompiled.resolved.sha,
            config,
          }),
        };
      }
      if (req.pathname === '/api/local/bundle') {
        return {
          status: 200,
          headers: { 'content-type': 'application/json; charset=utf-8' },
          body: JSON.stringify({ diff, blastRadius, layoutBundle, patches: [] }),
        };
      }
      if (req.pathname === '/api/local/file') {
        const refParam = req.searchParams.ref ?? headCompiled.resolved.sha;
        const pathParam = req.searchParams.path ?? '';
        if (!isSafeRepoPath(pathParam)) {
          return {
            status: 400,
            headers: { 'content-type': 'application/json; charset=utf-8' },
            body: JSON.stringify({ error: 'Invalid or unsafe path' }),
          };
        }
        try {
          const resolved = await this.deps.gitFs.resolveRef(refParam);
          const content = await this.deps.gitFs.readFile(resolved, pathParam);
          return {
            status: 200,
            headers: { 'content-type': 'text/plain; charset=utf-8' },
            body: content,
          };
        } catch {
          return {
            status: 404,
            headers: { 'content-type': 'application/json; charset=utf-8' },
            body: JSON.stringify({ error: 'File not found at ref' }),
          };
        }
      }
      return {
        status: 404,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
        body: 'Not Found',
      };
    });

    this.deps.output.writeStderr(
      `${JSON.stringify({ event: 'server_listening', url: handle.url, mode: 'offline-local-git' })}\n`,
    );

    if (!cmd.noOpen) {
      await this.deps.spaServer.openBrowser(handle.url);
    }

    let serving = session.enterLocalServerMode(handle.url);
    if (this.deps.registerShutdownSignal) {
      await new Promise<void>((resolve) => {
        this.deps.registerShutdownSignal?.(async (sig) => {
          serving = serving.requestShutdown(sig);
          await this.deps.spaServer.stop();
          await this.deps.compiler.dispose();
          serving = serving.completeShutdown();
          resolve();
        });
      });
    }
    return serving;
  }
}

export class SlashActionHandler implements CliCommandHandler {
  constructor(private readonly deps: CliHandlerDependencies) {}

  async execute(session: CliExecutionSession): Promise<CliExecutionSession> {
    const env = this.deps.slashEnv;
    const gh = this.deps.githubPort;
    const config = session.config;
    if (!env || !gh || !config) {
      return session.failUsageOrEnv('Missing slash-command environment or GitHub adapter\n');
    }

    const preGate = SlashCommandAuthorizationGate.receive({
      isPullRequest: env.isPullRequest,
      authorAssociation: env.authorAssociation,
      commentBody: env.commentBody,
    }).evaluateWithoutPermissionCheck();

    if (preGate.state !== 'ASSOC_VERIFIED') {
      this.deps.output.writeStderr(`Slash command ignored (${preGate.state})\n`);
      return session.completeWithOutput('', true);
    }

    const livePerm = await gh.getCollaboratorPermission(env.owner, env.repo, env.actor);
    const gate = preGate.evaluateWithPermission(livePerm);
    if (!gate.shouldPostComment() || gate.invocation === null) {
      this.deps.output.writeStderr(`Slash command rejected (${gate.state})\n`);
      return session.completeWithOutput('', true);
    }

    const prRefs = await gh.getPullRequestMeta(env.owner, env.repo, env.prNumber);
    const baseCompiled = await compileAtRef(this.deps.gitFs, this.deps.compiler, prRefs.baseSha, config);
    const headCompiled = await compileAtRef(this.deps.gitFs, this.deps.compiler, prRefs.headSha, config);
    const diff = diffSnapshots(baseCompiled.snapshot, headCompiled.snapshot);
    const blastRadius = extractBlastRadius(diff, headCompiled.snapshot);

    const rows = blastRadius.changedElements.map((e) => ({
      status: e.status,
      fqn: e.fqn,
      kind: e.kind,
      source: e.sourceFiles[0] ?? '-',
    }));

    let sanitizedSvg: string | null = null;
    if (gate.invocation.action === 'diff') {
      const dot = toCanonicalDot(diff, blastRadius, gate.invocation.theme);
      sanitizedSvg = await this.deps.layoutEngine.layoutSvg(dot, {
        theme: gate.invocation.theme,
        includeBadges: true,
      });
    }

    const studioBase = env.studioBaseUrl.replace(/\/+$/, '');
    const card = SlashCommandCommentCard.create({
      title: gate.invocation.action === 'diff' ? 'Contrapunctum C1–C3 PR Delta' : 'Contrapunctum Blast Radius Impact',
      studioUrl: `${studioBase}/gh/${env.owner}/${env.repo}/pull/${env.prNumber}`,
      rows,
      sanitizedSvg,
    });

    const receipt = await gh.postIssueComment(env.owner, env.repo, env.prNumber, card.renderMarkdown());
    gate.markPosted();
    const out = `${JSON.stringify({ posted: true, url: receipt.htmlUrl })}\n`;
    this.deps.output.writeStdout(out);
    return session.completeWithOutput(out, true);
  }
}
