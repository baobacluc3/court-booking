import type { DataSourceOptions } from 'typeorm';

/** Options shared by the running app and the TypeORM CLI. */
export function databaseOptions(url: string) {
  return {
    type: 'postgres',
    url,
    // The schema changes through migrations only.
    synchronize: false,
    // Generate ids with gen_random_uuid(), built into PostgreSQL: no extension.
    uuidExtension: 'pgcrypto',
    installExtensions: false,
    connectTimeoutMS: 5000,
  } satisfies DataSourceOptions;
}
