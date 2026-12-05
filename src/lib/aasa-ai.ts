import { supabase } from "@/integrations/supabase/client";
import { computeWorkerLedger } from "@/lib/payment-engine";

export interface AasaAiResponse {
  reply?: string;
  error?: string;
}

/**
 * आसा AI मुंशी - आंकड़े ऐप के payment-engine से बनते हैं, AI सिर्फ़ उन्हें समझाकर बताता है।
 */
export async function askAasaAi(prompt: string): Promise<string> {
  const now = new Date();
  const ledger = await computeWorkerLedger({ year: now.getFullYear(), monthIndex0: now.getMonth() });
  const workers = ledger.rows.map((r) => ({
    name: r.worker.name,
    site: r.worker.site_name ?? null,
    daily_rate: Number(r.worker.daily_rate) || 0,
    present_days: r.presentDays,
    half_days: r.halfDays,
    absent_days: r.absentDays,
    month_earnings: r.currentEarnings,
    month_advance: r.currentAdvance,
    month_expenses: r.currentExpenses,
    month_paid: r.currentPaid,
    previous_balance: r.previousBalance,
    lifetime_advance: r.totalAdvanceLifetime,
    remaining_balance: r.remainingBalance,
  }));
  const month = now.toLocaleDateString("hi-IN", { month: "long", year: "numeric" });
  const { data, error } = await supabase.functions.invoke<AasaAiResponse>("aasa-ai", {
    body: { prompt: prompt.trim().slice(0, 300), month, workers, totals: ledger.totals },
  });
  if (error) {
    let msg = "AI से जवाब नहीं मिला, कृपया फिर कोशिश करें।";
    try {
      const body = await (error as { context?: Response }).context?.json();
      if (body?.error) msg = body.error;
    } catch { /* keep default message */ }
    throw new Error(msg);
  }
  if (!data?.reply) throw new Error(data?.error || "AI से जवाब नहीं मिला।");
  return data.reply;
}

/**
 * वेब स्पीच API (हिंदी वॉयस रिकग्निशन) के लिए हेल्पर
 */
export function supportSpeechRecognition(): boolean {
  return typeof window !== "undefined" && ("SpeechRecognition" in window || "webkitSpeechRecognition" in window);
}

export function createSpeechRecognition(onResult: (text: string) => void, onError: (err: any) => void) {
  const SpeechRecognitionAPI = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  if (!SpeechRecognitionAPI) return null;

  const recognition = new SpeechRecognitionAPI();
  recognition.lang = "hi-IN";
  recognition.continuous = false;
  recognition.interimResults = false;

  recognition.onresult = (event: any) => {
    const transcript = event.results[0][0].transcript;
    onResult(transcript);
  };

  recognition.onerror = (event: any) => {
    onError(event.error);
  };

  return recognition;
}
