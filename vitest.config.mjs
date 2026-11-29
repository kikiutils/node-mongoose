import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        coverage: {
            include: ['src/**/*'],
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
