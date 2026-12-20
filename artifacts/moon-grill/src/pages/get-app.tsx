import type { ReactNode } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Compass, Download, Share, Smartphone } from "lucide-react";
import { SiteLayout, PageHead } from "@/components/site-layout";
import { QrCode } from "@/components/qr-code";
import { Button } from "@/components/ui/button";
import { erpApi, MOBILE_DOWNLOAD } from "@/lib/erp-api";
import { IN_PHONE_APP } from "@/lib/staff";

const onAndroid = /Android/i.test(navigator.userAgent);
const onIphone = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const onThisComputer = ["localhost", "127.0.0.1"].includes(location.hostname);

/** Opens the installed app and tells it where Moon Grill is, so nobody has to type an address. */
function openApp(start: "/" | "/admin") {
  const query = new URLSearchParams({ server: location.origin, start });
  const missing = encodeURIComponent(`${location.origin}/app?missing=1`);
  location.href = `intent://open?${query}#Intent;scheme=moongrill;package=pk.moongrill.app;S.browser_fallback_url=${missing};end`;
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-4">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary font-semibold text-primary-foreground">{n}</span>
      <div className="min-w-0 flex-1 pt-1">
        <p className="font-semibold">{title}</p>
        <div className="mt-1 text-sm text-muted-foreground">{children}</div>
      </div>
    </li>
  );
}

function Android() {
  const { data, isLoading } = useQuery({ queryKey: ["mobile"], queryFn: erpApi.getMobile });
  const missing = new URLSearchParams(location.search).has("missing");
  return (
    <section className="rounded-2xl border bg-card p-6" data-testid="app-android">
      <h2 className="font-display text-3xl">Android phone</h2>
      {missing && <p role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">The app is not on this phone yet. Do steps 1 and 2 first.</p>}
      <ol className="mt-5 space-y-6">
        <Step n={1} title="Download the app">
          {data?.ready ? (
            <Button asChild className="mt-2 h-12 w-full rounded-full text-base"><a href={MOBILE_DOWNLOAD} data-testid="download-android"><Download className="mr-2 h-5 w-5" /> Download for Android</a></Button>
          ) : (
            <p>{isLoading ? "Loading..." : "The app is not ready to download yet. Please use the website for now."}</p>
          )}
        </Step>
        <Step n={2} title="Install it">
          <ul className="list-disc space-y-1 pl-4">
            <li>If the phone says the file might be harmful, tap <b className="text-foreground">Download anyway</b>. It says this for every app that is not from the Play Store.</li>
            <li>Open the file. The first time, tap <b className="text-foreground">Settings</b>, switch on <b className="text-foreground">Allow from this source</b>, and go back.</li>
            <li>Tap <b className="text-foreground">Install</b>.</li>
          </ul>
        </Step>
        <Step n={3} title="Open it">
          {onAndroid ? (
            <div className="mt-2 grid grid-cols-2 gap-2">
              <p className="col-span-2">Already installed? Tap how you will use it.</p>
              <Button variant="outline" className="h-12 rounded-full" onClick={() => openApp("/")} data-testid="open-guest">Order food</Button>
              <Button variant="outline" className="h-12 rounded-full" onClick={() => openApp("/admin")} data-testid="open-staff">I work here</Button>
            </div>
          ) : (
            <>Guests tap <b className="text-foreground">Order food</b>. Staff tap <b className="text-foreground">I work here</b> and use their normal login.</>
          )}
        </Step>
      </ol>
    </section>
  );
}

function Iphone() {
  return (
    <section className="rounded-2xl border bg-card p-6" data-testid="app-iphone">
      <h2 className="font-display text-3xl">iPhone</h2>
      <p className="mt-2 text-sm text-muted-foreground">On iPhone you add the app from Safari, without a download. Do these 4 steps.</p>
      <ol className="mt-5 space-y-6">
        <Step n={1} title="Open this page in Safari">Opened it by scanning the code? Tap the compass <Compass className="inline h-5 w-5 align-text-bottom text-foreground" aria-label="Safari" /> at the bottom of the screen. Already in Safari? Go to step 2.</Step>
        <Step n={2} title="Tap how you will use it">
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Button asChild variant="outline" className="h-12 rounded-full"><Link href="/">Order food</Link></Button>
            <Button asChild variant="outline" className="h-12 rounded-full"><Link href="/admin">I work here</Link></Button>
          </div>
        </Step>
        <Step n={3} title="Tap Share"><span className="inline-flex items-center gap-1.5">It looks like this: <Share className="h-5 w-5 text-foreground" aria-label="a box with an arrow going up" /></span></Step>
        <Step n={4} title="Tap Add to Home Screen">Scroll down the list if you do not see it. Then tap <b className="text-foreground">Add</b>. The Moon Grill icon is now on your phone.</Step>
      </ol>
    </section>
  );
}

function Scan() {
  // "localhost" means nothing to a phone. Only a signed-in Super Admin may see this computer's Wi-Fi address.
  const { data } = useQuery({ queryKey: ["desktop"], queryFn: erpApi.getDesktop, enabled: onThisComputer });
  const origin = !onThisComputer ? location.origin : data?.addresses[0] ? `http://${data.addresses[0]}${location.port ? `:${location.port}` : ""}` : null;
  return (
    <section className="flex flex-col items-center gap-5 rounded-2xl border bg-card p-6 text-center sm:flex-row sm:text-left lg:col-span-2" data-testid="app-scan">
      {origin ? <QrCode text={`${origin}/app`} className="h-44 w-44 shrink-0 rounded-xl border" /> : <Smartphone className="h-16 w-16 shrink-0 text-primary" />}
      <div>
        <h2 className="font-display text-3xl">Open this page on your phone</h2>
        {origin ? (
          <p className="mt-2 text-muted-foreground">Point the phone camera at the code, or type <b className="break-all text-foreground">{origin.replace("http://", "")}/app</b> in the phone browser.</p>
        ) : (
          <p className="mt-2 text-muted-foreground">To see the code for phones, sign in as Super Admin and open Desktop and phone app.</p>
        )}
      </div>
    </section>
  );
}

export default function GetApp() {
  return (
    <SiteLayout>
      <PageHead eyebrow="Phone app" title="Get the Moon Grill app" sub="Order food, book a table and track your order. Staff can sign in and work from it too." />
      <div className="mx-auto grid max-w-5xl gap-5 px-4 py-10 lg:grid-cols-2">
        {IN_PHONE_APP ? (
          <p className="rounded-2xl border bg-card p-8 text-center lg:col-span-2">You are already using the app.</p>
        ) : (
          <>
            {!onAndroid && !onIphone && <Scan />}
            {!onIphone && <Android />}
            {!onAndroid && <Iphone />}
          </>
        )}
      </div>
    </SiteLayout>
  );
}
