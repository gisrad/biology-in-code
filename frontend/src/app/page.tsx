import Navbar from "@/components/ui/Navbar";
import Ticker from "@/components/landing/Ticker";
import Hero from "@/components/landing/Hero";
import MetricsBand from "@/components/landing/MetricsBand";
import DataSourcesStrip from "@/components/landing/DataSourcesStrip";
import SpeciesShowcase from "@/components/landing/SpeciesShowcase";
import ResearchInfra from "@/components/landing/ResearchInfra";
import ModulesGrid from "@/components/landing/ModulesGrid";
import Footer from "@/components/landing/Footer";

export default function HomePage() {
  return (
    <>
      <Ticker />
      <Navbar />
      <main>
        <Hero />
        <MetricsBand />
        <DataSourcesStrip />
        <SpeciesShowcase />
        <ResearchInfra />
        <ModulesGrid />
      </main>
      <Footer />
    </>
  );
}
