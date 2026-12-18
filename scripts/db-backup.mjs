import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import {
  FORMAT,
  VERSION,
  arg,
  connect,
  describeTarget,
  encrypt,
  flag,
  loadEnv,
  passphrase,
  schemaName,
  tables,
} from './db-shared.mjs';

/**
 * Writes every student, result and admin account to one encrypted file.
 *
 *   npm run db:backup                    -> backups/vimst-db-<time>.json.gz.enc
 *   npm run db:backup -- --out D:\safe   -> somewhere else
 *   npm run db:backup -- --plain         -> unencrypted .json.gz (keep it private)
 *
 * The three tables are read in one read-only, repeatable-read transaction, so a
 * result can never appear in a backup without its student.
 *
 * Restore with: npm run db:restore -- <file>
 */

loadEnv();

const plain = flag('plain');
const pass = plain ? null : passphrase();
const schema = schemaName(arg('schema'));
const outDir = path.resolve(arg('out') ?? 'backups');

const sql = connect();

try {
  const t = tables(sql, schema);
  const data = await sql.begin('isolation level repeatable read read only', async (tx) => {
    const students = await tx`select * from ${t.students} order by roll_no`;
    const results = await tx`select * from ${t.results} order by id`;
    const admins = await tx`select * from ${t.admins} order by username`;
    return { students: [...students], results: [...results], admins: [...admins] };
  });

  const createdAt = new Date().toISOString();
  const payload = {
    format: FORMAT,
    version: VERSION,
    createdAt,
    source: { database: describeTarget(), schema },
    counts: {
      students: data.students.length,
      results: data.results.length,
      admins: data.admins.length,
    },
    tables: data,
  };

  const gz = gzipSync(Buffer.from(JSON.stringify(payload)), { level: 9 });
  const stamp = createdAt.replace(/:/g, '-').replace(/\.\d+Z$/, 'Z');
  const name = `vimst-db-${stamp}`;
  const file = path.join(outDir, plain ? `${name}.json.gz` : `${name}.json.gz.enc`);

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(file, plain ? gz : encrypt(gz, pass));

  const c = payload.counts;
  console.log(
    `Backed up ${c.students} students, ${c.results} results, ${c.admins} admins ` +
      `from ${payload.source.database} (${schema}).`
  );
  console.log(`Wrote ${file} (${fs.statSync(file).size} bytes${plain ? ', NOT encrypted' : ', encrypted'}).`);

  // Lets the GitHub workflow name the artifact after the backup.
  if (process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `name=${name}\nfile=${file}\n`);
  }
} catch (error) {
  console.error('\nBackup failed:', error.message);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
