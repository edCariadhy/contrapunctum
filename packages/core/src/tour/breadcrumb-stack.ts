export interface BreadcrumbEntry {
  readonly tier: 'C1' | 'C2' | 'C3';
  readonly fqn: string;
  readonly label: string;
}

export class BreadcrumbStack {
  private readonly items: readonly BreadcrumbEntry[];

  private constructor(items: readonly BreadcrumbEntry[]) {
    this.items = items;
  }

  static root(entry: BreadcrumbEntry): BreadcrumbStack {
    return new BreadcrumbStack(Object.freeze([entry]));
  }

  push(entry: BreadcrumbEntry): BreadcrumbStack {
    return new BreadcrumbStack(Object.freeze([...this.items, entry]));
  }

  pop(): BreadcrumbStack {
    if (this.items.length <= 1) {
      return this;
    }
    return new BreadcrumbStack(Object.freeze(this.items.slice(0, -1)));
  }

  popTo(index: number): BreadcrumbStack {
    const clamped = Math.max(0, Math.min(this.items.length - 1, Math.trunc(index)));
    if (clamped === this.items.length - 1) {
      return this;
    }
    return new BreadcrumbStack(Object.freeze(this.items.slice(0, clamped + 1)));
  }

  current(): BreadcrumbEntry {
    return this.items[this.items.length - 1] as BreadcrumbEntry;
  }

  entries(): readonly BreadcrumbEntry[] {
    return this.items;
  }

  depth(): number {
    return this.items.length;
  }
}
