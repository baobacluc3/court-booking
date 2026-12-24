import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { validateEnv } from '../config/env.validation.js';
import { loadEnvFile } from '../config/load-env-file.js';
import { databaseOptions } from './database.options.js';

// Used by the TypeORM CLI and the seed script. It runs from dist/, after a build.
loadEnvFile();
const env = validateEnv(process.env);

export default new DataSource({
  ...databaseOptions(env.DATABASE_URL),
  entities: [join(import.meta.dirname, '..', '**', '*.entity.js')],
  migrations: [join(import.meta.dirname, 'migrations', '*.js')],
});
