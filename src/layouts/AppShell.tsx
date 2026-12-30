import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { Wrench } from "lucide-react";
import { useBranding } from "@/hooks/useBranding";
import { useAuth } from "@/contexts/AuthContext";
import { PaymentTestModeBanner } from "@/components/PaymentTestModeBanner";
import { PastDueBanner } from "@/components/PastDueBanner";
import { WorkspaceFrame } from "@/components/workspace/WorkspaceFrame";
import { workspaceGroups } from "@/components/workspace/navigation";
export function getSettingsGroup(isPlatformAdmin: boolean) {
  const items = workspaceGroups.find(g => g.label === "Company")!.items;
  return isPlatformAdmin ? [...items, { to: "/app/developer", label: "Developer", icon: Wrench }] : items;
}
export default function AppShell() {
  const { user, activeOrg, memberships, setActiveOrgId, signOut, isPlatformAdmin } = useAuth();
  const { branding } = useBranding();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const name = user?.user_metadata?.full_name || user?.email?.split("@")[0] || "Owner";
  return <WorkspaceFrame key={activeOrg?.organization_id} companyLogo={branding?.logo_signed_url ?? undefined} organizations={memberships.filter(m => m.role !== "worker").map(m => ({ id: m.organization_id, name: m.organization?.name ?? "Company" }))} activeOrganizationId={activeOrg?.organization_id} onOrganizationChange={id => { if (memberships.some(m => m.organization_id === id && m.role !== "worker")) { navigate("/app"); setActiveOrgId(id); } }} weatherUserId={user?.id} path={pathname} name={name} company={activeOrg?.organization?.name || "My company"} admin={isPlatformAdmin} onSignOut={async () => { await signOut(); navigate("/"); }}>
    <PaymentTestModeBanner /><PastDueBanner /><Outlet key={activeOrg?.organization_id} />
  </WorkspaceFrame>;
}
