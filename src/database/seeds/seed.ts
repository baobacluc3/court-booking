import dataSource from '../data-source.js';

await dataSource.initialize();
// Data is added from phase 2 (admin, owners, users, courts).
console.log('Nothing to seed yet.');
await dataSource.destroy();
