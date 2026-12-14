import { createEditorialApp } from '../src/server/createApp.js';

const app = createEditorialApp({ serverless: true, isProduction: true });

export default app;
