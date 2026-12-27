import { writeFileSync } from 'node:fs';
import { tools } from '../src/vault/schemas';

const paths: Record<string, unknown> = {};
for (const tool of tools) {
  const jsonBody = { 'application/json': { schema: tool.inputSchema } };
  paths['/tools/' + tool.name] = {
    post: {
      operationId: tool.name,
      description: tool.description,
      requestBody: { required: true, content: jsonBody },
      responses: {
        '200': { description: 'Operation completed' },
        '401': { description: 'Invalid or missing bearer token' },
        '403': { description: 'Permission denied' },
        '429': { description: 'Rate limit reached' },
      },
    },
  };
}

const document = {
  openapi: '3.1.0',
  info: { title: 'PlugNPlay local tool routes', version: '0.1.0' },
  servers: [{ url: 'http://127.0.0.1:27491' }],
  components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } } },
  security: [{ bearer: [] }],
  paths,
};
writeFileSync('openapi.json', JSON.stringify(document, null, 2) + '\n');
