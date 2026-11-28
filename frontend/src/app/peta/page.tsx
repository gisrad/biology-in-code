import React, { Suspense } from 'react';
import Navbar from '@/components/ui/Navbar';
import { PetaWorkbench } from '@/components/map/PetaWorkbench';

export default function PetaPage() {
  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-canvas">
      <Navbar />
      <Suspense
        fallback={
          <div className="flex flex-1 items-center justify-center font-mono text-xs text-brand">
            Menyiapkan Peta Geospasial Nusantara…
          </div>
        }
      >
        <PetaWorkbench />
      </Suspense>
    </div>
  );
}
