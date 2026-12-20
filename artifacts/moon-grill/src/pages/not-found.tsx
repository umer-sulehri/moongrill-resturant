import { Link, useLocation } from "wouter";
import { SiteLayout, PageHead } from "@/components/site-layout";
import { IN_DESKTOP_APP } from "@/lib/staff";

const link = "rounded-full px-6 py-3 text-sm font-semibold";

export default function NotFound() {
  const [loc] = useLocation();
  if (IN_DESKTOP_APP || loc.startsWith("/admin"))
    return (
      <div className="grid min-h-[100dvh] place-items-center p-4 text-center">
        <div>
          <h1 className="font-display text-4xl">This page does not exist</h1>
          <Link href="/admin" className={`mt-6 inline-block bg-primary text-primary-foreground ${link}`}>Go to Home</Link>
        </div>
      </div>
    );
  return (
    <SiteLayout>
      <PageHead eyebrow="Page not found" title="We could not find this page" sub="The link may be old or typed wrong." />
      <div className="flex flex-wrap justify-center gap-3 px-4 py-12">
        <Link href="/menu" className={`bg-primary text-primary-foreground ${link}`}>See the menu</Link>
        <Link href="/track" className={`border ${link}`}>Track an order</Link>
        <Link href="/" className={`border ${link}`}>Go to Home</Link>
      </div>
    </SiteLayout>
  );
}
