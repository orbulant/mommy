// Opens the example page without a coding agent: `npm run demo`.
import { readFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const client = new Client({ name: 'demo', version: '1.0.0' });
await client.connect(new StdioClientTransport({ command: process.execPath, args: ['dist/server.mjs'], env: process.env }));
const page = JSON.parse(readFileSync(process.argv[2] ?? 'examples/sign-in.json', 'utf8'));

let result = await client.callTool({ name: 'ask_on_page', arguments: page });
console.log(result.content[0].text);
while (!result.isError && JSON.parse(result.content[0].text).status === 'waiting') {
  const { page_id } = JSON.parse(result.content[0].text);
  result = await client.callTool({ name: 'wait_for_answers', arguments: { page_id } });
}
console.log(result.content[0].text);
await client.close();
