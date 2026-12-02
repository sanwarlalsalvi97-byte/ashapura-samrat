import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BadgeIndianRupee } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { type WorkerLedger } from "@/lib/payment-engine";
import { parseRupeesToPaise } from "@/lib/currency";
import { todayISO } from "@/lib/date-utils";
function inr(n: number) { return `₹${n.toLocaleString("hi-IN", { maximumFractionDigits: 2 })}`; }

export default function PaySalaryDialog({
  target, onClose, onSaved,
}: {
  target: WorkerLedger | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [mode, setMode] = useState("cash");
  const [saving, setSaving] = useState(false);
  const [awaitingUpi, setAwaitingUpi] = useState(false);
  const [launchedAmount, setLaunchedAmount] = useState<number | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    if (target) {
      const suggested = Math.max(0, target.remainingBalance);
      setAmount(String(suggested));
      setNote(`सैलरी सेटलमेंट`);
      setMode("cash");
      setAwaitingUpi(false);
    }
  }, [target]);

  const savePayment = async (amt: number) => {
    if (!target) return;
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("Not authenticated");
    const { error } = await supabase.from("payment_history").insert({
      user_id: user.id,
      worker_id: target.worker.id,
      amount: amt,
      payment_date: todayISO(),
      payment_mode: mode,
      note: note || null,
      site_name: target.worker.site_name || null,
    });
    if (error) throw error;
  };

  const handlePay = async () => {
    if (!target || busy.current) return;
    const paise = parseRupeesToPaise(amount);
    const amt = paise === null ? 0 : paise / 100;
    if (!amt || amt <= 0) return toast({ title: "राशि दर्ज करें", variant: "destructive" });

    // UPI mode: launch UPI app first, DO NOT save until user confirms.
    if (mode === "upi") {
      const amountPaise = parseRupeesToPaise(amount);
      if (amountPaise === null || amountPaise <= 0) {
        return toast({ title: "सही राशि दर्ज करें", description: "पैसे के लिए अधिकतम दो दशमलव अंक रखें।", variant: "destructive" });
      }
      const vpa = target.worker.upi_id;
      if (!vpa) {
        return toast({ title: "इस मजदूर की UPI ID नहीं है", description: "पहले मजदूर की जानकारी में UPI ID जोड़ें", variant: "destructive" });
      }
      busy.current = true;
      setSaving(true);
      try {
        const { launchUpi } = await import("@/lib/upi");
        const res = await launchUpi({ payeeVpa: vpa, payeeName: target.worker.name, amountPaise, note: note || `सैलरी` });
        if (!res.opened) {
          return toast({ title: "UPI ऐप नहीं खुला", description: res.error || "GPay / PhonePe / Paytm / BHIM इंस्टॉल करें", variant: "destructive" });
        }
      } catch (e: unknown) {
        return toast({ title: "UPI लॉन्च असफल", description: e instanceof Error ? e.message : "दोबारा कोशिश करें", variant: "destructive" });
      } finally { busy.current = false; setSaving(false); }
      setLaunchedAmount(amountPaise / 100);
      setAwaitingUpi(true);
      return;
    }

    busy.current = true;
    setSaving(true);
    try {
      await savePayment(amt);
      toast({ title: `✅ ${target.worker.name} को ${inr(amt)} चुकाए गए`, description: "भुगतान दर्ज हो गया" });
      onSaved();
    } catch (err: any) {
      toast({ title: "गलती", description: err.message, variant: "destructive" });
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const handleUpiConfirm = async (success: boolean) => {
    if (!target) return;
    if (!success) {
      setAwaitingUpi(false);
      toast({ title: "पेमेंट रद्द", description: "कोई एंट्री नहीं जोड़ी गई" });
      return;
    }
    if (busy.current || launchedAmount === null || launchedAmount <= 0) return;
    const amt = launchedAmount;
    busy.current = true;
    setSaving(true);
    try {
      await savePayment(amt);
      toast({ title: `✅ ${target.worker.name} को ${inr(amt)} चुकाए गए (UPI)` });
      onSaved();
    } catch (err: any) {
      toast({ title: "गलती", description: err.message, variant: "destructive" });
    } finally {
      busy.current = false;
      setSaving(false);
      setAwaitingUpi(false);
    }
  };

  return (
    <Dialog open={!!target} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>सैलरी चुकाएं — {target?.worker.name}</DialogTitle>
        </DialogHeader>
        {target && (
          <div className="space-y-3">
            <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 p-3 border border-emerald-200 dark:border-emerald-900/50">
              <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">बाकी राशि</div>
              <div className="text-2xl font-extrabold tabular-nums text-emerald-700 dark:text-emerald-300">
                {inr(target.remainingBalance)}
              </div>
            </div>
            <div>
              <label className="text-xs font-bold text-muted-foreground">राशि (₹)</label>
              <Input
                type="text"
                disabled={awaitingUpi || saving}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="mt-1 h-11 text-lg font-extrabold"
                autoFocus
              />
            </div>
            <div>
              <label className="text-xs font-bold text-muted-foreground">तरीका</label>
              <select
                disabled={awaitingUpi || saving}
                value={mode}
                onChange={(e) => setMode(e.target.value)}
                className="w-full mt-1 h-10 rounded-md border border-input bg-background px-3 text-sm font-semibold"
              >
                <option value="cash">Cash / नकद</option>
                <option value="upi">UPI</option>
                <option value="bank">Bank Transfer</option>
                <option value="cheque">Cheque</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-muted-foreground">नोट</label>
              <Input value={note} onChange={(e) => setNote(e.target.value)} className="mt-1 h-10" />
            </div>
          </div>
        )}
        {awaitingUpi && target && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs space-y-2">
            <div className="font-semibold text-amber-700 dark:text-amber-300">
              UPI ऐप खोला गया — पेमेंट पूरा हुआ?
            </div>
            <p className="text-muted-foreground">
              पेमेंट सफल होने पर ही "हाँ, पूरा हुआ" दबाएं। रद्द करने पर कोई एंट्री नहीं जुड़ेगी।
            </p>
          </div>
        )}
        <DialogFooter>
          {awaitingUpi ? (
            <>
              <Button variant="outline" onClick={() => handleUpiConfirm(false)} disabled={saving}>
                रद्द / असफल
              </Button>
              <Button
                onClick={() => handleUpiConfirm(true)}
                disabled={saving}
                className="bg-emerald-600 hover:bg-emerald-700 text-white gap-2"
              >
                <BadgeIndianRupee className="w-4 h-4" /> {saving ? "सहेज रहा है..." : "हाँ, पूरा हुआ"}
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={onClose}>रद्द</Button>
              <Button
                onClick={handlePay}
                disabled={saving}
                className="bg-emerald-600 hover:bg-emerald-700 text-white gap-2"
              >
                <BadgeIndianRupee className="w-4 h-4" /> {saving ? "सहेज रहा है..." : (mode === "upi" ? "UPI ऐप खोलें" : "चुकाएं")}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
