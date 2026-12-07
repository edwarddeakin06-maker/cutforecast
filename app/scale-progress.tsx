"use client";

import { useEffect, useRef, useState } from "react";
import { Line } from "react-chartjs-2";
import dayjs from "dayjs";
import Link from "next/link";
import { dailyReadings, mergeReadings, parseReadings, recentAverage, type Reading } from "./scale-readings";
import { KG_PER_POUND } from "./forecast";

type Targets = { calories: number; protein: number; fat: number; carbs: number; changed?: boolean };
const storageKey = "cutforecast-scale-readings-v1";
const inputClass = "rounded-lg border border-zinc-600 bg-zinc-950 px-3 py-2 text-sm text-white";
const buttonClass = "rounded-lg bg-sky-400 px-4 py-2 text-sm font-bold text-zinc-950";

export function ScaleProgress({ imperial, estimate }: {
  imperial: boolean;
  estimate: (weight: number, bodyFat?: number) => Targets | null;
}) {
  const manualImport = useRef<HTMLDetailsElement>(null);
  const pasteAttempt = useRef(0);
  const previewPanel = useRef<HTMLDivElement>(null);
  const [pasting, setPasting] = useState(false);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  const [metric, setMetric] = useState<"weight" | "fat" | "muscle" | "water" | "bmi">("weight");
  const [confirmClear, setConfirmClear] = useState(false);
  const [review, setReview] = useState<ReturnType<typeof parseReadings> | null>(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
      if (Array.isArray(saved)) setReadings(saved);
    } catch { /* The import is usable when storage is blocked. */ }
  }, []);

  useEffect(() => {
    if (!review) return;
    previewPanel.current?.focus({ preventScroll: true });
    previewPanel.current?.scrollIntoView({ block: "nearest" });
  }, [review]);

  function save(items: Reading[]) {
    setReadings(items);
    try {
      localStorage.setItem(storageKey, JSON.stringify(items));
      return true;
    } catch {
      return false;
    }
  }

  function previewText(input: string) {
    setReview(null);
    setMessage("");
    if (input.length > 2_000_000) {
      setMessage("Choose a smaller text or CSV export (up to 2 MB).");
      return;
    }
    const { entries, skipped } = parseReadings(input);
    if (!entries.length) {
      if (manualImport.current) manualImport.current.open = true;
      setMessage(input.trim() ? "No weigh-in found. Copy the email body including the Date and Weight lines, then paste it in the box below." : "Safari returned no text. Touch and hold the box below, then tap Paste.");
      return;
    }
    const profileNames = new Set([...readings, ...entries].flatMap(entry => entry.userName ? [entry.userName.toLowerCase()] : []));
    if (profileNames.size > 1) {
      setMessage("These readings contain different INSMART names. Copy one person’s readings that match the history saved in this browser.");
      return;
    }
    setReview({ entries: mergeReadings([], entries), skipped });
  }

  function acceptReadings() {
    if (!review) return;
    const { entries, skipped } = review;
    const saved = save(mergeReadings(readings, entries));
    setReview(null);
    setConfirmClear(false);
    setText("");
    setMessage(`${entries.length} reading(s) imported.${skipped ? ` ${skipped} invalid record(s) skipped.` : ""}${saved ? "" : " Browser storage is unavailable. Keep your export."}`);
  }

  const latest = readings.at(-1);
  const daily = dailyReadings(readings).slice(-90);
  const average = recentAverage(readings, dayjs().format("YYYY-MM-DD"));
  const targets = average ? estimate(average.weight, average.fat) : null;
  const weightUnit = imperial ? "lb" : "kg";
  const toDisplay = (value: number, type: typeof metric) =>
    imperial && (type === "weight" || type === "muscle") ? value / KG_PER_POUND : value;
  function measurementCards(item: Reading) {
    return [
      ["Weight", toDisplay(item.weight, "weight").toFixed(1) + " " + weightUnit],
      ["BMI", item.bmi?.toString()],
      ["Body fat", item.fat === undefined ? undefined : item.fat + "%"],
      ["Muscle mass", item.muscle === undefined ? undefined : toDisplay(item.muscle, "muscle").toFixed(1) + " " + weightUnit],
      ["Body type", item.bodyType],
    ];
  }
  const metrics = { weight: "Weight", fat: "Body fat", muscle: "Muscle mass", water: "Body water", bmi: "BMI" };
  const unit = metric === "weight" || metric === "muscle" ? weightUnit : metric === "bmi" ? "" : "%";
  const data = daily.map(item => {
    const value = item[metric];
    return value === undefined ? null : Math.round(toDisplay(value, metric) * 100) / 100;
  });

  return (
    <section id="scale-progress" className="rounded-2xl border border-white/10 bg-zinc-900 p-5 sm:p-7">
      <h2 className="text-xl font-semibold">Scale progress</h2>
      <p className="mt-2 max-w-2xl text-sm text-zinc-300">Copy the weigh-in text from INSMART Health, then paste it here to update your progress.</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" className={buttonClass} disabled={pasting} onClick={async () => {
          const attempt = ++pasteAttempt.current;
          setPasting(true);
          setMessage("Waiting for Safari to paste the readings…");
          const timeout = window.setTimeout(() => {
            if (attempt !== pasteAttempt.current) return;
            pasteAttempt.current++;
            setPasting(false);
            if (manualImport.current) manualImport.current.open = true;
            setMessage("Safari did not return text. Touch and hold the box below, then tap Paste.");
          }, 12000);
          try {
            const clipboardText = await navigator.clipboard.readText();
            if (attempt === pasteAttempt.current) previewText(clipboardText);
          } catch {
            if (attempt === pasteAttempt.current) {
              if (manualImport.current) manualImport.current.open = true;
              setMessage("Touch and hold the box below, then tap Paste.");
            }
          } finally {
            window.clearTimeout(timeout);
            if (attempt === pasteAttempt.current) setPasting(false);
          }
        }}>{pasting ? "Waiting for paste…" : "Paste readings"}</button>
        <Link href="/iphone-scale-setup" className="text-sm text-sky-300 underline">iPhone instructions</Link>
      </div>
      <p role="status" className="mt-3 text-sm text-sky-200">{message}</p>
      <details ref={manualImport} className="mt-4 rounded-xl border border-zinc-700 p-3">
        <summary className="cursor-pointer font-semibold">Paste into a text box</summary>
        <label className="mt-4 block text-sm font-medium" htmlFor="scale-text">INSMART export text</label>
        <textarea id="scale-text" rows={4} maxLength={2000000} className={`${inputClass} mt-2 w-full`} value={text} onChange={event => { setText(event.target.value); setReview(null); setMessage(""); }} onPaste={event => {
          const value = event.clipboardData.getData("text/plain");
          if (!value || value.length > 2_000_000) return;
          event.preventDefault();
          pasteAttempt.current++;
          setPasting(false);
          setText(value);
          previewText(value);
        }} />
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" className={buttonClass} disabled={!text.trim()} onClick={() => previewText(text)}>Preview readings</button>

        </div>
      </details>
      {review && (
        <div ref={previewPanel} tabIndex={-1} className="mt-4 rounded-xl border border-sky-400/35 p-4" aria-label="Review scale readings">
          <h3 className="font-semibold">Use these readings?</h3>
          <p className="mt-1 text-sm text-zinc-300">{review.entries.length} measurement(s) ready. Latest: {review.entries.at(-1)?.date.slice(0, 10)}.
            {review.skipped ? " " + review.skipped + " invalid record(s) skipped." : ""}
          </p>
          <ul className="mt-3 divide-y divide-zinc-700 text-sm text-zinc-300">
            {review.entries.slice(-3).reverse().map(item => (
              <li key={item.date} className="py-2">
                <p className="font-medium text-white">{item.userName ? item.userName + " · " : ""}<time dateTime={item.date}>{dayjs(item.date).format("D MMM YYYY, HH:mm")}</time></p>
                <p>{measurementCards(item).flatMap(([label, value]) => value === undefined ? [] : [label + " " + value]).join(" · ")}</p>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex gap-3">
            <button type="button" className={buttonClass} onClick={acceptReadings}>Use readings</button>
            <button type="button" className="text-sm underline" onClick={() => setReview(null)}>Cancel</button>
          </div>
        </div>
      )}
      <details className="mt-4 rounded-xl border border-zinc-700 p-3">
        <summary className="cursor-pointer text-sm font-medium text-zinc-300">Upload a file instead</summary>
        <div className="mt-2">
          <label className="text-sm text-zinc-300">Import a text or CSV file
            <input type="file" accept=".txt,.csv,.tsv,text/plain,text/csv" className="mt-1 block max-w-full text-xs" onChange={async event => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              if (file.size > 2_000_000) return setMessage("Choose a smaller text or CSV export (up to 2 MB).");
              try { previewText(await file.text()); }
              catch { setMessage("This file could not be read. Try pasting its text instead."); }
            }} />
          </label>
        </div>
      </details>
      {latest && (
        <>
          <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-sm text-zinc-400">Latest scale reading</p>
              {latest.userName && <p className="text-lg font-semibold">{latest.userName}</p>}
              <time dateTime={latest.date} className="text-sm text-zinc-300">{dayjs(latest.date).format("D MMM YYYY, HH:mm")}</time>
            </div>
            <label className="grid gap-1 text-xs text-zinc-300">Chart measurement
              <select className={inputClass} value={metric} onChange={event => setMetric(event.target.value as typeof metric)}>
                {Object.entries(metrics).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {measurementCards(latest).map(([label, value]) => (
              <div key={label} className="rounded-lg border border-zinc-700 bg-zinc-950 p-3">
                <dt className="text-xs text-zinc-400">{label}</dt>
                <dd className="mt-1 break-words font-semibold text-white">{value ?? "—"}</dd>
              </div>
            ))}
          </dl>
          {latest.bodyType && <p className="mt-2 text-xs text-zinc-400">Body type is the label supplied by INSMART for this reading.</p>}
          {data.some(value => value !== null) ? (
            <div className="mt-4 h-56">
              <Line aria-label={`${metrics[metric]} history`} role="img" data={{
                labels: daily.map(item => dayjs(item.date).format("D MMM YY")),
                datasets: [{ label: metrics[metric], data, borderColor: "#7dd3fc", backgroundColor: "#7dd3fc", spanGaps: true, pointRadius: 2 }],
              }} options={{
                responsive: true, maintainAspectRatio: false,
                plugins: { legend: { display: false }, tooltip: { callbacks: { label: context => `${context.parsed.y} ${unit}` } } },
                scales: { x: { ticks: { color: "#a1a1aa", maxTicksLimit: 6 } }, y: { ticks: { color: "#d4d4d8" }, title: { display: Boolean(unit), text: unit, color: "#d4d4d8" } } },
              }} />
            </div>
          ) : <p className="mt-5 text-sm text-zinc-400">Your imported readings don’t include {metrics[metric].toLowerCase()}.</p>}
          <div className="mt-5 rounded-xl border border-sky-400/20 bg-sky-400/5 p-4">
            <h3 className="font-semibold">Daily targets from your trend</h3>
            {average && targets ? (
              <>
                <p className="mt-1 text-sm text-zinc-300">Based on {average.days} days of readings in the last seven days and the activity and pace in Your Stats. Your estimated average is {toDisplay(average.weight, "weight").toFixed(1)} {weightUnit}{average.fat === undefined ? "." : ` at ${average.fat.toFixed(1)}% body fat.`}</p>
                <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[[targets.calories, "kcal/day"], [targets.protein, "g protein"], [targets.fat, "g fat"], [targets.carbs, "g carbs"]].map(([value, label]) =>
                    <div key={label}><dt className="text-xs text-zinc-400">{label}</dt><dd className="text-xl font-semibold">{value}</dd></div>
                  )}
                </dl>
                {targets.changed && <p className="mt-2 text-xs text-zinc-400">The estimated deficit was limited to stay within the calculator’s supported range.</p>}
              </>
            ) : <p className="mt-2 text-sm text-zinc-300">{average ? "Complete the adult profile and a supported goal in Your Stats to estimate targets." : "Import readings from at least three different days within the last week to estimate targets."}</p>}
            <p className="mt-2 text-xs text-zinc-400">Body-fat readings from a scale can vary with hydration. Estimates update here as you add readings.</p>
          </div>
          <details className="mt-4 text-sm">
            <summary className="cursor-pointer text-zinc-300">Recent readings</summary>
            <ul className="mt-2 divide-y divide-zinc-700">
              {readings.slice(-12).reverse().map(item => (
                <li key={item.date} className="py-2 text-zinc-300">
                  <time dateTime={item.date}>{item.date.replace("T", " ")}</time>
                  {" · "}{toDisplay(item.weight, "weight").toFixed(1)} {weightUnit}
                  {item.fat !== undefined && ` · body fat ${item.fat}%`}
                  {item.muscle !== undefined && ` · muscle ${toDisplay(item.muscle, "muscle").toFixed(1)} ${weightUnit}`}
                  {item.water !== undefined && ` · water ${item.water}%`}
                  {item.bmi !== undefined && ` · BMI ${item.bmi}`}{item.bodyType && " · " + item.bodyType}
                </li>
              ))}
            </ul>
          </details>
          <button type="button" className="mt-4 text-sm text-zinc-300 underline" onClick={() => {
            if (!confirmClear) return setConfirmClear(true);
            const saved = save([]);
            setConfirmClear(false);
            setMessage(saved ? "Scale history cleared from this browser." : "Could not clear saved history. Check your browser storage settings.");
          }}>{confirmClear ? "Confirm clear scale history" : "Clear scale history"}</button>
          {confirmClear && <button type="button" className="ml-4 text-sm underline" onClick={() => setConfirmClear(false)}>Cancel</button>}
        </>
      )}
    </section>
  );
}
