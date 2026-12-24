import type { DataSourceOptions } from 'typeorm';

/** Options shared by the running app and the TypeORM CLI. */
export function databaseOptions(url: string) {
  return {
    type: 'postgres',
    url,
    // The schema changes through migrations only.
    synchronize: false,
    connectTimeoutMS: 5000,
  } satisfies DataSourceOptions;
}
