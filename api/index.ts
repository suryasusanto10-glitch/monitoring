import { createApiApp } from '../src/server/apiApp.ts';

// Vercel Serverless Function entry point handling all /api/* requests.
const app = createApiApp();

export default app;
