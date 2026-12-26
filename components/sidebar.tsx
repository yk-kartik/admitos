import { Sparkles, PlusCircle, ArrowDownToLine, Coins, ReceiptText, Wallet } from "lucide-react";
import Link from "next/link";
import { navigationItems } from "@/data/navigation";
import { AccountNavigation } from "@/components/account-navigation";
type AuthUser = { id: string; email: string; name: string };
type SidebarProps = { activePath: string; mobileOpen: boolean; onNavigate: () => void; initialUser: AuthUser | null };
function isActivePath(pathname: string, href: string) {
 if (href === "/") return pathname === "/";
 if (!(pathname === href || pathname.startsWith(`${href}/`))) return false;
 return !navigationItems.some(item => item.href !== href && item.href.startsWith(`${href}/`) && (pathname === item.href || pathname.startsWith(`${item.href}/`)));
}
export function Sidebar({activePath,mobileOpen,onNavigate,initialUser}:SidebarProps) {
 return <aside className={`sidebar${mobileOpen ? " sidebar-open" : ""}`} aria-label="Main navigation">
 <Link className="brand-row" href="/" onClick={onNavigate}><span className="brand-mark" aria-hidden="true">A</span><span className="brand-wordmark">admit<span>OS</span></span></Link>
 <nav className="primary-nav" aria-label="Workspace navigation">
 {[{title:"OVERVIEW",hrefs:["/dashboard","/ai-advisor"]},{title:"ADMISSIONS",hrefs:["/universities","/scholarships","/pathways","/applications","/application-copilot"]},{title:"BUDGET & FINANCES",hrefs:["/budget","/money"]},{title:"OPPORTUNITIES & LIFE",hrefs:["/opportunities","/life","/community"]},{title:"ADMITOS TOOLS",hrefs:["/mail","/mail/agent"]},{title:"ACCOUNT",hrefs:["/profile"]}].map(group => {
 const items=navigationItems.filter(item=>group.hrefs.includes(item.href)); if(!items.length)return null;
 return <div className="nav-group" key={group.title}><div className="nav-group-title">{group.title}</div><div className="nav-group-links">{items.map(item=>{const Icon=item.icon;const active=isActivePath(activePath,item.href);return <Link key={item.href} className={`nav-link${active?" nav-link-active":""}`} href={item.href} title={item.href==="/mail/agent"?"AdmitOS Workforce":item.label} aria-current={active?"page":undefined} onClick={onNavigate}><Icon size={17} strokeWidth={1.8} aria-hidden="true"/><span className="nav-label">{item.href==="/mail/agent"?"AdmitOS Workforce":item.label}</span></Link>;})}</div></div>;
 })}
 </nav><div className="wallet-quick-links" aria-label="AdmitOS Wallet" style={{display:"grid",gap:3,flex:"0 0 auto",padding:"8px 0 10px"}}><div className="nav-group-title">ADMITOS WALLET</div><Link className="nav-link" href="/money#add-money" title="Add money" onClick={onNavigate}><PlusCircle size={17} strokeWidth={1.8} aria-hidden="true"/><span className="nav-label">Add money</span></Link><Link className="nav-link" href="/money#withdraw" title="Withdraw money" onClick={onNavigate}><ArrowDownToLine size={17} strokeWidth={1.8} aria-hidden="true"/><span className="nav-label">Withdraw money</span></Link><Link className="nav-link" href="/money#purchase-tokens" title="Purchase tokens" onClick={onNavigate}><Coins size={17} strokeWidth={1.8} aria-hidden="true"/><span className="nav-label">Purchase tokens</span></Link><Link className="nav-link" href="/money#transactions" title="Transaction history" onClick={onNavigate}><ReceiptText size={17} strokeWidth={1.8} aria-hidden="true"/><span className="nav-label">Transaction history</span></Link></div><div className="sidebar-bottom"><div className="cycle-card"><span className="cycle-icon" aria-hidden="true"><Sparkles size={16} strokeWidth={1.8}/></span><span className="cycle-copy"><span>YOUR JOURNEY</span><strong>One step at a time</strong></span></div><AccountNavigation activePath={activePath} onNavigate={onNavigate} variant="sidebar" initialUser={initialUser}/></div>
 </aside>;
}