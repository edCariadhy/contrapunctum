export class CliUsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CliUsageError';
  }
}

export type ThemePreference = 'light' | 'dark' | 'auto';

export interface TourStepConfig {
  readonly view: string;
  readonly targetFqn?: string;
  readonly dynamicStep?: number;
  readonly notes?: string;
}

export class ContrapunctumConfig {
  readonly architectureRoots: readonly string[];
  readonly coveredGlobs: readonly string[];
  readonly ignoreGlobs: readonly string[];
  readonly theme: ThemePreference;
  readonly tours: readonly TourStepConfig[];

  constructor(params: {
    architectureRoots: readonly string[];
    coveredGlobs: readonly string[];
    ignoreGlobs: readonly string[];
    theme: ThemePreference;
    tours: readonly TourStepConfig[];
  }) {
    this.architectureRoots = Object.freeze([...params.architectureRoots]);
    this.coveredGlobs = Object.freeze([...params.coveredGlobs]);
    this.ignoreGlobs = Object.freeze([...params.ignoreGlobs]);
    this.theme = params.theme;
    this.tours = Object.freeze(params.tours.map((t) => Object.freeze({ ...t })));
  }

  effectiveC4Globs(): readonly string[] {
    if (this.architectureRoots.length === 0) {
      return ['**/*.c4'];
    }
    return this.architectureRoots.map((root) => {
      const cleaned = root.replace(/\/+$/, '');
      return cleaned.length > 0 ? `${cleaned}/**/*.c4` : '**/*.c4';
    });
  }
}

function assertStringArray(value: unknown, field: string): readonly string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw new CliUsageError(`Invalid contrapunctum.config.json: "${field}" must be an array of strings`);
  }
  return value;
}

function parseTours(value: unknown): readonly TourStepConfig[] {
  if (!Array.isArray(value)) {
    throw new CliUsageError('Invalid contrapunctum.config.json: "tours" must be an array');
  }
  return value.map((item, idx) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw new CliUsageError(`Invalid contrapunctum.config.json: "tours[${idx}]" must be an object`);
    }
    const rec = item as Record<string, unknown>;
    if (typeof rec.view !== 'string' || rec.view.trim().length === 0) {
      throw new CliUsageError(`Invalid contrapunctum.config.json: "tours[${idx}].view" must be a non-empty string`);
    }
    if (rec.targetFqn !== undefined && typeof rec.targetFqn !== 'string') {
      throw new CliUsageError(`Invalid contrapunctum.config.json: "tours[${idx}].targetFqn" must be a string`);
    }
    if (rec.dynamicStep !== undefined && (typeof rec.dynamicStep !== 'number' || !Number.isInteger(rec.dynamicStep))) {
      throw new CliUsageError(`Invalid contrapunctum.config.json: "tours[${idx}].dynamicStep" must be an integer`);
    }
    if (rec.notes !== undefined && typeof rec.notes !== 'string') {
      throw new CliUsageError(`Invalid contrapunctum.config.json: "tours[${idx}].notes" must be a string`);
    }
    const step: TourStepConfig = {
      view: rec.view,
      ...(rec.targetFqn !== undefined ? { targetFqn: rec.targetFqn } : {}),
      ...(rec.dynamicStep !== undefined ? { dynamicStep: rec.dynamicStep } : {}),
      ...(rec.notes !== undefined ? { notes: rec.notes } : {}),
    };
    return step;
  });
}

export const ContrapunctumConfigFactory = {
  defaults(): ContrapunctumConfig {
    return new ContrapunctumConfig({
      architectureRoots: ['architecture'],
      coveredGlobs: [],
      ignoreGlobs: [],
      theme: 'auto',
      tours: [],
    });
  },

  fromJsonText(rawJson: string): ContrapunctumConfig {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new CliUsageError(`Invalid contrapunctum.config.json syntax: ${msg}`);
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new CliUsageError('Invalid contrapunctum.config.json: root must be a JSON object');
    }
    const rec = parsed as Record<string, unknown>;
    const defaults = ContrapunctumConfigFactory.defaults();

    const architectureRoots =
      rec.architectureRoots !== undefined
        ? assertStringArray(rec.architectureRoots, 'architectureRoots')
        : defaults.architectureRoots;
    const coveredGlobs =
      rec.coveredGlobs !== undefined ? assertStringArray(rec.coveredGlobs, 'coveredGlobs') : defaults.coveredGlobs;
    const ignoreGlobs =
      rec.ignoreGlobs !== undefined ? assertStringArray(rec.ignoreGlobs, 'ignoreGlobs') : defaults.ignoreGlobs;

    let theme: ThemePreference = defaults.theme;
    if (rec.theme !== undefined) {
      if (rec.theme !== 'light' && rec.theme !== 'dark' && rec.theme !== 'auto') {
        throw new CliUsageError('Invalid contrapunctum.config.json: "theme" must be "light", "dark", or "auto"');
      }
      theme = rec.theme;
    }

    const tours = rec.tours !== undefined ? parseTours(rec.tours) : defaults.tours;

    return new ContrapunctumConfig({
      architectureRoots,
      coveredGlobs,
      ignoreGlobs,
      theme,
      tours,
    });
  },
};
