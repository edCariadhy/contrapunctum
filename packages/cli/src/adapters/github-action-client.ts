import type { FileEntry, RefFileSystem, ResolvedRef } from '../domain/contracts.js';
import type {
  PublishedCommentReceipt,
  PullRequestRefs,
  RepoPermissionLevel,
  SlashActionGitHubPort,
} from '../domain/ports.js';

export class GitHubActionClient implements SlashActionGitHubPort {
  constructor(
    private readonly token: string,
    private readonly apiBase = 'https://api.github.com',
  ) {}

  private headers(): Record<string, string> {
    return {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${this.token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'contrapunctum-cli',
    };
  }

  async getCollaboratorPermission(owner: string, repo: string, username: string): Promise<RepoPermissionLevel> {
    const url = `${this.apiBase}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/collaborators/${encodeURIComponent(username)}/permission`;
    const res = await fetch(url, { headers: this.headers() });
    if (!res.ok) {
      return 'none';
    }
    const data = (await res.json()) as { permission?: string };
    const p = data.permission;
    if (p === 'admin' || p === 'maintain' || p === 'write' || p === 'read') {
      return p;
    }
    return 'none';
  }

  async getPullRequestMeta(owner: string, repo: string, prNumber: number): Promise<PullRequestRefs> {
    const url = `${this.apiBase}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${prNumber}`;
    const res = await fetch(url, { headers: this.headers() });
    if (!res.ok) {
      throw new Error(`GitHub PR lookup failed with status ${res.status}`);
    }
    const data = (await res.json()) as {
      base: { ref: string; sha: string };
      head: { ref: string; sha: string };
    };
    return {
      baseRef: data.base.ref,
      headRef: data.head.ref,
      baseSha: data.base.sha,
      headSha: data.head.sha,
    };
  }

  async postIssueComment(
    owner: string,
    repo: string,
    prNumber: number,
    markdownBody: string,
  ): Promise<PublishedCommentReceipt> {
    const url = `${this.apiBase}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${prNumber}/comments`;
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        ...this.headers(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ body: markdownBody }),
    });
    if (!res.ok) {
      throw new Error(`GitHub comment post failed with status ${res.status}`);
    }
    const data = (await res.json()) as { id: number; html_url: string };
    return { id: data.id, htmlUrl: data.html_url };
  }
}

export class GitHubInertBlobFS implements RefFileSystem {
  constructor(
    private readonly owner: string,
    private readonly repo: string,
    private readonly token: string,
    private readonly apiBase = 'https://api.github.com',
  ) {}

  private headers(): Record<string, string> {
    return {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${this.token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'contrapunctum-cli',
    };
  }

  async resolveRef(ref: string): Promise<ResolvedRef> {
    return { inputRef: ref, sha: ref };
  }

  async listFiles(ref: ResolvedRef): Promise<readonly FileEntry[]> {
    const url = `${this.apiBase}/repos/${this.owner}/${this.repo}/git/trees/${encodeURIComponent(ref.sha)}?recursive=1`;
    const res = await fetch(url, { headers: this.headers() });
    if (!res.ok) {
      throw new Error(`GitHub tree fetch failed with status ${res.status}`);
    }
    const data = (await res.json()) as { tree: Array<{ path: string; type: string; sha: string }> };
    return data.tree
      .filter((t) => t.type === 'blob')
      .map((t) => ({ path: t.path, blobSha: t.sha }))
      .sort((a, b) => a.path.localeCompare(b.path));
  }

  async readFile(ref: ResolvedRef, path: string): Promise<string> {
    const url = `${this.apiBase}/repos/${this.owner}/${this.repo}/contents/${path}?ref=${encodeURIComponent(ref.sha)}`;
    const res = await fetch(url, { headers: this.headers() });
    if (!res.ok) {
      throw new Error(`GitHub blob fetch failed with status ${res.status}`);
    }
    const data = (await res.json()) as { content: string; encoding: string };
    return data.encoding === 'base64' ? Buffer.from(data.content, 'base64').toString('utf8') : data.content;
  }
}
