import { BindAddress } from './bind-address.js';
import { CliUsageError, type ContrapunctumConfig, ContrapunctumConfigFactory } from './config.js';
import { CliExitCode } from './exit-code.js';
import { RefSpec } from './ref-spec.js';

export type CliSessionState =
  | 'IDLE'
  | 'PARSED'
  | 'CONFIG_LOADED'
  | 'EXECUTING'
  | 'SERVING_LOCAL'
  | 'SHUTTING_DOWN'
  | 'COMPLETED'
  | 'FAILED_DOMAIN_GATE'
  | 'FAILED_USAGE_OR_ENV';

export interface ParsedCheckCommand {
  readonly kind: 'check';
  readonly json: boolean;
  readonly ref: RefSpec | null;
  readonly configPath: string;
}

export interface ParsedDiffCommand {
  readonly kind: 'diff';
  readonly range: RefSpec;
  readonly format: 'svg' | 'json';
  readonly theme: 'light' | 'dark';
  readonly layoutBundlePath: string | null;
  readonly configPath: string;
}

export interface ParsedImpactCommand {
  readonly kind: 'impact';
  readonly target: RefSpec;
  readonly json: boolean;
  readonly configPath: string;
}

export interface ParsedViewCommand {
  readonly kind: 'view';
  readonly range: RefSpec;
  readonly bind: BindAddress;
  readonly noOpen: boolean;
  readonly configPath: string;
}

export interface ParsedSlashActionCommand {
  readonly kind: 'slash-action';
  readonly configPath: string;
}

export type ParsedCliCommand =
  | ParsedCheckCommand
  | ParsedDiffCommand
  | ParsedImpactCommand
  | ParsedViewCommand
  | ParsedSlashActionCommand;

function takeFlagValue(argv: readonly string[], index: number, flag: string): { value: string; nextIndex: number } {
  const next = argv[index + 1];
  if (next === undefined || next.startsWith('-')) {
    throw new CliUsageError(`Flag "${flag}" requires a value`);
  }
  return { value: next, nextIndex: index + 1 };
}

