import Image from "next/image";
import Link from "next/link";
import { REPORT_REASONS } from "@/lib/constants";
import { interact } from "@/app/nightlink-actions";

export type PageStatus = { searchParams?: { error?: string; notice?: string } };

const messages: Record<string, string> = {
  reference: "Enter the transaction reference from your MoMo receipt.",
  "account-conflict": "This email is already linked to another account. Contact NightLink before sending a payment.",
  "payment-unavailable": "This reference is already in use, or the account already has a payment under review.",
  "payment-submitted": "Reference submitted. Access stays locked until an admin verifies the transfer.",
  "payment-reviewed": "Payment decision saved.",
  "profile-saved": "Profile saved. You can now discover people in your city.",
  profile: "Use a valid username, age (18–120), and city. Keep your bio under 500 characters.",
  username: "That username is taken. Try a different one.",
  liked: "Like sent. You’ll match if they like you back.",
  matched: "It’s a match! You can start a conversation.",
  blocked: "Member blocked. You won’t see each other in Discover or chat.",
  reported: "Report received. The moderation team can review it in the dashboard.",
  report: "Choose a report reason and keep notes under 500 characters.",
  unavailable: "This profile is no longer available.",
  message: "Enter a message between 1 and 1,000 characters.",
  moderated: "Moderation decision saved.",
  photo: "Use a JPEG, PNG, or WebP image of up to 3 MB.",
  "photo-saved": "Profile photo saved."
};

export function Feedback({ searchParams }: PageStatus) {
  const code = searchParams?.error || searchParams?.notice;
  const message = typeof code === "string" && Object.hasOwn(messages, code) ? messages[code] : undefined;
  return message ? <p className={`feedback${searchParams?.error ? " error" : ""}`} role={searchParams?.error ? "alert" : "status"}>{message}</p> : null;
}

export function MemberNav() {
  return <nav className="member-nav" aria-label="Member tools"><Link href="/discover">Discover</Link><Link href="/matches">Matches</Link><Link href="/settings">Profile</Link><Link href="/account">Account</Link></nav>;
}

export function Avatar({ name, avatar, legacy }: { name: string; avatar?: string | null; legacy?: string | null }) {
  const source = avatar ? `/api/photo/${avatar}` : legacy && /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/avatars\//i.test(legacy) ? legacy : null;
  return source ? <Image unoptimized className="avatar" src={source} width={56} height={56} alt={`${name}’s profile photo`} /> : <span className="avatar initials" aria-hidden="true">{name.slice(0, 2).toUpperCase()}</span>;
}

export function SafetyActions({ target, from }: { target: string; from?: "chat" }) {
  return <details className="safety"><summary>Safety options</summary>
    <form action={interact} className="stack">
      <input type="hidden" name="target" value={target} /><input type="hidden" name="from" value={from || "discover"} />
      <button className="btn" name="action" value="block">Block member</button>
    </form>
    <form action={interact} className="stack">
      <input type="hidden" name="target" value={target} /><input type="hidden" name="from" value={from || "discover"} />
      <label>Report reason<select className="select" name="reason">{REPORT_REASONS.map(reason => <option key={reason}>{reason}</option>)}</select></label>
      <label>Details (optional)<textarea className="textarea" name="notes" maxLength={500} rows={2} /></label>
      <button className="btn" name="action" value="report">Submit report</button>
    </form>
  </details>;
}
