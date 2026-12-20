import { useState } from "react";
import { useListBranches, useCreateTestimonial } from "@workspace/api-client-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { MapPin, Phone, Mail, Clock, Star } from "lucide-react";
import { SiteLayout, PageHead, BranchStatus } from "@/components/site-layout";
import { pkr, errMsg, fullAddress } from "@/lib/format";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

export default function Contact() {
  const { data: branches, isLoading } = useListBranches();
  const create = useCreateTestimonial();
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [branch, setBranch] = useState("");
  const [text, setText] = useState("");
  const [rating, setRating] = useState(5);

  return (
    <SiteLayout>
      <PageHead eyebrow="Get in touch" title="Contact" sub="Call ahead for large orders, or tell us how we did." />
      <div className="mx-auto max-w-7xl px-4 py-12 grid lg:grid-cols-[1.4fr_1fr] gap-8 items-start">
        <div className="space-y-6">
          {isLoading && <Skeleton className="h-72 rounded-2xl" />}
          {branches?.map((b) => (
            <div key={b.id} className="rounded-2xl border bg-card p-7">
              <div className="flex flex-wrap justify-between gap-2"><h2 className="font-display text-3xl">{b.name}</h2><BranchStatus b={b} /></div>
              <div className="mt-4 grid sm:grid-cols-2 gap-3 text-sm">
                <p className="flex gap-2"><MapPin className="h-4 w-4 text-primary shrink-0" />{fullAddress(b)}</p>
                <p className="flex gap-2"><Clock className="h-4 w-4 text-primary" />{b.openingHours}</p>
                <a href={`tel:${b.phone}`} className="flex gap-2 hover:text-primary"><Phone className="h-4 w-4 text-primary" />{b.phone}</a>
                <a href={`mailto:${b.email}`} className="flex gap-2 hover:text-primary"><Mail className="h-4 w-4 text-primary" />{b.email}</a>
              </div>
              {b.deliveryZones.length > 0 && (
                <div className="mt-5">
                  <p className="text-xs uppercase tracking-widest text-muted-foreground mb-2">Delivery areas</p>
                  <div className="overflow-x-auto"><table className="w-full text-sm [&_td]:pr-3 [&_th]:pr-3"><thead><tr className="text-left text-muted-foreground"><th className="py-1 font-normal">Area</th><th className="font-normal">Fee</th><th className="font-normal">Smallest order</th><th className="font-normal">Time</th></tr></thead>
                    <tbody>{b.deliveryZones.map((z) => <tr key={z.name} className="border-t"><td className="py-1.5">{z.name}</td><td className="whitespace-nowrap">{pkr(z.fee)}</td><td className="whitespace-nowrap">{pkr(z.minOrder)}</td><td className="whitespace-nowrap">{z.estimatedMinutes} min</td></tr>)}</tbody></table></div>
                </div>
              )}
            </div>
          ))}
        </div>
        <form className="rounded-2xl border bg-card p-7 space-y-4 lg:sticky lg:top-24" onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim() || !text.trim()) return;
          create.mutate({ data: { customerName: name.trim(), roleOrBranch: branch || null, reviewText: text.trim(), rating, isPublished: false } }, {
            onSuccess: () => { toast({ title: "Thank you", description: "Your review will appear once approved." }); setName(""); setText(""); setRating(5); },
            onError: (er) => toast({ title: "Could not submit", description: errMsg(er), variant: "destructive" }),
          });
        }}>
          <h2 className="font-display text-3xl">Leave a review</h2>
          <div className="flex gap-1">{[1, 2, 3, 4, 5].map((r) => <button type="button" key={r} onClick={() => setRating(r)} aria-label={`${r} star${r === 1 ? "" : "s"}`} aria-pressed={r === rating} data-testid={`button-rating-${r}`}><Star className={cn("h-7 w-7 transition-transform hover:scale-110", r <= rating ? "fill-accent text-accent" : "text-muted-foreground")} /></button>)}</div>
          <div><Label htmlFor="input-review-name">Your name</Label><Input id="input-review-name" value={name} onChange={(e) => setName(e.target.value)} className="mt-1.5" data-testid="input-review-name" /></div>
          <div><Label htmlFor="select-review-branch">Branch visited</Label>
            <select id="select-review-branch" value={branch} onChange={(e) => setBranch(e.target.value)} className="mt-1.5 w-full h-10 rounded-md border bg-background px-3 text-sm" data-testid="select-review-branch">
              <option value="">Select</option>{branches?.map((b) => <option key={b.id} value={b.name}>{b.name}</option>)}
            </select>
          </div>
          <div><Label htmlFor="input-review-text">Your review</Label><Textarea id="input-review-text" rows={4} value={text} onChange={(e) => setText(e.target.value)} className="mt-1.5" data-testid="input-review-text" /></div>
          <Button type="submit" disabled={create.isPending} className="w-full rounded-full h-11" data-testid="button-submit-review">{create.isPending ? "Sending..." : "Submit review"}</Button>
        </form>
      </div>
    </SiteLayout>
  );
}
