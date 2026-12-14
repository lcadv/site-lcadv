import 'dotenv/config';
import { createEditorialApp } from '../src/server/createApp';

const app = createEditorialApp({ serverless: true, isProduction: true });

export default app;
