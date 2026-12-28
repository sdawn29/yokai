import { createInterface } from 'node:readline';
import process from 'node:process';

for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params } = JSON.parse(line);
  if (id == null) continue;
  const result = method === 'initialize'
    ? { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'fixture', version: '1' } }
    : method === 'tools/list' ? { tools: [{ name: 'Echo', inputSchema: {
      type: 'object', properties: { text: { type: 'string' } }, required: ['text'],
    } }] } : { content: [], structuredContent: { echo: params.arguments.text } };
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');
}
