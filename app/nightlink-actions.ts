"use server";

import { redirect } from "next/navigation";
import { notFound } from "next/navigation";
import { z } from "zod";
import { CITIES, REPORT_REASONS } from "@/lib/constants";
import { db, getMember, isUuid, requireAccess, requireActor, requireAdmin, requireProfile, transaction } from "@/lib/nightlink-server";

function field(form: FormData, key: string) {
  const value = form.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export async function submitPayment(form: FormData) {
  const member = await getMember(await requireActor());
  if (member.suspended || member.access !== "unpaid") redirect("/account");
  const reference = field(form, "reference").toUpperCase().replace(/[\s-]/g, "");
  if (!/^[A-Z0-9]{6,40}$/.test(reference)) redirect("/account?error=reference");
  const rows = await db().sql`
    INSERT INTO nl_payments (member_id, reference)
    SELECT id, ${reference} FROM nl_members WHERE id = ${member.id} AND access = 'unpaid' AND NOT suspended
    ON CONFLICT DO NOTHING RETURNING id`;
  redirect(rows.length ? "/account?notice=payment-submitted" : "/account?error=payment-unavailable");
}

export async function reviewPayment(form: FormData) {
  const admin = await requireAdmin();
  const id = field(form, "id");
  const status = field(form, "status");
  if (!isUuid(id) || !["approved", "rejected"].includes(status)) notFound();
  const [result] = await db().sql<{ reviewed: number }>`
    WITH review AS (
      UPDATE nl_payments SET status = ${status}, reviewed_by = ${admin.id}, reviewed_at = now()
      WHERE id = ${id} AND status = 'pending' AND member_id <> ${admin.id} RETURNING member_id
    ), activated AS (
      UPDATE nl_members SET access = 'paid' WHERE id IN (SELECT member_id FROM review) AND ${status} = 'approved' AND access = 'unpaid'
    ) SELECT count(*)::int AS reviewed FROM review`;
  redirect(result.reviewed ? "/admin?notice=payment-reviewed" : "/admin?error=payment-unavailable");
}

const profileSchema = z.object({
  username: z.string().min(3).max(28).regex(/^[a-z0-9_]+$/i),
  age: z.coerce.number().int().min(18).max(120), city: z.enum(CITIES), bio: z.string().max(500)
});

export async function saveProfile(form: FormData) {
  const member = await requireAccess();
  const parsed = profileSchema.safeParse({ username: field(form, "username"), age: field(form, "age"), city: field(form, "city"), bio: field(form, "bio") });
  if (!parsed.success) redirect("/onboarding?error=profile");
  const { username, age, city, bio } = parsed.data;
  try {
    await db().sql`
      INSERT INTO nl_profiles (member_id, username, age, city, bio, is_private)
      VALUES (${member.id}, ${username}, ${age}, ${city}, ${bio}, ${field(form, "private") === "on"})
      ON CONFLICT (member_id) DO UPDATE SET username = excluded.username, age = excluded.age,
        city = excluded.city, bio = excluded.bio, is_private = excluded.is_private`;
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "23505") redirect("/onboarding?error=username");
    throw error;
  }
  redirect("/discover?notice=profile-saved");
}

export async function interact(form: FormData) {
  const { member, profile } = await requireProfile();
  const target = field(form, "target").toLowerCase();
  const action = field(form, "action");
  if (!isUuid(target) || target === member.id || !["like", "block", "report"].includes(action)) notFound();
  const reason = field(form, "reason");
  const notes = field(form, "notes");
  if (action === "report" && (!REPORT_REASONS.some(option => option === reason) || notes.length > 500)) redirect("/discover?error=report");
  const [first, second] = [member.id, target].sort();
  const result = await transaction(async query => {
    await query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`${first}:${second}`]);
    const { rows: [other] } = await query(`SELECT p.city, m.access, m.suspended FROM nl_profiles p JOIN nl_members m ON m.id = p.member_id WHERE p.member_id = $1`, [target]);
    if (!other) return "unavailable";
    if (action === "block") {
      await query("INSERT INTO nl_blocks (blocker_id,blocked_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [member.id, target]);
      await query("DELETE FROM nl_likes WHERE (sender_id,receiver_id) IN (($1,$2),($2,$1))", [member.id,target]);
      return "blocked";
    }
    if (action === "report") {
      await query(`INSERT INTO nl_reports (reporter_id,reported_id,reason,notes)
        SELECT $1,$2,$3,$4 WHERE NOT EXISTS (SELECT 1 FROM nl_reports WHERE reporter_id=$1 AND reported_id=$2 AND status IN ('open','reviewing'))`, [member.id,target,reason,notes]);
      return "reported";
    }
    if (other.suspended || other.access === "unpaid" || other.city !== profile.city) return "unavailable";
    const { rows: [blocked] } = await query("SELECT 1 FROM nl_blocks WHERE (blocker_id,blocked_id) IN (($1,$2),($2,$1))", [member.id,target]);
    if (blocked) return "unavailable";
    await query("INSERT INTO nl_likes (sender_id,receiver_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [member.id,target]);
    const { rows: [match] } = await query(`INSERT INTO nl_matches (user_one,user_two)
      SELECT $1,$2 WHERE EXISTS (SELECT 1 FROM nl_likes WHERE sender_id=$3 AND receiver_id=$4)
      ON CONFLICT DO NOTHING RETURNING id`, [first,second,target,member.id]);
    return match ? "matched" : "liked";
  });
  if (result === "matched") redirect("/matches?notice=matched");
  if (action !== "like" && field(form, "from") === "chat") redirect(`/matches?${result === "unavailable" ? "error" : "notice"}=${result}`);
  redirect(`/discover?${result === "unavailable" ? "error" : "notice"}=${result}`);
}

export async function sendMessage(form: FormData) {
  const { member } = await requireProfile();
  const match = field(form, "match");
  if (!isUuid(match)) notFound();
  const content = field(form, "content");
  if (!content || content.length > 1000) redirect(`/chat/${match}?error=message`);
  const rows = await db().sql`
    INSERT INTO nl_messages (match_id, sender_id, content)
    SELECT m.id, ${member.id}, ${content} FROM nl_matches m
    JOIN nl_members other ON other.id = CASE WHEN m.user_one = ${member.id} THEN m.user_two ELSE m.user_one END
    WHERE m.id = ${match} AND ${member.id} IN (m.user_one,m.user_two) AND NOT other.suspended AND other.access <> 'unpaid'
    AND NOT EXISTS (SELECT 1 FROM nl_blocks b WHERE (b.blocker_id,b.blocked_id) IN ((m.user_one,m.user_two),(m.user_two,m.user_one))) RETURNING id`;
  if (!rows.length) notFound();
  redirect(`/chat/${match}`);
}

export async function moderate(form: FormData) {
  const admin = await requireAdmin();
  const target = field(form, "target");
  const action = field(form, "action");
  if (!isUuid(target) || target === admin.id) notFound();
  const { sql } = db();
  if (["reviewing", "resolved", "dismissed"].includes(action)) {
    await sql`UPDATE nl_reports SET status = ${action}, reviewed_by = ${admin.id} WHERE id = ${target}`;
  } else if (["suspend", "restore"].includes(action)) {
    await sql`UPDATE nl_members SET suspended = ${action === "suspend"} WHERE id = ${target}`;
  } else notFound();
  redirect("/admin?notice=moderated");
}
