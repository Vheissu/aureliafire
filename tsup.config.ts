import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    app: 'src/app.ts',
    auth: 'src/auth.ts',
    firestore: 'src/firestore.ts',
    database: 'src/database.ts',
    storage: 'src/storage.ts',
    functions: 'src/functions.ts',
    analytics: 'src/analytics.ts',
    'remote-config': 'src/remote-config.ts',
    router: 'src/router.ts',
  },
  format: ['esm', 'cjs'],
  dts: true,
  sourcemap: true,
  clean: true,
  splitting: true,
  treeshake: true,
  target: 'es2022',
  external: [/^@aurelia\//, 'firebase', /^firebase\//],
});
