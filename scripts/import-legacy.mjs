import pg from "pg";

const sourceUrl = process.env.LEGACY_DATABASE_URL;
const targetUrl = process.env.NETLIFY_DB_URL;
const checking = process.argv.includes("--check");

if (!sourceUrl || !targetUrl || new URL(sourceUrl).hostname === new URL(targetUrl).hostname) {
  console.error("Provide separate legacy and Netlify database connections through the environment.");
  process.exit(1);
}

const source = new pg.Client({ connectionString: sourceUrl });
const target = new pg.Client({ connectionString: targetUrl });
const tables = [
  { name: "nl_members", key: "id", columns: "id uuid, email text, access text, suspended boolean, created_at timestamptz", query: `
    SELECT u.id, lower(trim(u.email)) AS email, 'legacy' AS access,
           NOT coalesce(p.is_active,true) AS suspended, coalesce(u.created_at,now()) AS created_at
    FROM auth.users u LEFT JOIN public.profiles p ON p.id=u.id WHERE u.email IS NOT NULL AND trim(u.email)<>''` },
  { name: "nl_profiles", key: "member_id", columns: "member_id uuid, username text, age int, city text, bio text, is_private boolean, legacy_avatar_url text, created_at timestamptz", query: `
    SELECT p.id AS member_id,p.username,p.age,p.city,coalesce(p.bio,'') AS bio,
           coalesce(p.is_private,true) AS is_private,p.avatar_url AS legacy_avatar_url,coalesce(p.created_at,now()) AS created_at
    FROM public.profiles p` },
  { name: "nl_likes", key: "sender_id,receiver_id", columns: "sender_id uuid, receiver_id uuid, created_at timestamptz", query: `
    SELECT sender_id,receiver_id,coalesce(created_at,now()) AS created_at FROM public.likes` },
  { name: "nl_matches", key: "id", columns: "id uuid, user_one uuid, user_two uuid, created_at timestamptz", query: `
    SELECT id,least(user_one,user_two) AS user_one,greatest(user_one,user_two) AS user_two,coalesce(created_at,now()) AS created_at FROM public.matches` },
  { name: "nl_messages", key: "id", columns: "id uuid, match_id uuid, sender_id uuid, content text, created_at timestamptz", query: `
    SELECT id,match_id,sender_id,content,coalesce(created_at,now()) AS created_at FROM public.messages` },
  { name: "nl_blocks", key: "blocker_id,blocked_id", columns: "blocker_id uuid, blocked_id uuid, created_at timestamptz", query: `
    SELECT blocker_id,blocked_user_id AS blocked_id,coalesce(created_at,now()) AS created_at FROM public.blocks` },
  { name: "nl_reports", key: "id", columns: "id uuid, reporter_id uuid, reported_id uuid, reason text, notes text, status text, reviewed_by uuid, created_at timestamptz", query: `
    SELECT id,reporter_id,reported_user_id AS reported_id,reason,coalesce(notes,'') AS notes,status,moderator_id AS reviewed_by,
           coalesce(created_at,now()) AS created_at FROM public.reports` }
];

let stage = "connect";
try {
  await source.connect();
  await target.connect();
  await source.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  await target.query("BEGIN");
  await target.query("SELECT pg_advisory_xact_lock(hashtext('nightlink_legacy_import'))");
  const counts = {};
  for (const table of tables) {
    stage = table.name;
    const { rows } = await source.query(table.query);
    const names = table.columns.split(", ").map(column => column.split(" ")[0]).join(", ");
    let inserted = 0;
    for (let offset = 0; offset < rows.length; offset += 250) {
      const batch = rows.slice(offset, offset + 250);
      const result = await target.query(`INSERT INTO ${table.name} (${names}) SELECT ${names}
        FROM jsonb_to_recordset($1::jsonb) AS imported(${table.columns}) ON CONFLICT (${table.key}) DO NOTHING`, [JSON.stringify(batch)]);
      inserted += result.rowCount;
    }
    counts[table.name] = { source: rows.length, inserted };
  }
  stage = "cutover marker";
  await target.query("INSERT INTO nl_cutover (name) VALUES ('legacy-import') ON CONFLICT DO NOTHING");
  await source.query("ROLLBACK");
  await target.query(checking ? "ROLLBACK" : "COMMIT");
  console.log(checking ? "Import check complete. Destination changes rolled back." : "Import committed.", counts);
} catch (error) {
  await target.query("ROLLBACK").catch(() => undefined);
  console.error(`Import stopped at ${stage}. Destination changes were not applied. Error: ${/^[0-9A-Z]{5}$/.test(error.code ?? "") ? error.code : "connection or configuration failure"}`);
  process.exitCode = 1;
} finally {
  await Promise.allSettled([source.end(), target.end()]);
}
