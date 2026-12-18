import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import readline from 'node:readline/promises';
import {
  FORMAT,
  VERSION,
  arg,
  connect,
  createSchema,
  decrypt,
  describeTarget,
  fail,
  flag,
  isEncrypted,
  loadEnv,
  passphrase,
  schemaName,
  tables,
} from './db-shared.mjs';

/**
 * Loads a backup made by db-backup.mjs into the database in DATABASE_URL.
 *
 *   npm run db:restore -- <file> --dry-run   check the file and passphrase, change nothing
 *   npm run db:restore -- <file>             add or update every row in the backup
 *   npm run db:restore -- <file> --replace   empty the tables first, so they match the backup exactly
 *   npm run db:restore -- <file> --schema x  restore into another schema (for a trial run)
 *
 * Creates the tables if they are missing, so it also rebuilds a brand-new
 * Supabase project. Everything happens in one transaction: a restore either
 * completes or leaves the database as it was. Asks before writing unless --yes.
 */

loadEnv();

const file = process.argv[2];
if (!file || file.startsWith('--')) fail('Usage: npm run db:restore -- <backup file> [--dry-run] [--replace] [--yes]');
if (!fs.existsSync(file)) fail(`No such file: ${file}`);

let buf = fs.readFileSync(file);
if (isEncrypted(buf)) buf = decrypt(buf, passphrase());
if (buf[0] === 0x1f && buf[1] === 0x8b) buf = gunzipSync(buf);

let backup;
try {
  backup = JSON.parse(buf.toString('utf8'));
} catch {
  fail('The file is not a database backup.');
}
if (backup.format !== FORMAT || backup.version !== VERSION) {
  fail(`Unsupported backup: format "${backup.format}", version ${backup.version}.`);
}

const { students, results, admins } = backup.tables;
console.log(
  `Backup from ${backup.createdAt} (${backup.source.database}, ${backup.source.schema}): ` +
    `${students.length} students, ${results.length} results, ${admins.length} admins.`
);

if (flag('dry-run')) {
  console.log('Dry run: the file decrypts and reads correctly. Nothing was written.');
  process.exit(0);
}

const schema = schemaName(arg('schema'));
const replace = flag('replace');

if (!flag('yes')) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(
    `\nRestore into ${describeTarget()} (schema "${schema}")?` +
      (replace ? '\nEverything currently in students, results and admins is DELETED first.' : '') +
      ' (y/N) '
  );
  rl.close();
  if (answer.trim().toLowerCase() !== 'y') {
    console.log('Nothing was changed.');
    process.exit(0);
  }
}

const CHUNK = 500;
const chunks = (rows) => {
  const out = [];
  for (let i = 0; i < rows.length; i += CHUNK) out.push(rows.slice(i, i + CHUNK));
  return out;
};

const sql = connect();

try {
  await sql.begin(async (tx) => {
    await createSchema(tx, schema);
    const t = tables(tx, schema);

    if (replace) await tx`truncate ${t.results}, ${t.students}, ${t.admins}`;

    // jsonb_populate_recordset turns each JSON row back into the table's own
    // column types: timestamps, numeric, jsonb and the bigint id included.
    for (const rows of chunks(students)) {
      await tx`
        insert into ${t.students}
          (roll_no, name, father_name, dob, batch, class_name, branch, course_slug, created_at, updated_at)
        select roll_no, name, father_name, dob, batch, class_name, branch, course_slug, created_at, updated_at
        from jsonb_populate_recordset(null::${t.students}, ${tx.json(rows)}::jsonb)
        on conflict (roll_no) do update set
          name = excluded.name, father_name = excluded.father_name, dob = excluded.dob,
          batch = excluded.batch, class_name = excluded.class_name, branch = excluded.branch,
          course_slug = excluded.course_slug, created_at = excluded.created_at,
          updated_at = excluded.updated_at
      `;
    }

    // Result ids are kept, so anything that refers to a result by id still works.
    for (const rows of chunks(results)) {
      await tx`
        insert into ${t.results}
          (id, roll_no, semester, subjects, total_marks, obtained_marks, percentage,
           final_result, published, created_at, updated_at)
        overriding system value
        select id, roll_no, semester, subjects, total_marks, obtained_marks, percentage,
               final_result, published, created_at, updated_at
        from jsonb_populate_recordset(null::${t.results}, ${tx.json(rows)}::jsonb)
        on conflict (roll_no, semester) do update set
          subjects = excluded.subjects, total_marks = excluded.total_marks,
          obtained_marks = excluded.obtained_marks, percentage = excluded.percentage,
          final_result = excluded.final_result, published = excluded.published,
          created_at = excluded.created_at, updated_at = excluded.updated_at
      `;
    }

    for (const rows of chunks(admins)) {
      await tx`
        insert into ${t.admins} (username, password_hash, name, role, created_at, last_login_at)
        select username, password_hash, name, role, created_at, last_login_at
        from jsonb_populate_recordset(null::${t.admins}, ${tx.json(rows)}::jsonb)
        on conflict (username) do update set
          password_hash = excluded.password_hash, name = excluded.name, role = excluded.role,
          created_at = excluded.created_at, last_login_at = excluded.last_login_at
      `;
    }

    // Ids were inserted explicitly, so move the identity past the highest one.
    await tx`
      select setval(
        pg_get_serial_sequence(${`${schema}.results`}, 'id'),
        greatest((select max(id) from ${t.results}), 1),
        (select count(*) > 0 from ${t.results})
      )
    `;
  });

  const t = tables(sql, schema);
  const [c] = await sql`
    select (select count(*)::int from ${t.students}) as students,
           (select count(*)::int from ${t.results}) as results,
           (select count(*)::int from ${t.admins}) as admins
  `;
  console.log(
    `Restored. "${schema}" now holds ${c.students} students, ${c.results} results, ${c.admins} admins.`
  );
} catch (error) {
  console.error('\nRestore failed, and nothing was changed:', error.message);
  if (/results_pkey/.test(error.message)) {
    console.error('A result id in the backup is taken by a different result. Re-run with --replace.');
  }
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
