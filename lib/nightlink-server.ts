import { getDatabase } from "@netlify/database";
import { getUser } from "@netlify/identity";
import { unstable_noStore as noStore } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isProductionDeploy } from "./nightlink-runtime";

export type Member = { id: string; access: "unpaid" | "paid" | "legacy"; suspended: boolean };
export type Profile = { member_id: string; username: string; age: number; city: string; bio: string; is_private: boolean; avatar_key: string | null; legacy_avatar_url: string | null };
export type Conversation = { id: string; user_one: string; user_two: string; other_id: string; username: string };

export function db() {
  return getDatabase();
}

export async function actor() {
  noStore();
  const user = await getUser();
  if (user?.id && user.email && user.confirmedAt) {
    return { identityId: user.id, email: user.email.trim().toLowerCase(), admin: user.roles?.includes("admin") === true };
  }

  const token = cookies().get("nf_jwt")?.value;
  if (!token) return null;
  try {
    const identity = new URL("/.netlify/identity/user", process.env.URL || "https://nightlink.network");
    const response = await fetch(identity, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const account = await response.json();
    if (typeof account?.id !== "string" || !account.id || typeof account.email !== "string" || !account.email.trim() || typeof account.confirmed_at !== "string" || !account.confirmed_at) return null;
    const roles = account.app_metadata?.roles;
    return { identityId: account.id, email: account.email.trim().toLowerCase(), admin: Array.isArray(roles) && roles.includes("admin") };
  } catch {
    return null;
  }
}

export async function requireActor() {
  const identity = await actor();
  if (!identity) redirect("/login");
  return identity;
}

export async function membershipReady() {
  if (!isProductionDeploy()) return true;
  const [ready] = await db().sql`SELECT 1 FROM nl_cutover WHERE name = 'legacy-import'`;
  return Boolean(ready);
}

export async function getMember(identity: NonNullable<Awaited<ReturnType<typeof actor>>>) {
  if (!(await membershipReady())) redirect("/account");
  const { sql } = db();
  const [existing] = await sql<Member>`SELECT id, access, suspended FROM nl_members WHERE identity_id = ${identity.identityId}`;
  if (existing) return existing;
  const [member] = await sql<Member>`
    INSERT INTO nl_members (identity_id, email) VALUES (${identity.identityId}, ${identity.email})
    ON CONFLICT (email) DO UPDATE SET identity_id = excluded.identity_id
    WHERE nl_members.identity_id IS NULL OR nl_members.identity_id = excluded.identity_id
    RETURNING id, access, suspended`;
  if (!member) redirect("/account?error=account-conflict");
  return member;
}

export async function requireAdmin() {
  const identity = await requireActor();
  if (!identity.admin) redirect("/account");
  const member = await getMember(identity);
  if (member.suspended) redirect("/account");
  return member;
}

export async function requireAccess() {
  const identity = await requireActor();
  const member = await getMember(identity);
  if (member.suspended || member.access === "unpaid") redirect("/account");
  return member;
}

export async function profileFor(memberId: string) {
  const [profile] = await db().sql<Profile>`SELECT * FROM nl_profiles WHERE member_id = ${memberId}`;
  return profile;
}

export async function requireProfile() {
  const member = await requireAccess();
  const profile = await profileFor(member.id);
  if (!profile) redirect("/onboarding");
  return { member, profile };
}

export function isUuid(value: string) {
  return /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
}

export async function conversationFor(memberId: string, matchId: string) {
  if (!isUuid(matchId)) return null;
  const [conversation] = await db().sql<Conversation>`
    SELECT m.id, m.user_one, m.user_two, p.member_id AS other_id, p.username
    FROM nl_matches m JOIN nl_profiles p ON p.member_id = CASE WHEN m.user_one = ${memberId} THEN m.user_two ELSE m.user_one END
    JOIN nl_members other ON other.id = p.member_id
    WHERE m.id = ${matchId} AND ${memberId} IN (m.user_one, m.user_two)
      AND NOT other.suspended AND other.access <> 'unpaid'
      AND NOT EXISTS (SELECT 1 FROM nl_blocks b WHERE (b.blocker_id, b.blocked_id) IN ((m.user_one,m.user_two),(m.user_two,m.user_one)))`;
  return conversation;
}

export async function transaction<T>(work: (query: (text: string, values?: string[]) => Promise<{ rows: Record<string, unknown>[] }>) => Promise<T>) {
  const client = await db().pool.connect();
  try {
    await client.query("BEGIN");
    const result = await work((text, values) => client.query(text, values));
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
