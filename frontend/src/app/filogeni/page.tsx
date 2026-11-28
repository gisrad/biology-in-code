import React from 'react';
import Navbar from '@/components/ui/Navbar';
import Footer from '@/components/landing/Footer';
import { FilogeniExplorer } from '@/components/filogeni/FilogeniExplorer';

export default function FilogeniPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <Navbar />
      <FilogeniExplorer />
      <Footer />
    </div>
  );
}
