import { StdioServerTransport, serveStdio } from '@modelcontextprotocol/server/stdio';
import { permissions } from './access.js';
import { createServer } from './server.js';

const MAX_FRAME_BYTES = 64 * 1024;

function main() {
  const access = permissions(process.argv.slice(2), () => process.env.KVK_API_KEY);
  const transport = new StdioServerTransport(process.stdin, process.stdout, {
    maxBufferSize: MAX_FRAME_BYTES,
  });
  const handle = serveStdio(() => createServer(access), {
    transport,
    onerror: () => process.stderr.write('MCP transport rejected a message.\n'),
  });

  async function close() {
    process.stdin.pause();
    await handle.close();
  }
  process.once('SIGINT', () => void close());
  process.once('SIGTERM', () => void close());
}

try {
  main();
} catch {
  process.stderr.write('Cannot start. Check the provider list and host configuration.\n');
  process.exitCode = 1;
}
