import postgres from 'postgres';
import fs from 'node:fs';
import path from 'node:path';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';

/** Shared by db-backup.mjs and db-restore.mjs. */

/* .env.local is not loaded automatically outside Next, so parse it here. */
export function loadEnv() {
  for (const file of ['.env.local', '.env']) {
    const p = path.resolve(file);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      const [, key, rawValue] = m;
      if (process.env[key]) continue;
      process.env[key] = rawValue.trim().replace(/^["']|["']$/g, '');
    }
  }
}

export const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 ? process.argv[i + 1] : undefined;
};
export const flag = (name) => process.argv.includes(`--${name}`);

export function fail(message) {
  console.error(`\n${message}\n`);
  process.exit(1);
}

export function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) fail('DATABASE_URL is not set. Add it to .env.local or the environment.');
  return postgres(url, {
    max: 1,
    prepare: false,
    ssl: 'require',
    connect_timeout: 30,
    onnotice: () => {},
  });
}

/** Host only, never the credentials, for messages and the backup header. */
export function describeTarget() {
  try {
    const u = new URL(process.env.DATABASE_URL);
    return `${u.hostname}${u.pathname}`;
  } catch {
    return '(unparseable DATABASE_URL)';
  }
}

export function schemaName(value) {
  const schema = value ?? process.env.DATABASE_SCHEMA ?? 'public';
  if (!/^[a-z_][a-z0-9_]*$/.test(schema)) fail(`Not a plain schema name: "${schema}".`);
  return schema;
}

export function tables(sql, schema) {
  return {
    students: sql`${sql(schema)}.students`,
    results: sql`${sql(schema)}.results`,
    admins: sql`${sql(schema)}.admins`,
  };
}

/** Same tables as ensureSchema() in src/lib/db.ts. Safe to run repeatedly. */
export async function createSchema(sql, schema) {
  const t = tables(sql, schema);
  if (schema !== 'public') await sql`create schema if not exists ${sql(schema)}`;

  await sql`
    create table if not exists ${t.students} (
      roll_no      text primary key,
      name         text not null,
      father_name  text not null default '',
      dob          text not null,
      batch        text not null default '',
      class_name   text not null default '',
      branch       text not null default '',
      course_slug  text,
      created_at   timestamptz not null default now(),
      updated_at   timestamptz not null default now()
    )
  `;
  await sql`
    create table if not exists ${t.results} (
      id             bigint generated always as identity primary key,
      roll_no        text not null references ${t.students}(roll_no) on delete cascade,
      semester       text not null,
      subjects       jsonb not null default '[]'::jsonb,
      total_marks    integer not null default 0,
      obtained_marks integer not null default 0,
      percentage     numeric(5,2) not null default 0,
      final_result   text not null default 'FAIL',
      published      boolean not null default true,
      created_at     timestamptz not null default now(),
      updated_at     timestamptz not null default now(),
      unique (roll_no, semester)
    )
  `;
  await sql`
    create table if not exists ${t.admins} (
      username      text primary key,
      password_hash text not null,
      name          text not null,
      role          text not null default 'teacher',
      created_at    timestamptz not null default now(),
      last_login_at timestamptz
    )
  `;
  await sql`alter table ${t.admins} add column if not exists role text not null default 'teacher'`;
  await sql`create index if not exists students_batch_idx on ${t.students} (batch)`;
  await sql`create index if not exists students_name_idx on ${t.students} (lower(name))`;
  await sql`create index if not exists results_roll_idx on ${t.results} (roll_no)`;
  await sql`alter table ${t.students} enable row level security`;
  await sql`alter table ${t.results} enable row level security`;
  await sql`alter table ${t.admins} enable row level security`;
}

/* ------------------------------------------------------------------
   Encryption: AES-256-GCM, key derived from a passphrase with scrypt.
   File layout: MAGIC | salt (16) | iv (12) | auth tag (16) | ciphertext
   ------------------------------------------------------------------ */

const MAGIC = Buffer.from('VIMSTBK1');
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export const isEncrypted = (buf) => buf.subarray(0, MAGIC.length).equals(MAGIC);

export function passphrase() {
  const p = process.env.BACKUP_PASSPHRASE ?? '';
  if (p.length < 16) {
    fail(
      'BACKUP_PASSPHRASE is not set, or is shorter than 16 characters.\n' +
        'Backups hold student records and password hashes, so they are encrypted.\n' +
        'Put the passphrase in .env.local (or pass --plain to write an unencrypted file).'
    );
  }
  return p;
}

export function encrypt(plain, pass) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = scryptSync(pass, salt, 32, SCRYPT);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([MAGIC, salt, iv, cipher.getAuthTag(), body]);
}

export function decrypt(buf, pass) {
  let o = MAGIC.length;
  const salt = buf.subarray(o, (o += 16));
  const iv = buf.subarray(o, (o += 12));
  const tag = buf.subarray(o, (o += 16));
  const key = scryptSync(pass, salt, 32, SCRYPT);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(buf.subarray(o)), decipher.final()]);
  } catch {
    fail('Could not decrypt the backup: wrong BACKUP_PASSPHRASE, or the file is damaged.');
  }
}

export const FORMAT = 'vimst-db-backup';
export const VERSION = 1;
