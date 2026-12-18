import { randomUUID } from "node:crypto";
import { verifyRequestOrigin } from "@netlify/identity";
import { NextResponse } from "next/server";
import { db, requireProfile } from "@/lib/nightlink-server";
import { photoStore } from "@/lib/nightlink-photos";

function photoType(bytes: Buffer) {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (bytes.length >= 4 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "image/jpeg";
  if (bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

export async function POST(request: Request) {
  try { verifyRequestOrigin(request); } catch { return new Response("Forbidden", { status: 403 }); }
  const { member, profile } = await requireProfile();
  function back(status: string) { return NextResponse.redirect(new URL(`/settings?${status}`, request.url), 303); }
  if (Number(request.headers.get("content-length")) > 3_200_000) return back("error=photo");
  const form = await request.formData();
  const file = form.get("photo");
  if (!(file instanceof File) || !file.size || file.size > 3_000_000) return back("error=photo");
  const bytes = await file.arrayBuffer();
  const type = photoType(Buffer.from(bytes));
  if (!type) return back("error=photo");
  const key = randomUUID();
  const store = photoStore();
  await store.set(key, bytes, { metadata: { type } });
  try {
    await db().sql`UPDATE nl_profiles SET avatar_key = ${key}, legacy_avatar_url = NULL WHERE member_id = ${member.id}`;
  } catch (error) {
    await store.delete(key).catch(() => undefined);
    throw error;
  }
  if (profile.avatar_key) await store.delete(profile.avatar_key).catch(() => undefined);
  return back("notice=photo-saved");
}
