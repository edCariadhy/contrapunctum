import type { BindAddress } from './bind-address.js';

export interface CliOutputWriter {
  writeStdout(chunk: string): void;
  writeStderr(chunk: string): void;
}

export interface ConfigFileReader {
  exists(path: string): Promise<boolean>;
  readText(path: string): Promise<string>;
}

export interface ArtifactFileWriter {
  writeFile(path: string, content: string): Promise<void>;
}

export interface LocalSpaRequest {
  readonly method: string;
  readonly pathname: string;
  readonly searchParams: Readonly<Record<string, string>>;
}

export interface LocalSpaResponse {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string | Uint8Array;
}

export type LocalSpaRequestHandler = (req: LocalSpaRequest) => Promise<LocalSpaResponse>;

export interface BoundServerHandle {
  readonly url: string;
  readonly port: number;
}

export interface LocalSpaServer {
  start(bind: BindAddress, handler: LocalSpaRequestHandler): Promise<BoundServerHandle>;
  stop(): Promise<void>;
  openBrowser(url: string): Promise<void>;
}

export type RepoPermissionLevel = 'admin' | 'maintain' | 'write' | 'read' | 'none';

export interface PullRequestRefs {
  readonly baseRef: string;
  readonly headRef: string;
  readonly baseSha: string;
  readonly headSha: string;
}

export interface PublishedCommentReceipt {
  readonly id: number;
  readonly htmlUrl: string;
}

export interface SlashActionGitHubPort {
  getCollaboratorPermission(owner: string, repo: string, username: string): Promise<RepoPermissionLevel>;
  getPullRequestMeta(owner: string, repo: string, prNumber: number): Promise<PullRequestRefs>;
  postIssueComment(
    owner: string,
    repo: string,
    prNumber: number,
    markdownBody: string,
  ): Promise<PublishedCommentReceipt>;
}
