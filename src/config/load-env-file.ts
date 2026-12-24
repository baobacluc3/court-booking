import { existsSync } from 'node:fs';

/**
 * Loads .env for scripts that run outside Nest (TypeORM CLI, seed, e2e setup).
 * Variables that are already set are not overwritten.
 */
export function loadEnvFile(): void {
  if (existsSync('.env')) {
    process.loadEnvFile('.env');
  }
}
