import type {
  PublishedReviewReceipt,
  ReviewPublishResult,
  ReviewSubmissionPort,
  SubmittedReviewPayload,
} from '../domain/ports.js';
import type { StudioRouteTarget } from '../domain/value-objects.js';
import type { FetchLike } from './layout-bundle-adapter.js';

/**
 * GitHub REST API PR review submission adapter implementing ReviewSubmissionPort.
 * Isolates fetch() network calls outside React UI components.
 */
export class GitHubReviewAdapter implements ReviewSubmissionPort {
  private readonly fetchFn: FetchLike;

  constructor(options?: { readonly fetchFn?: FetchLike }) {
    this.fetchFn = options?.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
  }

  async submitReview(
    target: Extract<StudioRouteTarget, { readonly kind: 'github-pr' }>,
    payload: SubmittedReviewPayload,
    pat: string,
  ): Promise<ReviewPublishResult> {
    const url = `https://api.github.com/repos/${target.owner}/${target.repo}/pulls/${target.pullNumber}/reviews`;
    const res = await this.fetchFn(url, {
      method: 'POST',
      headers: {
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${pat}`,
      },
      body: JSON.stringify(payload),
    });

    if (res.ok) {
      const data = (await res.json()) as { readonly id?: number | string; readonly html_url?: string };
      const receipt: PublishedReviewReceipt = {
        id: data.id ?? 'review',
        htmlUrl: data.html_url ?? `https://github.com/${target.owner}/${target.repo}/pull/${target.pullNumber}`,
      };
      return { ok: true, receipt };
    }

    const errBody = await res.text().catch(() => '');
    return {
      ok: false,
      status: res.status,
      message: errBody || `GitHub review submission failed with HTTP ${res.status}`,
    };
  }
}
