import { CliExecutionSession } from './cli-session.js';
import type { CliExitCode } from './exit-code.js';
import {
  CheckCommandHandler,
  type CliCommandHandler,
  type CliHandlerDependencies,
  DiffCommandHandler,
  ImpactCommandHandler,
  SlashActionHandler,
  ViewCommandHandler,
} from './handlers.js';
import type { ConfigFileReader } from './ports.js';

export interface CliApplicationDeps extends CliHandlerDependencies {
  readonly configReader: ConfigFileReader;
}

export class CliApplication {
  private readonly deps: CliApplicationDeps;

  constructor(deps: CliApplicationDeps) {
    this.deps = deps;
  }

  async run(argv: readonly string[]): Promise<CliExitCode> {
    let session = CliExecutionSession.idle().parseArgv(argv);
    if (session.state === 'FAILED_USAGE_OR_ENV' || session.command === null) {
      this.deps.output.writeStderr(session.stderr);
      return session.exitCode;
    }

    let rawConfig: string | null = null;
    try {
      const configPath = session.command.configPath;
      if (await this.deps.configReader.exists(configPath)) {
        rawConfig = await this.deps.configReader.readText(configPath);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const failed = session.failUsageOrEnv(`${msg}\n`);
      this.deps.output.writeStderr(failed.stderr);
      return failed.exitCode;
    }

    session = session.attachConfig(rawConfig);
    if (session.state === 'FAILED_USAGE_OR_ENV' || session.command === null) {
      this.deps.output.writeStderr(session.stderr);
      return session.exitCode;
    }

    const commandKind = session.command.kind;
    session = session.beginExecution();
    const handler = this.selectHandler(commandKind);
    const finished = await handler.execute(session);
    if (finished.stderr.length > 0 && finished.state === 'FAILED_USAGE_OR_ENV') {
      this.deps.output.writeStderr(finished.stderr);
    }
    return finished.exitCode;
  }

  private selectHandler(kind: NonNullable<CliExecutionSession['command']>['kind']): CliCommandHandler {
    switch (kind) {
      case 'check':
        return new CheckCommandHandler(this.deps);
      case 'diff':
        return new DiffCommandHandler(this.deps);
      case 'impact':
        return new ImpactCommandHandler(this.deps);
      case 'view':
        return new ViewCommandHandler(this.deps);
      case 'slash-action':
        return new SlashActionHandler(this.deps);
    }
  }
}
