import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Import INSMART readings on iPhone",
  description: "Copy a weigh-in from INSMART Health and import it into CutForecast.",
  alternates: { canonical: "/iphone-scale-setup" },
};

export default function IPhoneScaleSetup() {
  return (
    <main className="mx-auto max-w-xl space-y-6 px-5 py-10 text-zinc-100">
      <h1 className="text-3xl font-bold">Import your INSMART weigh-in</h1>
      <ol className="list-decimal space-y-4 pl-5 text-zinc-200">
        <li>In <strong>INSMART Health</strong>, open <strong>Curve</strong> and find the history or share icon. Share the readings as text. Use <strong>Copy</strong> if it appears. If INSMART opens an email draft, copy the readings from the draft and close it without sending.</li>
        <li>Open <strong>Scale progress</strong> in CutForecast and tap <strong>Paste readings</strong>. If Safari shows a <strong>Paste</strong> prompt, tap it.</li>
        <li>Check the preview and tap <strong>Use readings</strong>. CutForecast uses your saved profile and at least three days of readings in the past week to estimate daily targets.</li>
      </ol>
      <Link href="/#scale-progress" className="inline-flex rounded-lg bg-sky-400 px-4 py-3 font-bold text-zinc-950">Open Scale progress</Link>
      <p className="text-sm text-zinc-400">Apple Health permissions require an iPhone app with HealthKit. CutForecast’s website imports only the readings you choose to share.</p>
    </main>
  );
}
