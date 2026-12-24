/// <reference types="vite/client" />
import 'reflect-metadata';
import { DataSource, type MigrationInterface } from 'typeorm';
import { databaseOptions } from '../src/database/database.options.js';
import { useTestEnv } from './test-env.js';

type MigrationModule = Record<string, new () => MigrationInterface>;

/** Runs once per e2e run: empties the test database and builds it by migration. */
export default async function setup(): Promise<void> {
  const files = import.meta.glob<MigrationModule>(
    '../src/database/migrations/*.ts',
    { eager: true },
  );

  const dataSource = new DataSource({
    ...databaseOptions(useTestEnv()),
    dropSchema: true,
    migrations: Object.values(files).flatMap((file) => Object.values(file)),
  });
  await dataSource.initialize();
  await dataSource.runMigrations();
  await dataSource.destroy();
}
