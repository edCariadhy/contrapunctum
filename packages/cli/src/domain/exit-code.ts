export type ExitCodeValue = 0 | 1 | 2;

export class CliExitCode {
  private readonly value: ExitCodeValue;

  private constructor(value: ExitCodeValue) {
    this.value = value;
  }

  static ok(): CliExitCode {
    return new CliExitCode(0);
  }

  static domainFailure(): CliExitCode {
    return new CliExitCode(1);
  }

  static usageError(): CliExitCode {
    return new CliExitCode(2);
  }

  isSuccess(): boolean {
    return this.value === 0;
  }

  toNumeric(): ExitCodeValue {
    return this.value;
  }
}
