import { useState, type FormEvent } from "react";
import { useCreateReservation, type Reservation } from "@workspace/api-client-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { CalendarCheck, Minus, Plus } from "lucide-react";
import { SiteLayout, useCurrentBranch } from "@/components/site-layout";
import { useStore } from "@/lib/store";
import { errMsg, clock } from "@/lib/format";
import { cn } from "@/lib/utils";

const SLOTS = ["12:30", "13:30", "14:30", "18:30", "19:30", "20:30", "21:30", "22:30"];
const SEATING = ["Main hall", "Family hall", "Window side", "Outdoor terrace", "Private cabin"];

export default function Reservations() {
  const { branchId, setBranchPickerOpen } = useStore();
  const { branch } = useCurrentBranch();
  const create = useCreateReservation();
  const now = new Date();
  const today = now.toLocaleDateString("sv-SE");
  const passed = (s: string) => date === today && s <= now.toTimeString().slice(0, 5);
  const [date, setDate] = useState(today);
  const [slot, setSlot] = useState("");
  const [guests, setGuests] = useState(4);
  const [seat, setSeat] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [req, setReq] = useState("");
  const [err, setErr] = useState("");
  const [done, setDone] = useState<Reservation | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    setErr("");
    if (!branchId) return setBranchPickerOpen(true);
    if (!slot || passed(slot)) return setErr("Pick a time slot.");
    if (!name.trim() || phone.replace(/\D/g, "").length < 10) return setErr("Add your name and a full phone number, like 0300 1234567.");
    create.mutate({ data: { branchId, reservationDate: date, timeSlot: slot, guestCount: guests, customerName: name.trim(), customerPhone: phone.trim(), customerEmail: email.trim() || null, seatingPreference: seat || null, specialRequest: req.trim() || null } }, {
      onSuccess: (r) => { setDone(r); requestAnimationFrame(() => document.getElementById("booking")?.scrollIntoView({ block: "center" })); },
      onError: (e) => setErr(errMsg(e)),
    });
  }

  return (
    <SiteLayout>
      <div className="mx-auto max-w-7xl px-4 py-12 grid lg:grid-cols-[1fr_1.2fr] gap-10">
        <div className="relative rounded-[2rem] overflow-hidden min-h-[360px] lg:min-h-[640px]">
          <img src="/images/story-dining.jpg" alt="" className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-[hsl(22_28%_10%/0.8)] via-transparent" />
          <div className="absolute bottom-8 left-8 right-8 text-[hsl(40_60%_98%)]">
            <p className="text-xs uppercase tracking-[0.35em] text-accent">Reservations</p>
            <h1 className="font-display text-5xl sm:text-6xl mt-2">A table, kept warm for you.</h1>
            <p className="mt-3 opacity-85">{branch ? `${branch.name} · ${branch.openingHours}` : "Select a branch to book."}</p>
          </div>
        </div>
        {done ? (
          <div id="booking" className="rounded-[2rem] border bg-card p-10 text-center self-center rise">
            <CalendarCheck className="h-14 w-14 text-primary mx-auto" />
            <p className="text-xs uppercase tracking-[0.3em] text-primary mt-6">Booked</p>
            <h2 className="font-display text-4xl mt-2">See you on {new Date(done.reservationDate).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}</h2>
            <p className="text-muted-foreground mt-3">{done.guestCount} guests at {clock(done.timeSlot)}, {done.branchName}</p>
            <div className="mt-6 inline-block rounded-2xl border-2 border-dashed border-accent px-8 py-4"><p className="text-xs text-muted-foreground">Confirmation code</p><p className="font-mono text-3xl font-semibold tracking-wider" data-testid="text-reservation-code">{done.reservationCode}</p></div>
            <p className="text-sm text-muted-foreground mt-4">{done.status === "confirmed" ? "Your table is confirmed." : "We will call you to confirm."}</p>
            <Button variant="outline" className="mt-6 rounded-full" onClick={() => { setDone(null); setSlot(""); }}>Make another booking</Button>
          </div>
        ) : (
          <form onSubmit={submit} className="rounded-[2rem] border bg-card p-6 sm:p-10 space-y-6">
            <div className="grid sm:grid-cols-2 gap-4">
              <div><Label htmlFor="input-res-date">Date</Label><Input id="input-res-date" type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} className="mt-1.5" data-testid="input-res-date" /></div>
              <div><Label>Guests</Label>
                <div className="mt-1.5 flex items-center rounded-md border h-10">
                  <button type="button" className="px-3" onClick={() => setGuests((g) => Math.max(1, g - 1))} aria-label="One guest less" data-testid="button-guests-dec"><Minus className="h-4 w-4" /></button>
                  <span className="flex-1 text-center font-semibold" data-testid="text-guests">{guests}</span>
                  <button type="button" className="px-3" onClick={() => setGuests((g) => Math.min(30, g + 1))} aria-label="One guest more" data-testid="button-guests-inc"><Plus className="h-4 w-4" /></button>
                </div>
              </div>
            </div>
            <div><Label>Time</Label>
              <div className="mt-2 grid grid-cols-3 sm:grid-cols-4 gap-2">{SLOTS.map((s) => <button type="button" key={s} disabled={passed(s)} onClick={() => setSlot(s)} data-testid={`button-slot-${s}`} className={cn("rounded-lg border py-2 text-sm transition-all disabled:opacity-30", slot === s ? "bg-primary text-primary-foreground border-primary" : "hover:border-primary")}>{clock(s)}</button>)}</div>
            </div>
            <div><Label>Where would you like to sit? (optional)</Label>
              <div className="mt-2 flex flex-wrap gap-2">{SEATING.map((s) => <button type="button" key={s} onClick={() => setSeat(seat === s ? "" : s)} className={cn("rounded-full border px-3 py-1.5 text-sm", seat === s ? "bg-accent border-accent" : "hover:border-accent")}>{s}</button>)}</div>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div><Label htmlFor="input-res-name">Name</Label><Input id="input-res-name" value={name} onChange={(e) => setName(e.target.value)} className="mt-1.5" data-testid="input-res-name" /></div>
              <div><Label htmlFor="input-res-phone">Phone</Label><Input id="input-res-phone" value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1.5" data-testid="input-res-phone" /></div>
              <div className="sm:col-span-2"><Label htmlFor="input-res-email">Email (optional)</Label><Input id="input-res-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1.5" data-testid="input-res-email" /></div>
              <div className="sm:col-span-2"><Label htmlFor="input-res-note">Special requests (optional)</Label><Textarea id="input-res-note" value={req} onChange={(e) => setReq(e.target.value)} placeholder="Birthday, high chair, anniversary..." className="mt-1.5" data-testid="input-res-note" /></div>
            </div>
            {err && <p className="text-sm text-destructive">{err}</p>}
            <Button type="submit" disabled={create.isPending} className="w-full h-12 rounded-full text-base" data-testid="button-book">{create.isPending ? "Booking..." : "Confirm reservation"}</Button>
          </form>
        )}
      </div>
    </SiteLayout>
  );
}
