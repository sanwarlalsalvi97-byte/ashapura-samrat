import { supabase } from "@/integrations/supabase/client";

export type LinkedWorker = {
  id: string;
  name: string;
  worker_code: string | null;
  phone: string | null;
  site_name: string | null;
  daily_rate: number | null;
};

/** The worker record (created by a contractor) that this login is linked to, if any. */
export async function getLinkedWorker(): Promise<LinkedWorker | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data, error } = await supabase
    .from("workers")
    .select("id,name,worker_code,phone,site_name,daily_rate")
    .eq("linked_user_id", user.id)
    .maybeSingle();
  if (error) return null;
  return (data as LinkedWorker) ?? null;
}

export type LinkResult =
  | { ok: true; workerId: string }
  | { ok: false; message: string };

/** Claim a worker record using the 4-digit worker code + registered phone number. */
export async function linkWorkerAccount(workerCode: string, phone: string): Promise<LinkResult> {
  // Fail closed until the backend supports owner approval or a verified invitation.
  void workerCode; void phone;
  return { ok: false, message: "केवल कोड और फोन से खाता जोड़ना बंद है। ठेकेदार द्वारा सुरक्षित अनुमोदन की सुविधा अभी उपलब्ध नहीं है।" };
}
