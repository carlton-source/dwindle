import { SiteFooter, SiteHeader } from "@/components/chrome";
import { CreateForm } from "./create-form";

export const metadata = {
  title: "Create a sale · Dwindle",
  description: "Start one supply on Base Sepolia and Unichain Sepolia at once. Reactive opens it on both chains.",
};

export default function CreatePage() {
  return (
    <>
      <SiteHeader current="create" />
      <main className="mx-auto max-w-page px-4 pt-6 pb-12 sm:px-6 sm:pt-8">
        <h1 className="text-h1 font-bold tracking-tight text-balance">Create a two-chain sale</h1>
        <p className="mt-2 max-w-[65ch] text-body text-pretty text-text-muted">
          You create it on one chain. Reactive Lasna registers it and opens it on the other with the same numbers, usually
          within a few seconds. From then on, one count decides every bid from both chains.
        </p>
        <CreateForm />
      </main>
      <SiteFooter />
    </>
  );
}
