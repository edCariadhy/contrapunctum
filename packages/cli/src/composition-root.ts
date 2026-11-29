import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeC4ModelCompiler, NodeSvgLayoutEngine } from './adapters/c4-runtime.js';
import { GitHubActionClient, GitHubInertBlobFS } from './adapters/github-action-client.js';
import { LocalGitFS } from './adapters/local-git-fs.js';
import { NodeLocalSpaServer } from './adapters/local-http-server.js';
import { NodeArtifactFileWriter, NodeConfigFileReader, NodeProcessOutputWriter } from './adapters/node-io.js';
import { WorktreeSnapshotFS } from './adapters/worktree-fs.js';
import { CliApplication } from './domain/application.js';
import type { SlashActionEnv } from './domain/handlers.js';

function readSlashEnv(): SlashActionEnv | undefined {
  const body = process.env.COMMENT_BODY;
  const repoSlug = process.env.GITHUB_REPOSITORY ?? '';
  const [owner = '', repo = ''] = repoSlug.split('/');
  const prNumber = Number(process.env.PR_NUMBER ?? '0');
  if (body === undefined || !owner || !repo || !Number.isInteger(prNumber) || prNumber <= 0) {
    return undefined;
  }
  return {
    isPullRequest: process.env.IS_PULL_REQUEST === 'true',
    authorAssociation: process.env.AUTHOR_ASSOCIATION ?? 'NONE',
    commentBody: body,
    owner,
    repo,
    prNumber,
    actor: process.env.COMMENT_AUTHOR ?? '',
    studioBaseUrl: process.env.STUDIO_BASE_URL ?? 'https://contrapunctum.dev',
  };
}

export function createCliApplication(cwd: string = process.cwd()): CliApplication {
  const here = dirname(fileURLToPath(import.meta.url));
  const viewerDistDir = resolve(here, '..', '..', 'viewer', 'dist');
  const token = process.env.GITHUB_TOKEN ?? '';
  const slashEnv = readSlashEnv();
  const gitFs = slashEnv && token ? new GitHubInertBlobFS(slashEnv.owner, slashEnv.repo, token) : new LocalGitFS(cwd);

  return new CliApplication({
    output: new NodeProcessOutputWriter(),
    configReader: new NodeConfigFileReader(cwd),
    artifactWriter: new NodeArtifactFileWriter(cwd),
    worktreeFs: new WorktreeSnapshotFS(cwd),
    gitFs,
    compiler: new NodeC4ModelCompiler(),
    layoutEngine: new NodeSvgLayoutEngine(),
    spaServer: new NodeLocalSpaServer(viewerDistDir),
    ...(token ? { githubPort: new GitHubActionClient(token) } : {}),
    ...(slashEnv ? { slashEnv } : {}),
    registerShutdownSignal: (onSignal) => {
      process.once('SIGINT', () => {
        void onSignal('SIGINT');
      });
      process.once('SIGTERM', () => {
        void onSignal('SIGTERM');
      });
    },
  });
}