function parseArgvToCommand(argv: readonly string[]): ParsedCliCommand {
  const sub = argv[0];
  if (!sub) {
    throw new CliUsageError('Missing subcommand: expected check, diff, impact, view, or action');
  }

  if (sub === 'action') {
    const actionName = argv[1];
    if (actionName !== 'slash-command') {
      throw new CliUsageError(`Unknown action "${actionName ?? ''}": expected "slash-command"`);
    }
    let configPath = 'contrapunctum.config.json';
    for (let i = 2; i < argv.length; i++) {
      const arg = argv[i] ?? '';
      if (arg === '--config') {
        const res = takeFlagValue(argv, i, arg);
        configPath = res.value;
        i = res.nextIndex;
      } else {
        throw new CliUsageError(`Unknown flag "${arg}" for action slash-command`);
      }
    }
    return { kind: 'slash-action', configPath };
  }

  if (sub === 'check') {
    let json = false;
    let ref: RefSpec | null = null;
    let configPath = 'contrapunctum.config.json';
    for (let i = 1; i < argv.length; i++) {
      const arg = argv[i] ?? '';
      if (arg === '--json') {
        json = true;
      } else if (arg === '--ref') {
        const res = takeFlagValue(argv, i, arg);
        ref = RefSpec.parse(res.value);
        i = res.nextIndex;
      } else if (arg === '--config') {
        const res = takeFlagValue(argv, i, arg);
        configPath = res.value;
        i = res.nextIndex;
      } else {
        throw new CliUsageError(`Unknown flag "${arg}" for check`);
      }
    }
    return { kind: 'check', json, ref, configPath };
  }

  if (sub === 'diff') {
    let format: 'svg' | 'json' = 'svg';
    let theme: 'light' | 'dark' = 'light';
    let layoutBundlePath: string | null = null;
    let configPath = 'contrapunctum.config.json';
    let positional: string | null = null;

    for (let i = 1; i < argv.length; i++) {
      const arg = argv[i] ?? '';
      if (arg === '--format') {
        const res = takeFlagValue(argv, i, arg);
        if (res.value !== 'svg' && res.value !== 'json') {
          throw new CliUsageError(`Invalid --format "${res.value}": expected svg or json`);
        }
        format = res.value;
        i = res.nextIndex;
      } else if (arg === '--theme') {
        const res = takeFlagValue(argv, i, arg);
        if (res.value !== 'light' && res.value !== 'dark') {
          throw new CliUsageError(`Invalid --theme "${res.value}": expected light or dark`);
        }
        theme = res.value;
        i = res.nextIndex;
      } else if (arg === '--layout-bundle') {
        const res = takeFlagValue(argv, i, arg);
        layoutBundlePath = res.value;
        i = res.nextIndex;
      } else if (arg === '--config') {
        const res = takeFlagValue(argv, i, arg);
        configPath = res.value;
        i = res.nextIndex;
      } else if (arg.startsWith('-')) {
        throw new CliUsageError(`Unknown flag "${arg}" for diff`);
      } else if (positional === null) {
        positional = arg;
      } else {
        throw new CliUsageError(`Unexpected argument "${arg}" for diff`);
      }
    }

    if (positional === null) {
      throw new CliUsageError('diff requires a <base>..<head> ref range');
    }
    const range = RefSpec.parse(positional);
    if (!range.isRange()) {
      throw new CliUsageError(`diff requires a range <base>..<head>, got "${positional}"`);
    }
    return { kind: 'diff', range, format, theme, layoutBundlePath, configPath };
  }

  if (sub === 'impact') {
    let json = false;
    let configPath = 'contrapunctum.config.json';
    let positional: string | null = null;
    for (let i = 1; i < argv.length; i++) {
      const arg = argv[i] ?? '';
      if (arg === '--json') {
        json = true;
      } else if (arg === '--config') {
        const res = takeFlagValue(argv, i, arg);
        configPath = res.value;
        i = res.nextIndex;
      } else if (arg.startsWith('-')) {
        throw new CliUsageError(`Unknown flag "${arg}" for impact`);
      } else if (positional === null) {
        positional = arg;
      } else {
        throw new CliUsageError(`Unexpected argument "${arg}" for impact`);
      }
    }
    if (positional === null) {
      throw new CliUsageError('impact requires a <ref-or-range> argument');
    }
    return { kind: 'impact', target: RefSpec.parse(positional), json, configPath };
  }

  if (sub === 'view') {
    let port = 4173;
    let noOpen = false;
    let configPath = 'contrapunctum.config.json';
    let positional: string | null = null;

    for (let i = 1; i < argv.length; i++) {
      const arg = argv[i] ?? '';
      if (arg === '--port') {
        const res = takeFlagValue(argv, i, arg);
        const parsedPort = Number(res.value);
        if (!Number.isInteger(parsedPort)) {
          throw new CliUsageError(`Invalid --port "${res.value}"`);
        }
        port = parsedPort;
        i = res.nextIndex;
      } else if (arg === '--no-open') {
        noOpen = true;
      } else if (arg === '--config') {
        const res = takeFlagValue(argv, i, arg);
        configPath = res.value;
        i = res.nextIndex;
      } else if (arg.startsWith('-')) {
        throw new CliUsageError(`Unknown flag "${arg}" for view`);
      } else if (positional === null) {
        positional = arg;
      } else {
        throw new CliUsageError(`Unexpected argument "${arg}" for view`);
      }
    }

    const range = RefSpec.parse(positional ?? 'HEAD');
    const bind = BindAddress.loopback(port);
    return { kind: 'view', range, bind, noOpen, configPath };
  }

  throw new CliUsageError(`Unknown subcommand "${sub}"`);
}

export class CliExecutionSession {
  readonly state: CliSessionState;
  readonly command: ParsedCliCommand | null;
  readonly config: ContrapunctumConfig | null;
  readonly exitCode: CliExitCode;
  readonly stdout: string;
  readonly stderr: string;
  readonly serverUrl: string | null;

  private constructor(params: {
    state: CliSessionState;
    command: ParsedCliCommand | null;
    config: ContrapunctumConfig | null;
    exitCode: CliExitCode;
    stdout: string;
    stderr: string;
    serverUrl: string | null;
  }) {
    this.state = params.state;
    this.command = params.command;
    this.config = params.config;
    this.exitCode = params.exitCode;
    this.stdout = params.stdout;
    this.stderr = params.stderr;
    this.serverUrl = params.serverUrl;
  }

  static idle(): CliExecutionSession {
    return new CliExecutionSession({
      state: 'IDLE',
      command: null,
      config: null,
      exitCode: CliExitCode.ok(),
      stdout: '',
      stderr: '',
      serverUrl: null,
    });
  }

