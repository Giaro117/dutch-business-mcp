import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

// Exercise exactly the same binary as a desktop client, always with the offline defaults.
export async function withLocalServer<T>(use: (client: Client) => Promise<T>): Promise<T> {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('./cli.js', import.meta.url))],
    env: {},
    maxBufferSize: 128 * 1024,
  });
  const client = new Client({ name: 'directory-example', version: '1.0.0' });
  try {
    await client.connect(transport);
    return await use(client);
  } finally {
    await client.close();
  }
}
