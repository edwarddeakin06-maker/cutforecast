import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Set up INSMART on iPhone",
  description: "Set up a confirmation-based handoff from INSMART Health to CutForecast.",
  alternates: { canonical: "/iphone-scale-setup" },
};

export default function IPhoneScaleSetup() {
  return (
    <main className="mx-auto max-w-2xl space-y-7 px-5 py-10 text-zinc-100">
      <Link href="/#scale-progress" className="text-sky-300 underline">Back to Scale progress</Link>
      <h1 className="text-3xl font-bold">Set up INSMART on iPhone</h1>
      <p>After a weigh-in, leaving INSMART can trigger an iPhone confirmation. The shortcut copies recent Apple Health readings and opens CutForecast so you can review and use them.</p>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Allow INSMART to save your readings</h2>
        <ol className="list-decimal space-y-2 pl-5 text-zinc-300">
          <li>In Apple Health, open your profile, then Apps or Apps and Services, and select INSMART Health. Allow it to write Weight and Body Fat Percentage. If INSMART isn’t listed, open INSMART and enable Apple Health there first.</li>
          <li>Weigh yourself in INSMART. Wait for both readings to appear. In Apple Health, check Body Measurements for a Weight and Body Fat Percentage entry with the same date.</li>
          <li>In CutForecast, fill in Your Stats once so the daily plan has your age, height, activity and goal. The handoff carries measurements from the scale.</li>
        </ol>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Create the shortcut</h2>
        <ol className="list-decimal space-y-2 pl-5 text-zinc-300">
          <li>In Shortcuts, create a shortcut called <strong>Open my daily cut plan</strong>. Add <strong>Find Health Samples</strong> for Weight, with a start date in the last seven days. If the action offers a source filter and you use more than one scale or app, choose INSMART Health.</li>
          <li>Add <strong>Repeat with Each</strong> on the results. Inside the repeat, format the sample’s Start Date with <strong>Format Date</strong>, using custom format <code>yyyy-MM-dd HH:mm:ss</code>. Add a Text action as the last action in the repeat. Use the formatted date and sample’s Value as magic variables. Include the unit if the value is only a number.</li>
        </ol>
        <pre className="overflow-x-auto rounded-lg bg-zinc-900 p-3 text-sm">W|2026-12-07 07:30:00|89.9 kg</pre>
        <ol start={3} className="list-decimal space-y-2 pl-5 text-zinc-300">
          <li>Use <strong>Combine Text</strong> on the repeat results with New Lines. Keep that output as Weight Rows. Repeat the same process for Body Fat Percentage. Use <code>F</code> for those rows and keep that output as Fat Rows. Both <code>25.1%</code> and <code>0.251</code> are accepted.</li>
        </ol>
        <pre className="overflow-x-auto rounded-lg bg-zinc-900 p-3 text-sm">F|2026-12-07 07:30:00|25.1%</pre>
        <ol start={4} className="list-decimal space-y-2 pl-5 text-zinc-300">
          <li>Add one Text action with Weight Rows and Fat Rows on separate lines. Add <strong>Copy to Clipboard</strong> and pass it that text. Turn on <strong>Local Only</strong> if Shortcuts offers it. Add <strong>Open URLs</strong> with <code>https://cutforecast.com/#scale-progress</code>.</li>
          <li>Run the shortcut once in Shortcuts to grant read permission for Weight and Body Fat Percentage. In CutForecast, tap <strong>Review copied readings</strong>, allow Paste if asked, then tap <strong>Use readings</strong>. If Safari offers the Paste menu inside the text box, use it and choose <strong>Preview readings</strong>.</li>
        </ol>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Ask after leaving INSMART</h2>
        <p className="text-zinc-300">In Shortcuts, open Automation and add an App automation for INSMART Health. Choose <strong>Is Closed</strong> and <strong>Run After Confirmation</strong> (or keep Ask Before Running on). Select <strong>Open my daily cut plan</strong>. After a weigh-in, wait for INSMART to show the measurements, then switch away and approve the notification.</p>
        <p className="text-zinc-300">The trigger is leaving INSMART, so you may also get a prompt after opening it for other reasons. With three or more measurement days in the last week, CutForecast can show estimated calories and macros.</p>
        <ul className="space-y-1 text-sm text-sky-300">
          <li><a className="underline" href="https://support.apple.com/guide/shortcuts/setting-triggers-apde31e9638b/ios">Apple Shortcuts app triggers</a></li>
          <li><a className="underline" href="https://support.apple.com/guide/shortcuts/enable-or-disable-a-personal-automation-apd602971e63/ios">Apple confirmation settings</a></li>
        </ul>
      </section>
    </main>
  );
}
