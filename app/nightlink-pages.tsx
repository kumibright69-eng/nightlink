import Link from "next/link";
import { notFound } from "next/navigation";
import { CITIES } from "@/lib/constants";
import { JOIN_FEE, JOIN_LINE } from "@/lib/nightlink";
import { conversationFor, db, getMember, membershipReady, profileFor, requireAccess, requireActor, requireAdmin, requireProfile, type Profile } from "@/lib/nightlink-server";
import { isProductionDeploy } from "@/lib/nightlink-runtime";
import { interact, moderate, reviewPayment, saveProfile, sendMessage, submitPayment } from "@/app/nightlink-actions";
import { SignOut } from "@/components/nightlink-auth";
import { Avatar, Feedback, MemberNav, SafetyActions, type PageStatus } from "@/components/nightlink-ui";
import { ConversationRefresh } from "@/components/conversation-refresh";

export async function AccountPage({ searchParams }: PageStatus) {
  const identity = await requireActor();
  if (searchParams?.error === "account-conflict") return <main className="container-page narrow"><Feedback searchParams={searchParams} /><SignOut /></main>;
  if (!(await membershipReady())) return <main className="container-page narrow"><h1>Membership opens soon</h1><p className="muted">We’re preparing existing accounts for the move. Please don’t send a payment yet.</p><div className="row"><SignOut /></div></main>;
  const member = await getMember(identity);
  const [payment] = await db().sql<{ status: string }>`SELECT status FROM nl_payments WHERE member_id = ${member.id} ORDER BY created_at DESC LIMIT 1`;
  const profile = await profileFor(member.id);
  const active = member.access !== "unpaid";
  return <main className="container-page narrow">
    <p className="eyebrow">Member account</p><h1>Your membership</h1><p className="muted">{identity.email}</p>
    <Feedback searchParams={searchParams} />
    {member.suspended ? <section className="panel stack"><h2>Access paused</h2><p>This account has been suspended. Do not send a payment.</p></section> : active ? <section className="panel stack">
      <span className="badge">Membership active</span><h2>{profile ? `Welcome, ${profile.username}.` : "You’re ready to set up your profile."}</h2>
      <p className="muted">{member.access === "legacy" ? "Your existing membership is active. No signup payment is due." : "Your one-time payment has been approved."}</p>
      <Link className="btn btn-primary" href={profile ? "/discover" : "/onboarding"}>{profile ? "Open Discover" : "Create profile"}</Link>
    </section> : payment?.status === "pending" ? <section className="panel stack"><span className="badge">Awaiting review</span><h2>Payment under review</h2><p>We’ve received your reference. Don’t send another transfer. Check this page for the decision.</p></section> : <section className="panel stack">
      <span className="eyebrow">One-time activation</span><h2>Activate your membership</h2>
      {payment?.status === "rejected" && <p className="feedback error">The last reference could not be verified. Contact NightLink with your receipt before paying again.</p>}
      {isProductionDeploy() ? <><div className="payment-callout"><span className="muted">Send once via Mobile Money</span><strong>{JOIN_FEE}</strong><span className="momo-number">{JOIN_LINE}</span></div>
      <p>Check the recipient in your wallet before sending. Keep your receipt and enter the transaction reference below. Never share your MoMo PIN or verification code.</p></> : <p className="feedback">Test mode. Don’t send any money. Enter a unique test reference to try the review flow.</p>}
      <form className="stack" action={submitPayment}><label>MoMo transaction reference<input className="input" name="reference" autoComplete="off" minLength={6} maxLength={60} required /></label><button className="btn btn-primary">Submit for manual review</button></form>
    </section>}
    <div className="row">{identity.admin && !member.suspended && <Link className="btn" href="/admin">Admin dashboard</Link>}<SignOut /></div>
  </main>;
}

export async function ProfilePage({ searchParams }: PageStatus) {
  const member = await requireAccess();
  const profile = await profileFor(member.id);
  return <main className="container-page narrow"><MemberNav /><p className="eyebrow">Your profile</p><h1>{profile ? "Edit your profile" : "Introduce yourself"}</h1>
    <p className="muted">Your username, age, and city show in Discover. Private mode hides your bio and photo until you match.</p><Feedback searchParams={searchParams} />
    <form action={saveProfile} className="panel stack">
      <label>Username<input className="input" name="username" defaultValue={profile?.username} pattern="[A-Za-z0-9_]{3,28}" minLength={3} maxLength={28} required /></label>
      <label>Age<input className="input" type="number" name="age" defaultValue={profile?.age} min={18} max={120} required /></label>
      <label>City<select className="select" name="city" defaultValue={profile?.city || "Accra"}>{CITIES.map(city => <option key={city}>{city}</option>)}</select></label>
      <label>About you<textarea className="textarea" name="bio" defaultValue={profile?.bio} maxLength={500} rows={4} /></label>
      <label className="check"><input type="checkbox" name="private" defaultChecked={profile?.is_private ?? true} /> Keep my bio and photo private until we match</label>
      <button className="btn btn-primary">Save profile</button>
    </form>
    {profile && <form action="/api/photo" method="post" encType="multipart/form-data" className="panel stack">
      <div className="row"><Avatar name={profile.username} avatar={profile.avatar_key} legacy={profile.legacy_avatar_url} /><h2>Profile photo</h2></div>
      <label>Choose a photo<input className="input" name="photo" type="file" accept="image/jpeg,image/png,image/webp" required /></label>
      <p className="small muted">JPEG, PNG, or WebP, up to 3 MB.</p><button className="btn">Upload photo</button>
    </form>}
  </main>;
}

