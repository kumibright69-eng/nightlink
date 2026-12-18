import { actor, db, getMember, isUuid } from "@/lib/nightlink-server";
import { photoStore } from "@/lib/nightlink-photos";

export async function GET(_request: Request, { params }: { params: { key: string } }) {
  const identity = await actor();
  if (!identity || !isUuid(params.key)) return new Response(null, { status: 404 });
  const member = await getMember(identity);
  if (member.access === "unpaid" || member.suspended) return new Response(null, { status: 404 });
  const [allowed] = await db().sql`
    SELECT 1 FROM nl_profiles p JOIN nl_members owner ON owner.id=p.member_id
    JOIN nl_profiles viewer ON viewer.member_id=${member.id}
    WHERE p.avatar_key=${params.key} AND NOT owner.suspended AND owner.access<>'unpaid'
      AND NOT EXISTS (SELECT 1 FROM nl_blocks b WHERE (b.blocker_id,b.blocked_id) IN ((viewer.member_id,p.member_id),(p.member_id,viewer.member_id)))
      AND (p.member_id=viewer.member_id OR (NOT p.is_private AND p.city=viewer.city) OR EXISTS (
        SELECT 1 FROM nl_matches WHERE user_one=LEAST(viewer.member_id,p.member_id) AND user_two=GREATEST(viewer.member_id,p.member_id)))`;
  if (!allowed) return new Response(null, { status: 404 });
  const blob = await photoStore().getWithMetadata(params.key, { type: "arrayBuffer" });
  if (!blob || !["image/jpeg", "image/png", "image/webp"].includes(String(blob.metadata.type))) return new Response(null, { status: 404 });
  return new Response(blob.data, { headers: { "Content-Type": String(blob.metadata.type), "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}
