#!/usr/bin/env node
import { createCliApplication } from './composition-root.js';

const app = createCliApplication(process.cwd());
const exitCode = await app.run(process.argv.slice(2));
process.exitCode = exitCode.toNumeric();
