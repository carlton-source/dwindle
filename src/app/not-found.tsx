import { SiteFooter, SiteHeader } from "@/components/chrome";
import { NotASale } from "@/components/not-a-sale";

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-page px-4 pt-6 pb-16 sm:px-6 sm:pt-8">
        <NotASale title="There’s nothing at this address." body="The page may have moved, or the link is mistyped. The sale and its audit are a click away." />
      </main>
      <SiteFooter />
    </>
  );
}