export async function DiscoverPage({ searchParams }: PageStatus) {
  const { member, profile } = await requireProfile();
  const profiles = await db().sql<Profile & { liked: boolean; matched: boolean }>`
    SELECT p.member_id, p.username, p.age, p.city, p.is_private,
      CASE WHEN NOT p.is_private THEN p.bio END AS bio,
      CASE WHEN NOT p.is_private THEN p.avatar_key END AS avatar_key,
      CASE WHEN NOT p.is_private THEN p.legacy_avatar_url END AS legacy_avatar_url,
      EXISTS (SELECT 1 FROM nl_likes WHERE sender_id = ${member.id} AND receiver_id = p.member_id) AS liked,
      EXISTS (SELECT 1 FROM nl_matches WHERE user_one = LEAST(${member.id}::uuid,p.member_id) AND user_two = GREATEST(${member.id}::uuid,p.member_id)) AS matched
    FROM nl_profiles p JOIN nl_members m ON m.id = p.member_id
    WHERE p.member_id <> ${member.id} AND p.city = ${profile.city} AND m.access <> 'unpaid' AND NOT m.suspended
      AND NOT EXISTS (SELECT 1 FROM nl_blocks b WHERE (b.blocker_id,b.blocked_id) IN ((${member.id},p.member_id),(p.member_id,${member.id})))
    ORDER BY liked, p.created_at DESC LIMIT 60`;
  return <main className="container-page"><MemberNav /><p className="eyebrow">Same city, new beginnings</p><h1>Discover {profile.city}</h1><p className="muted">Send a like. If the feeling’s mutual, you’ll find each other in Matches.</p><Feedback searchParams={searchParams} />
    {profiles.length ? <div className="profile-grid">{profiles.map(person => <article key={person.member_id} className="panel stack">
      <div className="row"><Avatar name={person.username} avatar={person.avatar_key} legacy={person.legacy_avatar_url} /><div><h2>{person.username}, {person.age}</h2><p className="muted small">{person.city}</p></div></div>
      <p>{person.is_private ? "Private profile. Match to see more." : person.bio || "No bio yet."}</p>
      {person.matched ? <Link className="btn" href="/matches">See matches</Link> : person.liked ? <span className="badge">Like sent</span> : <form action={interact}><input type="hidden" name="target" value={person.member_id} /><button name="action" value="like" className="btn btn-primary">Send a like</button></form>}
      <SafetyActions target={person.member_id} />
    </article>)}</div> : <section className="panel stack"><h2>It’s quiet in {profile.city} right now.</h2><p className="muted">No other available profiles in your city yet. Check back as more people join.</p></section>}
  </main>;
}

export async function MatchesPage({ searchParams }: PageStatus) {
  const { member } = await requireProfile();
  const matches = await db().sql<{ id: string; username: string; city: string; avatar_key: string | null; legacy_avatar_url: string | null }>`
    SELECT m.id, p.username, p.city, p.avatar_key, p.legacy_avatar_url FROM nl_matches m
    JOIN nl_profiles p ON p.member_id = CASE WHEN m.user_one = ${member.id} THEN m.user_two ELSE m.user_one END
    JOIN nl_members other ON other.id = p.member_id
    WHERE ${member.id} IN (m.user_one, m.user_two) AND other.access <> 'unpaid' AND NOT other.suspended
      AND NOT EXISTS (SELECT 1 FROM nl_blocks b WHERE (b.blocker_id,b.blocked_id) IN ((m.user_one,m.user_two),(m.user_two,m.user_one)))
    ORDER BY m.created_at DESC LIMIT 100`;
  return <main className="container-page"><MemberNav /><p className="eyebrow">The feeling is mutual</p><h1>Your matches</h1><Feedback searchParams={searchParams} />
    {matches.length ? <div className="profile-grid">{matches.map(match => <Link className="panel row match-card" key={match.id} href={`/chat/${match.id}`}><Avatar name={match.username} avatar={match.avatar_key} legacy={match.legacy_avatar_url} /><div><h2>{match.username}</h2><p className="muted small">{match.city} · Open conversation</p></div></Link>)}</div> : <section className="panel stack"><h2>No matches yet.</h2><p>When someone you like likes you back, you can start chatting here.</p><Link className="btn" href="/discover">Back to Discover</Link></section>}
  </main>;
}

