import Navbar from "@/components/ui/Navbar";
import Ticker from "@/components/landing/Ticker";
import Hero from "@/components/landing/Hero";
import MetricsBand from "@/components/landing/MetricsBand";
import SequencePreview from "@/components/landing/SequencePreview";
import BarcodePhylogeny from "@/components/landing/BarcodePhylogeny";
import SpeciesGrid from "@/components/landing/SpeciesGrid";
import EcosystemStrip from "@/components/landing/EcosystemStrip";
import Footer from "@/components/landing/Footer";

export default function HomePage() {
  return (
    <>
      <Ticker />
      <Navbar />
      <main>
        <Hero />
        <MetricsBand />
        <SequencePreview />
        <BarcodePhylogeny />
        <SpeciesGrid />
        <EcosystemStrip />
      </main>
      <Footer />
    </>
  );
}
