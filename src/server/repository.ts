import fs from 'fs';
import os from 'os';
import path from 'path';
import { createSeedDatabase, type CampusDatabaseState } from './seedData.ts';

/**
 * Repository abstraction boundary (PDF Section 7 & 15):
 * Allows the Node.js service layer to run against local JSON/memory persistence in MVP/pilot mode,
 * swap cleanly to FirestoreRepositoryAdapter once Firebase is provisioned,
 * and migrate cleanly to PostgreSQL relational tables before campus-wide rollout.
 */
export interface CampusRepository {
  readonly backendMode: 'local-json-repository' | 'firestore-adapter';
  readState(): Promise<CampusDatabaseState>;
  mutate<T>(fn: (state: CampusDatabaseState) => T | Promise<T>): Promise<T>;
  resetDemoState(): Promise<void>;
}

export class JsonFileCampusRepository implements CampusRepository {
  public readonly backendMode = 'local-json-repository' as const;
  private state: CampusDatabaseState;
  private readonly filePath: string;
  private persistenceWritable = true;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(filePath?: string) {
    const defaultPath = process.env.VERCEL
      ? path.join(os.tmpdir(), 'kiu-udc-store.json')
      : '.data/kiu-udc-store.json';
    this.filePath = path.resolve(filePath || process.env.DATA_STORE_PATH || defaultPath);
    this.state = this.loadOrInitialize();
  }

  private loadOrInitialize(): CampusDatabaseState {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as CampusDatabaseState;
        if (parsed && parsed.schemaVersion === 1 && Array.isArray(parsed.users)) {
          return parsed;
        }
      }
    } catch {
      // Fall back to fresh seed on corrupted store
    }
    const seeded = createSeedDatabase();
    this.persistSync(seeded);
    return seeded;
  }

  private persistSync(nextState: CampusDatabaseState): void {
    if (!this.persistenceWritable) return;
    try {
      const dir = path.dirname(this.filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(nextState, null, 2), 'utf-8');
      fs.renameSync(tmp, this.filePath);
    } catch {
      // Read-only serverless filesystem fallback: keep running in memory
      this.persistenceWritable = false;
    }
  }

  async readState(): Promise<CampusDatabaseState> {
    return this.state;
  }

  async mutate<T>(fn: (state: CampusDatabaseState) => T | Promise<T>): Promise<T> {
    let result!: T;
    const op = this.writeQueue.then(async () => {
      const cloned: CampusDatabaseState = structuredClone(this.state);
      result = await fn(cloned);
      this.state = cloned;
      this.persistSync(this.state);
    });
    this.writeQueue = op.catch(() => {});
    await op;
    return result;
  }

  async resetDemoState(): Promise<void> {
    await this.mutate(() => {
      // Handled below by replacing state cleanly
    });
    const fresh = createSeedDatabase();
    this.state = fresh;
    this.persistSync(fresh);
  }
}

export class InMemoryCampusRepository implements CampusRepository {
  public readonly backendMode = 'local-json-repository' as const;
  private state: CampusDatabaseState;

  constructor(initial?: CampusDatabaseState) {
    this.state = initial ?? createSeedDatabase();
  }

  async readState(): Promise<CampusDatabaseState> {
    return this.state;
  }

  async mutate<T>(fn: (state: CampusDatabaseState) => T | Promise<T>): Promise<T> {
    const cloned = structuredClone(this.state);
    const result = await fn(cloned);
    this.state = cloned;
    return result;
  }

  async resetDemoState(): Promise<void> {
    this.state = createSeedDatabase();
  }
}
