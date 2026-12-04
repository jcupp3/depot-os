// OpenAPI 3.1 document built from the zod contract (ADR-0005), served at /api/openapi.json.
import { z } from 'zod';
import { ApiError, AuditResponse, BackupsResponse, LedgerFile, clientCommandInputs, CommandRequest, CommandResponse, HeadResponse, HealthResponse, SessionResponse, SignInRequest, StateResponse } from '../src/contract';

const json = (schema: z.ZodType) => ({ 'application/json': { schema: z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) } });
const errors = { default: { description: 'Error', content: json(ApiError) } };

export function openApiDocument(version: string) {
  const paths: Record<string, unknown> = {
    '/api/health': { get: { summary: 'Server, database and payments status', responses: { 200: { description: 'OK', content: json(HealthResponse) } } } },
    '/api/session': {
      get: { summary: 'Who is signed in', responses: { 200: { description: 'OK', content: json(SessionResponse) } } },
      post: { summary: 'Sign in with a staff PIN', requestBody: { content: json(SignInRequest) }, responses: { 200: { description: 'Signed in', content: json(SessionResponse) }, ...errors } },
      delete: { summary: 'Sign out', responses: { 200: { description: 'Signed out', content: json(SessionResponse) } } },
    },
    '/api/head': { get: { summary: 'The ledger version now, to see whether anything changed (staff only)', responses: { 200: { description: 'OK', content: json(HeadResponse) }, ...errors } } },
    '/api/audit': { get: { summary: 'Who changed what, newest first (owner or manager). ?before=<version>&limit=<1-200>', responses: { 200: { description: 'OK', content: json(AuditResponse) }, ...errors } } },
    '/api/export': { get: { summary: 'Download the whole ledger now as one file (owner)', responses: { 200: { description: 'OK', content: json(LedgerFile) }, ...errors } } },
    '/api/backups': {
      get: { summary: 'Daily backups kept on the server (owner)', responses: { 200: { description: 'OK', content: json(BackupsResponse) }, ...errors } },
      post: { summary: 'Take a backup now (owner)', responses: { 200: { description: 'OK', content: json(BackupsResponse) }, ...errors } },
    },
    '/api/backups/{id}': { get: { summary: 'Download one backup (owner)', responses: { 200: { description: 'OK', content: json(LedgerFile) }, ...errors } } },
    '/api/state': { get: { summary: 'The ledger (staff only)', responses: { 200: { description: 'OK', content: json(StateResponse) }, ...errors } } },
  };
  for (const [name, schema] of Object.entries(clientCommandInputs)) {
    paths[`/api/commands/${name}`] = {
      post: {
        summary: `Run ${name}`,
        requestBody: { content: json(CommandRequest.extend({ input: schema })) },
        responses: { 200: { description: 'Done', content: json(CommandResponse) }, ...errors },
      },
    };
  }
  return { openapi: '3.1.0', info: { title: 'Depot OS API', version }, paths };
}
