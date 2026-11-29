import { CliUsageError } from './config.js';

export class BindAddress {
  readonly host = '127.0.0.1' as const;
  readonly port: number;

  private constructor(port: number) {
    this.port = port;
  }

  static loopback(port: number): BindAddress {
    if (!Number.isInteger(port) || port < 0 || port > 65535) {
      throw new CliUsageError(`Invalid loopback port "${String(port)}": expected integer 0..65535`);
    }
    return new BindAddress(port);
  }

  static parse(host: string, port: number): BindAddress {
    if (host !== '127.0.0.1') {
      throw new CliUsageError(`Refusing non-loopback bind host "${host}": only 127.0.0.1 is permitted`);
    }
    return BindAddress.loopback(port);
  }

  toHttpUrl(boundPort?: number): string {
    const actual = boundPort ?? this.port;
    return `http://${this.host}:${actual}`;
  }
}
