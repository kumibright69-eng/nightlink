import Link from "next/link";
import Image from "next/image";

export function SiteHeader() {
  return <header className="site-header"><div className="header-inner">
    <Link href="/" className="brand"><Image src="/brand/nightlink-icon.png" alt="" width={34} height={34} /><span>NightLink</span></Link>
    <nav className="row" aria-label="Main navigation"><Link href="/discover" className="header-discover">Discover</Link><Link href="/account" className="btn">My account</Link></nav>
  </div></header>;
}
