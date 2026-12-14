'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FileText, Trash2, ArrowUpRight, ExternalLink, MonitorPlay, X } from 'lucide-react';
import { embedFor, type EmbedInfo } from '@/lib/embed';

export type MaterialItem = { id?: string; name: string; link: string };

type Props = { materials: MaterialItem[]; teacher: boolean; onDelete: (id: string) => void };

const PROVIDER_LABEL: Record<EmbedInfo['provider'], string> = { canva: 'Canva', google: 'Google', youtube: 'YouTube' };

export default function MaterialSection({ materials, teacher, onDelete }: Props) {
  const [viewing, setViewing] = useState<{ material: MaterialItem; embed: EmbedInfo } | null>(null);

  useEffect(() => {
    if (!viewing) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setViewing(null); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [viewing]);

  return (
    <section className="space-y-4 pt-4 sm:pt-5">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-black tracking-tight"><span className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary"><FileText className="size-4.5" /></span>Materials</h3>
          <p className="mt-1 text-xs text-muted-foreground">{materials.length ? `${materials.length} resource${materials.length === 1 ? '' : 's'} available for this course` : 'Resources for this course will appear here.'}</p>
        </div>
        {materials.length > 0 && <span className="rounded-full bg-muted px-3 py-1 text-xs font-bold text-muted-foreground">{materials.length}</span>}
      </div>
      {materials.length ? (
        <div className="edu-stagger grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {materials.map(material => {
            const embed = embedFor(material.link);
            const body = (
              <div className="flex items-start gap-3">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary transition-transform group-hover:scale-105">{embed ? <MonitorPlay className="size-5" /> : <FileText className="size-5" />}</div>
                <div className="min-w-0 flex-1">
                  <span className="block truncate font-bold text-foreground">{material.name}</span>
                  <span className="mt-1 flex items-center gap-1 text-xs font-medium text-muted-foreground">
                    {embed ? <>Open here · {PROVIDER_LABEL[embed.provider]}</> : <>Open resource <ArrowUpRight className="size-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" /></>}
                  </span>
                </div>
              </div>
            );
            return (
              <div key={material.id ?? material.link} className="group relative overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm transition-all duration-200 hover:-translate-y-1 hover:border-primary/30 hover:shadow-lg">
                {embed ? (
                  <button type="button" onClick={() => setViewing({ material, embed })} className="block w-full p-4 pr-12 text-left">{body}</button>
                ) : (
                  <a href={material.link} target="_blank" rel="noreferrer" className="block p-4 pr-12">{body}</a>
                )}
                {teacher && material.id && <Button type="button" variant="ghost" size="icon" className="absolute right-2 top-2 size-8 rounded-lg text-muted-foreground opacity-60 transition-opacity hover:bg-destructive/10 hover:text-destructive sm:opacity-0 sm:group-hover:opacity-100" onClick={() => onDelete(material.id!)} aria-label={`Delete ${material.name}`}><Trash2 className="size-4" /></Button>}
                <div className="h-1 w-full bg-primary/10"><div className="h-full w-1/3 bg-primary/50 transition-all group-hover:w-full" /></div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-border bg-muted/20 px-5 py-10 text-center"><div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground"><FileText className="size-6" /></div><p className="mt-3 text-sm font-bold">No materials yet</p><p className="mt-1 text-xs text-muted-foreground">Add course resources to make them available here.</p></div>
      )}

      {viewing && (
        <div className="edu-pop-in fixed inset-0 z-[70] flex flex-col bg-background" role="dialog" aria-modal="true" aria-label={viewing.material.name}>
          <div className="flex items-center justify-between gap-3 border-b px-3 py-2 sm:px-5">
            <div className="min-w-0">
              <p className="truncate font-bold">{viewing.material.name}</p>
              <p className="text-xs text-muted-foreground">
                {PROVIDER_LABEL[viewing.embed.provider]} · viewing inside EduQuizLabs
                {viewing.embed.provider === 'canva' && ' · If it stays blank, ask the teacher to share the design as "Anyone with the link can view".'}
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <a href={viewing.material.link} target="_blank" rel="noreferrer"><Button type="button" variant="outline" size="sm"><ExternalLink className="size-4" /><span className="hidden sm:inline">Open in new tab</span></Button></a>
              <Button type="button" size="sm" onClick={() => setViewing(null)}><X className="size-4" />Close</Button>
            </div>
          </div>
          <iframe
            key={viewing.embed.src}
            src={viewing.embed.src}
            title={viewing.material.name}
            className="w-full flex-1 border-0 bg-muted/20"
            allow="fullscreen; autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms allow-presentation"
          />
        </div>
      )}
    </section>
  );
}
