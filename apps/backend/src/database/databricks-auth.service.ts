import { Injectable, Logger } from '@nestjs/common';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

interface CachedToken {
  token: string;
  expiresAtMs: number;
  source: 'oauth-cli';
}

/**
 * Resolves Databricks access tokens WITHOUT requiring a static Personal Access Token (PAT):
 *   1. True On-Behalf-Of (OBO): incoming `x-forwarded-access-token` header from Databricks Apps
 *   2. Static PAT: `DATABRICKS_TOKEN` env var (only if explicitly provided)
 *   3. Local OAuth U2M (SSO): `databricks auth token --host <host>` (cached until expiry)
 */
@Injectable()
export class DatabricksAuthService {
  private readonly logger = new Logger(DatabricksAuthService.name);
  private cached: CachedToken | null = null;
  private inflight: Promise<{ token: string; source: string }> | null = null;

  get cleanHost(): string {
    const raw = (process.env.DATABRICKS_HOST || 'https://diggibyte.databricks.com').trim();
    try {
      const u = new URL(raw);
      return `${u.protocol}//${u.host}`;
    } catch {
      return raw.replace(/\/+$/, '');
    }
  }

  get authHost(): string {
    const raw = (
      process.env.DATABRICKS_AUTH_HOST ||
      process.env.DATABRICKS_HOST ||
      'https://diggibyte.databricks.com'
    ).trim();
    try {
      const u = new URL(raw);
      return `${u.protocol}//${u.host}`;
    } catch {
      return raw.replace(/\/+$/, '');
    }
  }

  get authMode(): string {
    return (process.env.DATABRICKS_AUTH_MODE || 'obo').toLowerCase();
  }

  private get staticPat(): string {
    const raw = (process.env.DATABRICKS_TOKEN || '').trim();
    if (!raw || raw.startsWith('your_') || raw.startsWith('<')) return '';
    return raw;
  }

  async resolveAccessToken(oboHeaderToken?: string): Promise<{ token: string; source: string }> {
    // 1. True per-user OBO token forwarded by Databricks Apps
    const cleanObo = (oboHeaderToken || '').trim();
    if (cleanObo) {
      return { token: cleanObo, source: 'obo-header (x-forwarded-access-token)' };
    }

    // 2. Static PAT if explicitly set
    if (this.staticPat) {
      return { token: this.staticPat, source: 'env-pat (DATABRICKS_TOKEN)' };
    }

    // 3. Cached CLI OAuth U2M token
    if (this.cached && this.cached.expiresAtMs > Date.now() + 60_000) {
      return { token: this.cached.token, source: this.cached.source };
    }

    // 4. Deduplicate concurrent CLI OAuth token refreshes
    if (this.inflight) {
      return this.inflight;
    }

    this.inflight = this.fetchCliToken().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async fetchCliToken(): Promise<{ token: string; source: string }> {
    const profile = (process.env.DATABRICKS_PROFILE || '').trim();
    const args = profile
      ? ['auth', 'token', '--profile', profile]
      : ['auth', 'token', '--host', this.authHost];

    try {
      const { stdout } = await execFileAsync('databricks', args, {
        timeout: 15_000,
        windowsHide: true,
      });
      const parsed = JSON.parse(stdout.trim());
      const token: string | undefined = parsed?.access_token;
      if (!token) {
        throw new Error('databricks auth token returned no access_token.');
      }
      const expiryMs = parsed?.expiry
        ? new Date(parsed.expiry).getTime()
        : Date.now() + 45 * 60_000;

      this.cached = {
        token,
        expiresAtMs: Number.isFinite(expiryMs) ? expiryMs : Date.now() + 45 * 60_000,
        source: 'oauth-cli',
      };
      this.logger.log(`Acquired short-lived Databricks OAuth token via CLI (auth host: ${this.authHost}).`);
      return { token, source: 'oauth-cli' };
    } catch (err: any) {
      const hint = `No OBO header or PAT found, and Databricks CLI OAuth failed. Run this once in your terminal to sign in with SSO (no PAT required): databricks auth login --host ${this.authHost}`;
      throw new Error(`${hint} (${err?.stderr?.trim() || err?.message || 'unknown error'})`);
    }
  }

  async describeAuth(oboHeaderToken?: string) {
    if (oboHeaderToken && oboHeaderToken.trim()) {
      return { configured: true, mode: 'obo-header (x-forwarded-access-token)' };
    }
    if (this.staticPat) {
      return { configured: true, mode: 'env-pat (DATABRICKS_TOKEN)' };
    }
    try {
      const resolved = await this.resolveAccessToken();
      return { configured: true, mode: resolved.source };
    } catch (err: any) {
      return { configured: false, mode: this.authMode, message: err.message };
    }
  }
}
