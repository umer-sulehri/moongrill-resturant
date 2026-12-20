import { useGetHomepageContent, useListBranches } from "@workspace/api-client-react";
import { Skeleton } from "@/components/ui/skeleton";
import { MapPin, Phone, Clock } from "lucide-react";
import { SiteLayout, PageHead, BranchStatus } from "@/components/site-layout";
import { img, fullAddress } from "@/lib/format";

const PILLARS = [
  { n: "01", t: "The karahi", d: "Patyala-style mutton, tomatoes broken down by hand, finished with ginger juliennes and green chilli over a roaring flame." },
  { n: "02", t: "The grill", d: "Seekh, malai boti and tikka on lump charcoal; steaks seared on cast iron and served sizzling." },
  { n: "03", t: "The bakery", d: "Tandoori naan from the clay oven and wood-fired pizza dough rested overnight." },
  { n: "04", t: "The sweet finish", d: "Turkish kunafa, pulled cheese and pistachio, baked to order." },
];

export default function About() {
  const { data } = useGetHomepageContent();
  const { data: branches, isLoading } = useListBranches();
  const s = data?.settings;
  return (
    <SiteLayout>
      <PageHead eyebrow={s?.storySubtitle ?? "Heritage"} title={s?.storyTitle ?? "Our Story"} sub={s?.tagline} />
      <section className="mx-auto max-w-5xl px-4 py-16 grid md:grid-cols-[1fr_1.3fr] gap-10 items-center">
        <img src="/images/brand-family-dining.jpg" alt="Moon Grill Family Restaurant Dining" className="rounded-[2rem] h-96 w-full object-cover shadow-lg" />
        <p className="text-lg leading-relaxed text-muted-foreground whitespace-pre-line first-letter:font-display first-letter:text-6xl first-letter:text-primary first-letter:float-left first-letter:mr-2 first-letter:leading-none">{s?.storyBody}</p>
      </section>
      <section className="bg-[hsl(38_55%_90%)] py-20">
        <div className="mx-auto max-w-6xl px-4">
          <h2 className="font-display text-5xl text-center">Four culinary pillars</h2>
          <div className="mt-12 grid md:grid-cols-2 gap-x-16 gap-y-10">
            {PILLARS.map((p) => (
              <div key={p.n} className="flex gap-6"><span className="font-display text-5xl text-primary/40">{p.n}</span><div><h3 className="font-display text-3xl">{p.t}</h3><p className="text-muted-foreground mt-2">{p.d}</p></div></div>
            ))}
          </div>
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-4 py-20">
        <h2 className="font-display text-5xl text-center">Branch directory</h2>
        <div className="mt-10 grid md:grid-cols-2 gap-6">
          {isLoading && [0, 1].map((k) => <Skeleton key={k} className="h-56 rounded-2xl" />)}
          {branches?.map((b) => (
            <div key={b.id} className="rounded-2xl border bg-card p-7">
              <h3 className="font-display text-3xl">{b.name}</h3>
              {b.tagline && <p className="text-muted-foreground italic">{b.tagline}</p>}
              <div className="mt-4 space-y-2 text-sm">
                <p className="flex gap-2"><MapPin className="h-4 w-4 text-primary shrink-0" />{fullAddress(b)}</p>
                <p className="flex gap-2"><Phone className="h-4 w-4 text-primary" />{b.phone}</p>
                <p className="flex gap-2"><Clock className="h-4 w-4 text-primary" />{b.openingHours}</p>
              </div>
              <div className="mt-4"><BranchStatus b={b} /></div>
            </div>
          ))}
        </div>
      </section>
    </SiteLayout>
  );
}
