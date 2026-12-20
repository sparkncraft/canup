#!/usr/bin/env node

import { setDefaultResultOrder } from 'node:dns';
import { runProgram } from './program.js';

// Try IPv4 addresses first: on networks with a broken IPv6 route, connecting
// over IPv6 first stalls until it times out.
setDefaultResultOrder('ipv4first');

await runProgram(process.argv);
