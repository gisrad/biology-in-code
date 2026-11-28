import React from 'react';
import Navbar from '@/components/ui/Navbar';
import Footer from '@/components/landing/Footer';
import { EdnaStudio } from '@/components/edna/EdnaStudio';

export default function EdnaPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <Navbar />
      <EdnaStudio />
      <Footer />
    </div>
  );
}
