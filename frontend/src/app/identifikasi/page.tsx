import React, { Suspense } from 'react';
import Navbar from '@/components/ui/Navbar';
import Footer from '@/components/landing/Footer';
import { IdentifikasiStudio } from '@/components/identifikasi/IdentifikasiStudio';

export default function IdentifikasiPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <Navbar />
      <Suspense
        fallback={
          <div className="flex flex-1 items-center justify-center py-24 font-mono text-xs text-brand">
            Menyiapkan Laboratorium Identifikasi…
          </div>
        }
      >
        <IdentifikasiStudio />
      </Suspense>
      <Footer />
    </div>
  );
}
