import type { RepoPermissionLevel } from './ports.js';
import { SlashCommandInvocation } from './slash-command.js';

export interface Specification<T> {
  isSatisfiedBy(candidate: T): boolean;
  and<U>(other: Specification<U>): Specification<T & U>;
  not(): Specification<T>;
}

export abstract class BaseSpecification<T> implements Specification<T> {
  abstract isSatisfiedBy(candidate: T): boolean;

  and<U>(other: Specification<U>): Specification<T & U> {
    return new AndSpecification<T, U>(this, other);
  }

  not(): Specification<T> {
    return new NotSpecification<T>(this);
  }
}

class AndSpecification<T, U> extends BaseSpecification<T & U> {
  constructor(
    private readonly left: Specification<T>,
    private readonly right: Specification<U>,
  ) {
    super();
  }

  isSatisfiedBy(candidate: T & U): boolean {
    return this.left.isSatisfiedBy(candidate) && this.right.isSatisfiedBy(candidate);
  }
}

class NotSpecification<T> extends BaseSpecification<T> {
  constructor(private readonly inner: Specification<T>) {
    super();
  }

  isSatisfiedBy(candidate: T): boolean {
    return !this.inner.isSatisfiedBy(candidate);
  }
}

export class IsPullRequestSpec extends BaseSpecification<{ readonly isPullRequest: boolean }> {
  isSatisfiedBy(candidate: { readonly isPullRequest: boolean }): boolean {
    return candidate.isPullRequest === true;
  }
}

const ALLOWED_ASSOCIATIONS = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);

export class AllowedAuthorAssociationSpec extends BaseSpecification<{ readonly authorAssociation: string }> {
  isSatisfiedBy(candidate: { readonly authorAssociation: string }): boolean {
    return ALLOWED_ASSOCIATIONS.has(candidate.authorAssociation);
  }
}

const WRITE_PERMISSIONS = new Set<RepoPermissionLevel>(['admin', 'maintain', 'write']);

export class WriteOrHigherPermissionSpec extends BaseSpecification<{ readonly livePermission: RepoPermissionLevel }> {
  isSatisfiedBy(candidate: { readonly livePermission: RepoPermissionLevel }): boolean {
    return WRITE_PERMISSIONS.has(candidate.livePermission);
  }
}

export class SupportedSlashCommandSpec extends BaseSpecification<{ readonly commentBody: string }> {
  isSatisfiedBy(candidate: { readonly commentBody: string }): boolean {
    return SlashCommandInvocation.parse(candidate.commentBody) !== null;
  }
}

export interface SlashCommentEventInput {
  readonly isPullRequest: boolean;
  readonly authorAssociation: string;
  readonly commentBody: string;
}

export type SlashGateState =
  | 'RECEIVED'
  | 'PR_VERIFIED'
  | 'ASSOC_VERIFIED'
  | 'PERM_VERIFIED'
  | 'AUTHORIZED'
  | 'POSTED_PR_CARD'
  | 'IGNORED_NOOP'
  | 'REJECTED_UNAUTHORIZED'
  | 'FAILED_SAFE';

export class SlashCommandAuthorizationGate {
  readonly state: SlashGateState;
  readonly event: SlashCommentEventInput;
  readonly invocation: SlashCommandInvocation | null;

  private constructor(state: SlashGateState, event: SlashCommentEventInput, invocation: SlashCommandInvocation | null) {
    this.state = state;
    this.event = Object.freeze({ ...event });
    this.invocation = invocation;
  }

  static receive(event: SlashCommentEventInput): SlashCommandAuthorizationGate {
    return new SlashCommandAuthorizationGate('RECEIVED', event, null);
  }

  evaluateWithoutPermissionCheck(): SlashCommandAuthorizationGate {
    if (!new IsPullRequestSpec().isSatisfiedBy(this.event)) {
      return new SlashCommandAuthorizationGate('IGNORED_NOOP', this.event, null);
    }
    if (!new AllowedAuthorAssociationSpec().isSatisfiedBy(this.event)) {
      return new SlashCommandAuthorizationGate('REJECTED_UNAUTHORIZED', this.event, null);
    }
    if (!new SupportedSlashCommandSpec().isSatisfiedBy(this.event)) {
      return new SlashCommandAuthorizationGate('IGNORED_NOOP', this.event, null);
    }
    return new SlashCommandAuthorizationGate('ASSOC_VERIFIED', this.event, null);
  }

  evaluateWithPermission(livePermission: RepoPermissionLevel): SlashCommandAuthorizationGate {
    const pre = this.state === 'RECEIVED' ? this.evaluateWithoutPermissionCheck() : this;
    if (pre.state !== 'ASSOC_VERIFIED') {
      return pre;
    }
    if (!new WriteOrHigherPermissionSpec().isSatisfiedBy({ livePermission })) {
      return new SlashCommandAuthorizationGate('REJECTED_UNAUTHORIZED', this.event, null);
    }
    const invocation = SlashCommandInvocation.parse(this.event.commentBody);
    if (invocation === null) {
      return new SlashCommandAuthorizationGate('IGNORED_NOOP', this.event, null);
    }
    return new SlashCommandAuthorizationGate('AUTHORIZED', this.event, invocation);
  }

  markPosted(): SlashCommandAuthorizationGate {
    if (this.state !== 'AUTHORIZED') {
      throw new Error(`Cannot markPosted from state ${this.state}`);
    }
    return new SlashCommandAuthorizationGate('POSTED_PR_CARD', this.event, this.invocation);
  }

  markFailedSafe(): SlashCommandAuthorizationGate {
    return new SlashCommandAuthorizationGate('FAILED_SAFE', this.event, this.invocation);
  }

  isAuthorized(): boolean {
    return this.state === 'AUTHORIZED' || this.state === 'POSTED_PR_CARD';
  }

  shouldPostComment(): boolean {
    return this.state === 'AUTHORIZED';
  }
}
