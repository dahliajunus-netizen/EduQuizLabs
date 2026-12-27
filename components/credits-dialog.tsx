'use client';

import { useEffect, useRef } from 'react';
import { Award, X } from 'lucide-react';

const creditsList = [
  'Aidan Rayka Dewabrata - SMP Labschool Cibubur',
  'Atha Badzikh Dodi Elang Permana - SMP Labschool Cibubur',
  'Bagas Almer Dzaky - SMP Labschool Cibubur',
  'Bilal Abrizam - SMP Labschool Cibubur',
  'Maher Akbar Alvarez - SMP Labschool Cibubur',
  'Raga Natha Aditya - SMP Labschool Cibubur',
];

export function CreditsDialog({ onDismiss }: { onDismiss: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    const trigger = document.getElementById('open-credits');
    return () => {
      dialog.close();
      trigger?.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="credits-title"
      onCancel={onDismiss}
      className="fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-md rounded-xl border bg-card p-5 text-foreground shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm"
    >
      <div className="flex items-center justify-between border-b pb-3">
        <h2 id="credits-title" className="flex items-center gap-2 text-lg font-bold">
          <Award size={20} className="text-primary" /> Project Credits
        </h2>
        <button
          type="button"
          aria-label="Close credits"
          className="rounded-md p-3 hover:bg-accent"
          onClick={onDismiss}
        >
          <X size={18} />
        </button>
      </div>
      <p className="my-4 text-sm text-muted-foreground">Developed by the following contributors</p>
      <ul className="space-y-2">
        {creditsList.map((name) => (
          <li key={name} className="rounded-lg border bg-accent/30 p-3 text-sm">
            {name}
          </li>
        ))}
      </ul>
    </dialog>
  );
}
