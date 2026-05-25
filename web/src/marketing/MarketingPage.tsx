import { useEffect } from "react";
import Header from "./Header";
import Hero from "./Hero";
import ProofStrip from "./ProofStrip";
import Quickstart from "./Quickstart";
import Features from "./Features";
import FreeTools from "./FreeTools";
import WhyOpenLookup from "./WhyOpenLookup";
import AgentNative from "./AgentNative";
import GetStarted from "./GetStarted";
import Footer from "./Footer";

export default function MarketingPage() {
  // Paint the document dark only while the marketing page is mounted, so the
  // light dashboard is untouched. Also set a descriptive title for the tab.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("ol-marketing");
    const prevTitle = document.title;
    document.title = "OpenLookup — open-source MCP for phone & telecom validation";
    return () => {
      root.classList.remove("ol-marketing");
      document.title = prevTitle;
    };
  }, []);

  return (
    <div className="min-h-screen bg-surface font-sans text-fg antialiased">
      <Header />
      <main>
        <Hero />
        <ProofStrip />
        <Quickstart />
        <Features />
        <FreeTools />
        <WhyOpenLookup />
        <AgentNative />
        <GetStarted />
      </main>
      <Footer />
    </div>
  );
}
