import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3";
import { streamResponse, GatewayError } from "npm:@lovable.dev/ai-gateway@0.1.21";
import type {} from "../_shared/ai-gateway/models.d.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const WorkerFact = z.object({
  name: z.string().max(80),
  site: z.string().max(80).nullable(),
  daily_rate: z.number().finite(),
  present_days: z.number().finite(),
  half_days: z.number().finite(),
  absent_days: z.number().finite(),
  month_earnings: z.number().finite(),
  month_advance: z.number().finite(),
  month_expenses: z.number().finite(),
  month_paid: z.number().finite(),
  previous_balance: z.number().finite(),
  lifetime_advance: z.number().finite(),
  remaining_balance: z.number().finite(),
});
const Body = z.object({
  prompt: z.string().trim().min(1).max(300),
  month: z.string().max(40),
  workers: z.array(WorkerFact).max(500),
  totals: z.record(z.number().finite()),
});

const rate = new Map<string, { count: number; ts: number }>();

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const auth = req.headers.get("Authorization");
    if (!auth?.startsWith("Bearer ")) return json({ error: "कृपया लॉगिन करें।" }, 401);
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: auth } },
    });
    const { data: { user } } = await sb.auth.getUser(auth.slice(7));
    if (!user) return json({ error: "कृपया फिर से लॉगिन करें।" }, 401);

    const now = Date.now();
    const r = rate.get(user.id);
    if (r && now - r.ts < 60_000) {
      if (r.count >= 10) return json({ error: "बहुत सारे सवाल हो गए। एक मिनट बाद पूछें।" }, 429);
      r.count++;
    } else rate.set(user.id, { count: 1, ts: now });

    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: "सवाल सही नहीं है (अधिकतम 300 अक्षर)।", details: parsed.error.flatten() }, 400);
    const { prompt, month, workers, totals } = parsed.data;

    const stream = await streamResponse({
      model: "openai/gpt-6-astra",
      instructions:
        `आप "आशापुरा सम्राट" ऐप के "आसा AI मुंशी" हैं। ठेकेदार को सरल, सम्मानजनक हिंदी में छोटा जवाब दें।
नियम: केवल नीचे दिए FACTS के आंकड़े ही बताएँ; कोई नई राशि या गणना न गढ़ें, न जोड़ें-घटाएँ। जो जानकारी FACTS में नहीं है, साफ कहें "यह जानकारी रिकॉर्ड में नहीं है"।
FACTS का महीना: ${month}. remaining_balance = मजदूर को कुल देना बाकी (ऋण = मजदूर पर बकाया)।
FACTS: ${JSON.stringify({ totals, workers })}`,
      input: prompt,
    });
    let text = "";
    for await (const ev of stream) {
      if (ev.type === "response.output_text.delta") text += ev.delta;
    }
    return json({ reply: text.trim() || "क्षमा करें, अभी जवाब नहीं बन पाया।" });
  } catch (e) {
    if (e instanceof GatewayError) {
      console.error("aasa-ai gateway", e.code, e.httpStatus, e.ids);
      if (e.httpStatus === 429) return json({ error: "AI अभी व्यस्त है, थोड़ी देर बाद पूछें।" }, 429);
      if (e.httpStatus === 402) return json({ error: "AI क्रेडिट खत्म हो गए हैं।" }, 402);
      return json({ error: "AI से जवाब नहीं मिला, फिर कोशिश करें।" }, 502);
    }
    console.error("aasa-ai", e);
    return json({ error: "कुछ गड़बड़ हुई, फिर कोशिश करें।" }, 500);
  }
});