  parseArgv(argv: readonly string[]): CliExecutionSession {
    if (this.state !== 'IDLE') {
      throw new Error(`Illegal transition parseArgv from ${this.state}`);
    }
    try {
      const command = parseArgvToCommand(argv);
      return new CliExecutionSession({
        state: 'PARSED',
        command,
        config: null,
        exitCode: CliExitCode.ok(),
        stdout: '',
        stderr: '',
        serverUrl: null,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return new CliExecutionSession({
        state: 'FAILED_USAGE_OR_ENV',
        command: null,
        config: null,
        exitCode: CliExitCode.usageError(),
        stdout: '',
        stderr: `${msg}\n`,
        serverUrl: null,
      });
    }
  }

  attachConfig(rawConfigText: string | null): CliExecutionSession {
    if (this.state !== 'PARSED' || this.command === null) {
      throw new Error(`Illegal transition attachConfig from ${this.state}`);
    }
    try {
      const config =
        rawConfigText === null
          ? ContrapunctumConfigFactory.defaults()
          : ContrapunctumConfigFactory.fromJsonText(rawConfigText);
      return new CliExecutionSession({
        state: 'CONFIG_LOADED',
        command: this.command,
        config,
        exitCode: CliExitCode.ok(),
        stdout: '',
        stderr: '',
        serverUrl: null,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return new CliExecutionSession({
        state: 'FAILED_USAGE_OR_ENV',
        command: this.command,
        config: null,
        exitCode: CliExitCode.usageError(),
        stdout: '',
        stderr: `${msg}\n`,
        serverUrl: null,
      });
    }
  }

  beginExecution(): CliExecutionSession {
    if (this.state !== 'CONFIG_LOADED') {
      throw new Error(`Illegal transition beginExecution from ${this.state}`);
    }
    return new CliExecutionSession({
      state: 'EXECUTING',
      command: this.command,
      config: this.config,
      exitCode: CliExitCode.ok(),
      stdout: '',
      stderr: '',
      serverUrl: null,
    });
  }

  completeWithOutput(stdout: string, ok: boolean, stderr = ''): CliExecutionSession {
    if (this.state !== 'EXECUTING') {
      throw new Error(`Illegal transition completeWithOutput from ${this.state}`);
    }
    return new CliExecutionSession({
      state: ok ? 'COMPLETED' : 'FAILED_DOMAIN_GATE',
      command: this.command,
      config: this.config,
      exitCode: ok ? CliExitCode.ok() : CliExitCode.domainFailure(),
      stdout,
      stderr,
      serverUrl: null,
    });
  }

  failDomain(stdout: string, stderr = ''): CliExecutionSession {
    if (this.state !== 'EXECUTING') {
      throw new Error(`Illegal transition failDomain from ${this.state}`);
    }
    return new CliExecutionSession({
      state: 'FAILED_DOMAIN_GATE',
      command: this.command,
      config: this.config,
      exitCode: CliExitCode.domainFailure(),
      stdout,
      stderr,
      serverUrl: null,
    });
  }

  failUsageOrEnv(stderr: string): CliExecutionSession {
    if (this.state !== 'PARSED' && this.state !== 'EXECUTING') {
      throw new Error(`Illegal transition failUsageOrEnv from ${this.state}`);
    }
    return new CliExecutionSession({
      state: 'FAILED_USAGE_OR_ENV',
      command: this.command,
      config: this.config,
      exitCode: CliExitCode.usageError(),
      stdout: '',
      stderr,
      serverUrl: null,
    });
  }

  enterLocalServerMode(url: string): CliExecutionSession {
    if (this.state !== 'EXECUTING' || this.command?.kind !== 'view') {
      throw new Error(`Illegal transition enterLocalServerMode from ${this.state}`);
    }
    return new CliExecutionSession({
      state: 'SERVING_LOCAL',
      command: this.command,
      config: this.config,
      exitCode: CliExitCode.ok(),
      stdout: '',
      stderr: '',
      serverUrl: url,
    });
  }

  requestShutdown(signal: 'SIGINT' | 'SIGTERM'): CliExecutionSession {
    if (this.state !== 'SERVING_LOCAL') {
      throw new Error(`Illegal transition requestShutdown(${signal}) from ${this.state}`);
    }
    return new CliExecutionSession({
      state: 'SHUTTING_DOWN',
      command: this.command,
      config: this.config,
      exitCode: CliExitCode.ok(),
      stdout: '',
      stderr: '',
      serverUrl: this.serverUrl,
    });
  }

  completeShutdown(): CliExecutionSession {
    if (this.state !== 'SHUTTING_DOWN') {
      throw new Error(`Illegal transition completeShutdown from ${this.state}`);
    }
    return new CliExecutionSession({
      state: 'COMPLETED',
      command: this.command,
      config: this.config,
      exitCode: CliExitCode.ok(),
      stdout: '',
      stderr: '',
      serverUrl: this.serverUrl,
    });
  }
}
