import { loadDatabase, saveDatabase, validate } from './binder.js';
import lockfile from 'proper-lockfile';

async function withFileLock(path, action) {
  const release = await lockfile.lock(path, {
    realpath: false,
    stale: 30000,
    retries: { retries: 100, factor: 1, minTimeout: 50, maxTimeout: 50 },
  });
  try {
    return await action();
  } finally {
    await release();
  }
}

function fileStore(path) {
  return {
    load: () => withFileLock(path, () => loadDatabase(path)),
    create: (seedPath) => withFileLock(path, async () => {
      await saveDatabase(path, await loadDatabase(seedPath), { create: true });
    }),
    mutate: (action) => withFileLock(path, async () => {
      const data = await loadDatabase(path);
      const result = action(data);
      await saveDatabase(path, data);
      return result;
    }),
    async initialize(seedPath) {
      await withFileLock(path, async () => {
        try {
          await loadDatabase(path);
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
          await saveDatabase(path, await loadDatabase(seedPath), { create: true });
        }
      });
    },
  };
}

async function postgresStore(url, pg) {
  const pool = new pg.Pool({ connectionString: url, max: 3 });
  await pool.query('CREATE TABLE IF NOT EXISTS collection (id integer PRIMARY KEY, data jsonb NOT NULL)');
  async function readData() {
    const { rows } = await pool.query('SELECT data FROM collection WHERE id = 1');
    if (!rows.length) throw Object.assign(new Error('Keine Sammlung gespeichert.'), { code: 'ENOENT' });
    return rows[0].data;
  }
  return {
    async load() {
      return validate(await readData());
    },
    async mutate(action) {
      for (let attempt = 0; attempt < 50; attempt++) {
        const stored = await readData();
        const previous = JSON.stringify(stored);
        const data = validate(stored);
        const result = action(data);
        validate(data);
        const updated = await pool.query(
          'UPDATE collection SET data = $1::jsonb WHERE id = 1 AND data = $2::jsonb RETURNING id',
          [JSON.stringify(data), previous],
        );
        if (updated.rows.length) return result;
      }
      throw Object.assign(new Error('Sammlung wurde gleichzeitig geändert. Bitte erneut versuchen.'), {
        code: 'WRITE_CONFLICT', status: 503,
      });
    },
    async initialize(seedPath, localPath) {
      const { rows } = await pool.query('SELECT 1 FROM collection WHERE id = 1');
      if (rows.length) return;
      let initial;
      try {
        initial = await loadDatabase(localPath);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        initial = await loadDatabase(seedPath);
      }
      await pool.query(
        'INSERT INTO collection (id, data) VALUES (1, $1::jsonb) ON CONFLICT (id) DO NOTHING',
        [JSON.stringify(initial)],
      );
    },
  };
}

export async function createStore(databasePath, databaseUrl = process.env.DATABASE_URL, pg) {
  if (!databaseUrl) return fileStore(databasePath);
  return postgresStore(databaseUrl, pg || (await import('pg')).default);
}
