import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

export interface DocumentTemplate {
  header?: string;
  footer?: string;
  terms?: string;
  notes?: string;
}

export interface DocumentDefaults {
  estimate?: DocumentTemplate;
  invoice?: DocumentTemplate;
  contract?: DocumentTemplate;
}

export interface Branding {
  id: string;
  name: string;
  legal_name: string | null;
  logo_url: string | null;
  logo_signed_url: string | null;
  brand_color: string | null;
  brand_color_secondary: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  tax_id: string | null;
  document_defaults: DocumentDefaults;
}

async function signLogo(path: string | null): Promise<string | null> {
  if (!path) return null;
  const { data } = await supabase.storage.from("branding").createSignedUrl(path, 60 * 60);
  return data?.signedUrl ?? null;
}

export function useBranding() {
  const { activeOrg, user } = useAuth();
  const orgId = activeOrg?.organization_id;
  const query = useQuery({
    queryKey: ["organization-branding", user?.id, orgId, activeOrg?.role],
    enabled: !!orgId && !!user?.id,
    staleTime: 60_000,
    refetchInterval: 45 * 60_000,
    queryFn: async (): Promise<Branding | null> => {
      const { data, error } = await supabase
        .from("organizations")
        .select("id,name,legal_name,logo_url,brand_color,brand_color_secondary,address,phone,email,website,document_defaults")
        .eq("id", orgId!)
        .maybeSingle();
      if (error) throw error;
      if (!data || data.id !== orgId) return null;
      // Logo paths must belong to this organization.
      const [signed, { data: taxId }] = await Promise.all([
        signLogo(data.logo_url?.startsWith(orgId + "/") ? data.logo_url : null),
        supabase.rpc("get_org_tax_id", { _org_id: orgId! })
      ]);
      return { ...data, tax_id: (taxId as string | null) ?? null,
        document_defaults: (data.document_defaults ?? {}) as DocumentDefaults, logo_signed_url: signed };
    },
  });
  return { branding: query.data && query.data.id === orgId ? query.data : null, loading: query.isLoading, refresh: query.refetch };
}
