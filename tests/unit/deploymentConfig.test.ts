import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();

describe('Deployment, CI, and Environment Config invariants', () => {
  it('Dockerfile defines multi-stage node:22-alpine build, non-root user, port 3000, and /healthz check', () => {
    const dockerfile = fs.readFileSync(path.join(rootDir, 'Dockerfile'), 'utf-8');
    expect(dockerfile).toContain('FROM node:22-alpine AS builder');
    expect(dockerfile).toContain('FROM node:22-alpine AS runner');
    expect(dockerfile).toContain('npm ci');
    expect(dockerfile).toContain('npm run build');
    expect(dockerfile).toContain('npm ci --omit=dev');
    expect(dockerfile).toContain('USER node');
    expect(dockerfile).toContain('EXPOSE 3000');
    expect(dockerfile).toContain('HEALTHCHECK');
    expect(dockerfile).toContain('/healthz');
    expect(dockerfile).toContain('server.js');
  });

  it('.env.example uses safe GEMINI_API_KEY placeholder and documents production CORS and per-uid rate limit', () => {
    const envExample = fs.readFileSync(path.join(rootDir, '.env.example'), 'utf-8');
    expect(envExample).toContain('GEMINI_API_KEY="replace-me"');
    expect(envExample).not.toContain('AIzaSy');
    expect(envExample).toMatch(/ALLOWED_ORIGINS.*REQUIRED IN PRODUCTION/i);
    expect(envExample).toMatch(/RATE_LIMIT_PER_MIN[\s\S]*per-user \(uid\)/i);
  });

  it('.gitignore excludes generated server.js bundle and package-lock.json exists for npm ci', () => {
    const gitignore = fs.readFileSync(path.join(rootDir, '.gitignore'), 'utf-8');
    const lines = gitignore.split(/\r?\n/).map((l) => l.trim());
    expect(lines).toContain('server.js');
    expect(fs.existsSync(path.join(rootDir, 'package-lock.json'))).toBe(true);
  });

  it('GitHub Actions CI runs npm ci, tests with GEMINI_API_KEY=test-key, and builds', () => {
    const ciYaml = fs.readFileSync(path.join(rootDir, '.github/workflows/ci.yml'), 'utf-8');
    expect(ciYaml).toContain('node-version: 22');
    expect(ciYaml).toContain('npm ci');
    expect(ciYaml).toContain('GEMINI_API_KEY: test-key');
    expect(ciYaml).toContain('npm run test');
    expect(ciYaml).toContain('npm run build');
  });
});
