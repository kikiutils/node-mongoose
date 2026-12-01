import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        coverage: {
            include: ['src/**/*.ts'],
            reporter: [
                'text',
                'lcov',
            ],
        },
        restoreMocks: true,
        unstubEnvs: true,
        unstubGlobals: true,
    },
});
