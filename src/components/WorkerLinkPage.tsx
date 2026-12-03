import { Link2, LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export default function WorkerLinkPage({ onLinked }: { onLinked: () => void }) {
  void onLinked;
  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm space-y-5 text-center">
        <Link2 className="w-7 h-7 mx-auto text-primary" />
        <h1 className="text-xl font-bold">अपना खाता जोड़ें</h1>
        <p role="alert" className="text-sm text-destructive">केवल मजदूर कोड और फोन नंबर से खाता जोड़ना बंद है। ठेकेदार द्वारा सुरक्षित अनुमोदन की सुविधा अभी उपलब्ध नहीं है।</p>
        <p className="text-sm text-muted-foreground">पहले से स्वीकृत खाता लिंक सुरक्षित रहेगा।</p>
        <Button variant="outline" onClick={() => supabase.auth.signOut()}><LogOut className="h-4 w-4 mr-2" />लॉग आउट</Button>
      </div>
    </div>
  );
}