export async function ChatPage({ params, searchParams }: PageStatus & { params: { matchId: string } }) {
  const { member } = await requireProfile();
  const match = await conversationFor(member.id, params.matchId);
  if (!match) notFound();
  const messages = await db().sql<{ id: string; sender_id: string; content: string; created_at: string }>`
    SELECT id, sender_id, content, created_at FROM nl_messages WHERE match_id = ${match.id} ORDER BY created_at DESC, id DESC LIMIT 100`;
  const other = await profileFor(match.other_id);
  return <main className="container-page narrow"><ConversationRefresh /><MemberNav /><p className="eyebrow">Private conversation</p><h1>{match.username}</h1>
    <Feedback searchParams={searchParams} />
    <section className="panel stack"><div className="row"><Avatar name={match.username} avatar={other?.avatar_key} legacy={other?.legacy_avatar_url} /><p className="muted">{other?.bio || "You matched. Say hello when you’re ready."}</p></div><SafetyActions target={match.other_id} from="chat" /></section>
    <section className="panel stack" aria-label="Messages">
      {messages.length ? <ol className="messages" aria-label="Latest messages">{messages.reverse().map(message => <li key={message.id} className={message.sender_id === member.id ? "mine" : ""}><small>{message.sender_id === member.id ? "You" : match.username}</small><p>{message.content}</p></li>)}</ol> : <p className="muted">No messages yet.</p>}
      <form action={sendMessage} className="stack"><input type="hidden" name="match" value={match.id} /><label>Your message<textarea className="textarea" name="content" required maxLength={1000} rows={2} /></label><button className="btn btn-primary">Send message</button></form>
    </section>
  </main>;
}

export async function AdminPage({ searchParams }: PageStatus) {
  const admin = await requireAdmin();
  const { sql } = db();
  const [payments, members, reports] = await Promise.all([
    sql<{ id: string; member_id: string; email: string; reference: string; status: string }>`SELECT p.id,p.member_id,m.email,p.reference,p.status FROM nl_payments p JOIN nl_members m ON m.id=p.member_id ORDER BY (p.status='pending') DESC,p.created_at DESC LIMIT 100`,
    sql<{ id: string; email: string; username: string | null; access: string; suspended: boolean }>`SELECT m.id,m.email,p.username,m.access,m.suspended FROM nl_members m LEFT JOIN nl_profiles p ON p.member_id=m.id ORDER BY m.created_at DESC LIMIT 100`,
    sql<{ id: string; reason: string; notes: string; status: string; reporter: string; reported: string }>`SELECT r.id,r.reason,r.notes,r.status,a.username AS reporter,b.username AS reported FROM nl_reports r JOIN nl_profiles a ON a.member_id=r.reporter_id JOIN nl_profiles b ON b.member_id=r.reported_id ORDER BY (r.status IN ('open','reviewing')) DESC,r.created_at DESC LIMIT 100`
  ]);
  return <main className="container-page"><p className="eyebrow">NightLink operations</p><h1>Admin dashboard</h1><p className="muted">Review payments, moderate reports, and manage member access.</p><Feedback searchParams={searchParams} />
    <section className="panel stack" aria-labelledby="pay-queue"><h2 id="pay-queue">MoMo payment review</h2><p>Check each reference in the receiving wallet. Confirm that the transfer settled for {JOIN_FEE} before approving. A submitted reference is not proof of payment.</p>
      {payments.map(payment => <article className="admin-item" key={payment.id}><div><strong>{payment.email}</strong><p className="small">Reference: {payment.reference} · {payment.status}</p></div>{payment.status === "pending" && payment.member_id !== admin.id && <form action={reviewPayment} className="row"><input type="hidden" name="id" value={payment.id} /><button className="btn btn-primary" name="status" value="approved">Approve verified transfer</button><button className="btn" name="status" value="rejected">Reject</button></form>}</article>)}
      {!payments.length && <p className="muted">No submitted payments.</p>}
    </section>
    <section className="panel stack" aria-labelledby="report-queue"><h2 id="report-queue">Member reports</h2>
      {reports.map(report => <article className="admin-item" key={report.id}><div><strong>{report.reason}</strong><p className="small">{report.reporter} reported {report.reported} · {report.status}</p>{report.notes && <p>{report.notes}</p>}</div><form className="row" action={moderate}><input type="hidden" name="target" value={report.id} /><button className="btn" name="action" value="reviewing">Review</button><button className="btn" name="action" value="resolved">Resolve</button><button className="btn" name="action" value="dismissed">Dismiss</button></form></article>)}
      {!reports.length && <p className="muted">No reports.</p>}
    </section>
    <section className="panel stack" aria-labelledby="member-list"><h2 id="member-list">Recent members</h2>
      {members.map(member => <article className="admin-item" key={member.id}><div><strong>{member.username || "No profile"}</strong><p className="small">{member.email} · {member.suspended ? "suspended" : member.access}</p></div>{member.id !== admin.id && <form action={moderate}><input type="hidden" name="target" value={member.id} /><button className="btn" name="action" value={member.suspended ? "restore" : "suspend"}>{member.suspended ? "Restore access" : "Suspend access"}</button></form>}</article>)}
    </section>
    <Link className="btn" href="/account">Back to account</Link>
  </main>;
}
