import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // The server reads these at module load. No Gemini key is set on purpose:
    // tests assert that AI routes fail closed instead of fabricating output.
    env: {
      NODE_ENV: 'test',
      FIREBASE_PROJECT_ID: 'test-project',
      // Set (empty) so dotenv never pulls a developer's real key from .env into tests.
      GEMINI_API_KEY: '',
      KAIRO_DATA_KEY: '',
      // Never let tests reach a developer's hosted Turso database.
      TURSO_DATABASE_URL: '',
      TURSO_AUTH_TOKEN: '',
    },
    testTimeout: 20_000,
  },
});
