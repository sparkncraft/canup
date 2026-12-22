import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: { index: 'src/index.ts' },
  outDir: 'dist',
  // CommonJS too, for test runners such as Jest that load packages with require().
  format: ['esm', 'cjs'],
  // eager: full tsc-driven declarations so the re-exported @canup/contracts types
  // (e.g. CreditBalance) inline cleanly into the bundled .d.ts.
  dts: { eager: true },
  platform: 'browser',
  deps: {
    neverBundle: [
      'react',
      'react/jsx-runtime',
      'react-intl',
      '@canva/app-ui-kit',
      '@canva/platform',
      '@canva/user',
    ],
  },
  clean: true,
});
