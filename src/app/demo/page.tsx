import { DemoDoors } from "./_parts/Home";

export const metadata = { title: { absolute: "Demo · Sabilillah Sydney" } };

export default function DemoPage() {
  return (
    <div lang="en" className="sm:pt-2">
      <h1 className="display text-[2.25rem] text-balance sm:text-[3.3rem]">Try Sabilillah Sydney</h1>
      <p className="mt-4 max-w-[65ch] text-pretty text-ink-2">
        This site runs the rent of two shared houses, a duty roster for a masjid (mosque) and an assistant in its WhatsApp group. Here the people and payments are made up, so press
        anything: nothing is saved and no message is sent.
      </p>
      <p className="mt-1.5 max-w-[65ch] text-pretty text-ink-2">The screens open in Indonesian, as most people who use them see them; switch to English at the top. A note in English on each page says what to try.</p>
      <DemoDoors />
    </div>
  );
}
