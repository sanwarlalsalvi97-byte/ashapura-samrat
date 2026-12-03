import { Component, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

export default class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) return (
      <div role="alert" className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center gap-4 p-6">
        <h1 className="text-lg font-semibold">यह स्क्रीन नहीं खुल सकी</h1>
        <p className="text-sm text-muted-foreground">आपका डेटा नहीं हटाया गया। ऐप दोबारा खोलें।</p>
        <Button onClick={() => window.location.assign("/app")}>होम खोलें</Button>
      </div>
    );
    return this.props.children;
  }
}