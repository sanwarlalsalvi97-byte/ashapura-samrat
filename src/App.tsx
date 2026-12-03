import { useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { App as CapacitorApp } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { appLinkRoute } from "@/lib/app-link-route";
import AppErrorBoundary from "@/components/AppErrorBoundary";
import { toast } from "@/hooks/use-toast";
import Index from "./pages/Index.tsx";
import NotFound from "./pages/NotFound.tsx";
import ResetPassword from "./pages/ResetPassword.tsx";
import Trust from "./pages/Trust.tsx";
import Privacy from "./pages/Privacy.tsx";
import PrivacyPolicy from "./pages/PrivacyPolicy.tsx";
import OAuthConsent from "./pages/OAuthConsent.tsx";
import PinLockGate from "./components/PinLockGate";
import AuthRedirectHandler from "./components/AuthRedirectHandler";
import GoogleDriveOAuthReturn from "./pages/GoogleDriveOAuthReturn";
import LandingPage from "./pages/LandingPage";
import Terms from "./pages/Terms";
import NotificationSettings from "./pages/NotificationSettings";
import { AppLinksDiagnostic } from "./components/AppLinksDiagnostic";

const queryClient = new QueryClient();

const App = () => {
  useEffect(() => {
    const listener = CapacitorApp.addListener("appUrlOpen", async ({ url }) => {
      const route = appLinkRoute(url);
      if (!route) {
        toast({ title: "यह लॉगिन लिंक स्वीकार नहीं किया गया", description: "ऐप में Google या ईमेल से सुरक्षित लॉगिन करें।", variant: "destructive" });
        return;
      }
      try { await Browser.close(); } catch { /* browser may already be closed */ }
      window.location.assign(route);
    });
    return () => { void listener.then((l) => l.remove()); };
  }, []);

  return (
    <AppErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <AuthRedirectHandler />
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/app" element={<PinLockGate><Index /></PinLockGate>} />
            {/* ✅ AI मुंशी / Aasa AI के लिए नया रूट जोड़ा गया */}
            <Route path="/aasa-ai" element={<PinLockGate><Index initialTab="aasa_ai" /></PinLockGate>} />
            <Route path="/material-entry" element={<PinLockGate><Index initialTab="material_entry" /></PinLockGate>} />
            <Route path="/notification-settings" element={<PinLockGate><NotificationSettings /></PinLockGate>} />
            <Route path="/app-links-diagnostic" element={<AppLinksDiagnostic />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/trust" element={<Trust />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/privacy-policy" element={<PrivacyPolicy />} />
            <Route path="/.lovable/oauth/consent" element={<OAuthConsent />} />
            <Route path="/oauth/google-drive/return" element={<GoogleDriveOAuthReturn />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
    </AppErrorBoundary>
  );
};

export default App;
