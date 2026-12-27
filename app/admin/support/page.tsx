import { AdminSupportTickets } from "@/components/admin-support-tickets";
import { getAdminGate } from "@/lib/admin-2fa";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
export const dynamic = "force-dynamic";
export default async function AdminSupportPage() {
 const gate=await getAdminGate(await headers());
 if(gate.status==="unauthenticated")redirect("/sign-in?callbackURL=%2Fadmin%2Fsupport");
 if(gate.status==="forbidden")notFound();
 if(gate.status==="unavailable")return <main className="p-8">Admin access is temporarily unavailable.</main>;
 if(gate.role!=="admin")notFound();
 if(!gate.verified)redirect("/admin/verify");
 return <AdminSupportTickets />;
}
