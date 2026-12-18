import Link from "next/link";
import { ArrowUpRight, Heart, MapPin, ShieldCheck } from "lucide-react";
import { JOIN_FEE } from "@/lib/nightlink";

export default function HomePage() {
  return <main className="landing">
    <section className="hero container-page">
      <div className="hero-copy"><p className="eyebrow"><span className="signal" /> Dating for adults 18+ · West Africa</p>
        <h1>Good things<br />start with <em>hello.</em></h1>
        <p>Meet people in your city, find a mutual match, and start a private conversation at your own pace.</p>
        <div className="row"><Link className="btn btn-primary" href="/signup">Join NightLink <ArrowUpRight size={18} /></Link><Link className="btn" href="/login">Log in</Link></div>
        <p className="hero-price">{JOIN_FEE} once · Mobile Money · Manually verified</p>
      </div>
      <aside className="hero-art" aria-label="NightLink membership">
        <span className="art-index">01 / NIGHTLINK SOCIAL</span>
        <div className="orbit orbit-outer" /><div className="orbit orbit-inner" />
        <div className="art-symbol"><Heart size={62} strokeWidth={1.25} /></div>
        <div className="art-footer"><MapPin size={19} /> Local connections <span>ACCRA · KUMASI · & MORE</span></div>
      </aside>
    </section>
    <section className="how container-page" aria-labelledby="how-title">
      <div><p className="eyebrow">Simple by design</p><h2 id="how-title">How it works</h2></div>
      <div className="steps">
        <article className="panel"><span>01</span><h3>Confirm your email</h3><p>Create your account and confirm the email address before sending any money.</p></article>
        <article className="panel"><span>02</span><h3>Activate with MoMo</h3><p>Make a one-time {JOIN_FEE} transfer and submit its reference. Access unlocks after an admin checks it.</p></article>
        <article className="panel"><span>03</span><h3>Meet in your city</h3><p>Set up a profile and send likes. Only a mutual like opens a conversation.</p></article>
      </div>
      <p className="small row muted"><ShieldCheck size={18} /> Your profile has privacy controls, and you can block or report members at any time.</p>
    </section>
  </main>;
}
