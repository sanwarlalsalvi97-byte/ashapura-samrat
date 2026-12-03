import { supabase } from "@/integrations/supabase/client";
import { readAll } from "@/lib/read-all";
import { calcHours, splitOT } from "@/lib/work-hours";

export function approvedPunchTimes(logs: { attendance_type: string; logged_at: string; review_status: string }[]) {
  const approved = logs.filter((l) => l.review_status === "approved").sort((a, b) => a.logged_at.localeCompare(b.logged_at));
  const firstIn = approved.find((l) => l.attendance_type === "in");
  const lastOut = firstIn ? approved.filter((l) => l.attendance_type === "out" && l.logged_at >= firstIn.logged_at).at(-1) : undefined;
  const time = (s?: string) => s ? new Date(s).toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", second: "2-digit" }) : null;
  const in_time = time(firstIn?.logged_at), out_time = time(lastOut?.logged_at);
  const total_hours = calcHours(in_time, out_time);
  return { status: firstIn ? "Present" as const : "Absent" as const, in_time, out_time, total_hours, overtime_hours: splitOT(total_hours).overtime };
}

/** Convergent client retry, not a database transaction. Keeps advance and manual entries untouched. */
export async function reconcilePunchAttendance(workerId: string, date: string) {
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) throw new Error("पंच समीक्षा के लिए लॉगिन करें।");
  const uid = auth.user.id;
  const logs = await readAll(() => supabase.from("attendance_logs").select("attendance_type,logged_at,review_status,site_name").eq("user_id", uid).eq("worker_id", workerId).eq("log_date", date).order("id"));
  const { data: existing, error } = await supabase.from("attendance").select("id,gps_status,in_time,out_time").eq("user_id", uid).eq("worker_id", workerId).eq("date", date).maybeSingle();
  if (error) throw error;
  const times = approvedPunchTimes(logs);
  // Only this path's tagged rows may be recomputed. Old/manual rows cannot be inferred safely.
  if (existing && existing.gps_status !== "punch") throw new Error("इस दिन पहले से मैनुअल/पुरानी हाजिरी है। उसे अपने-आप नहीं बदला गया; हाजिरी में अलग समीक्षा करें।");
  const { data: current } = await supabase.auth.getSession();
  if (current.session?.user.id !== uid) throw new Error("खाता बदल गया; पंच समीक्षा रोक दी गई।");
  if (!existing && times.status === "Absent") return;
  const result = existing
    ? await supabase.from("attendance").update(times).eq("id", existing.id).eq("user_id", uid)
    : await supabase.from("attendance").insert({ ...times, gps_status: "punch", user_id: uid, worker_id: workerId, date, site_name: logs[0]?.site_name ?? null });
  if (result.error) throw result.error;
  window.dispatchEvent(new Event("attendance-updated"));
}