import { KG_PER_POUND } from "./forecast";

export type Reading = {
  date: string;
  weight: number;
  fat?: number;
  muscle?: number;
  water?: number;
  bmi?: number;
};

export const READING_LIMIT = 4000;

const datePattern = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d\d)(?::(\d\d))?)?$/;

function normaliseDate(input: string) {
  const parts = datePattern.exec(input.trim());
  if (!parts) return null;
  const [, y, m, d, hh = "0", mm = "0", ss = "0"] = parts;
  const values = [y, m, d, hh, mm, ss].map(Number);
  const [year, month, day, hour, minute, second] = values;
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (year < 1980 || date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month ||
      date.getUTCDate() !== day || hour > 23 || minute > 59 || second > 59) return null;
  return date.toISOString().slice(0, 19);
}

function valueInRange(input: string | undefined, min: number, max: number, multiplier = 1) {
  const match = input?.trim().match(/^(\d+(?:[.,]\d+)?)(?![\d.,])/);
  if (!match) return undefined;
  const value = Number(match[1].replace(",", ".")) * multiplier;
  return value >= min && value <= max ? Math.round(value * 100) / 100 : undefined;
}

function measurement(dateText: string, weightText: string, unit: string, fat?: string, muscle?: string, water?: string, bmi?: string): Reading | null {
  const date = normaliseDate(dateText);
  const multiplier = /\b(?:lb|lbs|pounds?)\b/i.test(weightText.replace(/(\d)(lb|st)\b/i, "$1 $2")) || unit === "lb" ? KG_PER_POUND :
    /\bst\b/i.test(weightText.replace(/(\d)st\b/i, "$1 st")) || unit === "st" ? KG_PER_POUND * 14 : 1;
  const weight = valueInRange(weightText, 20, 350, multiplier);
  if (!date || weight === undefined) return null;
  const muscleMultiplier = /lbs?/i.test(muscle ?? "") ? KG_PER_POUND : 1;
  return {
    date, weight,
    fat: valueInRange(fat, 1, 80),
    muscle: valueInRange(muscle, 1, 250, muscleMultiplier),
    water: valueInRange(water, 10, 85),
    bmi: valueInRange(bmi, 8, 100),
  };
}

function shortcutReadings(lines: string[]) {
  const entries: Reading[] = [];
  const fats: { date: string; value: number }[] = [];
  let skipped = 0;
  for (const line of lines) {
    if (!line.trim()) continue;
    const [kind, rawDate = "", text = ""] = line.trim().split("|");
    const date = normaliseDate(rawDate);
    if (date && kind === "W" && /(?:kg|lbs?|st)\s*$/i.test(text)) {
      const entry = measurement(rawDate, text, "");
      if (entry) { entries.push(entry); continue; }
    }
    if (date && kind === "F") {
      const number = Number(text.trim().replace(",", ".").replace(/%$/, ""));
      const value = !text.includes("%") && number > 0 && number < 1 ? number * 100 : number;
      if (Number.isFinite(value) && value >= 1 && value <= 80) {
        fats.push({ date, value: Math.round(value * 100) / 100 });
        continue;
      }
    }
    skipped++;
  }

  const byDay = new Map<string, { date: string; value: number }[]>();
  for (const fat of fats) {
    const day = fat.date.slice(0, 10);
    const group = byDay.get(day) ?? [];
    group.push(fat);
    byDay.set(day, group);
  }
  for (const entry of entries) {
    let difference = 15 * 60 * 1000 + 1;
    for (const fat of byDay.get(entry.date.slice(0, 10)) ?? []) {
      const delta = Math.abs(Date.parse(entry.date + "Z") - Date.parse(fat.date + "Z"));
      if (delta < difference) {
        entry.fat = fat.value;
        difference = delta;
      }
    }
  }
  return { entries, skipped };
}

/** Parse a labelled INSMART text export or a CSV/TSV with readable column names. */
export function parseReadings(text: string) {
  const cleanText = text.replace(/[\u200B\u200E\u200F\uFEFF]/g, "").replace(/\r\n?|\u2028|\u2029/g, "\n")
    .replace(/^[ \t]*(?:>[ \t]*)+/gm, "").replaceAll("：", ":");
  const lines = cleanText.split("\n");
  if (lines.some(line => /^\s*[WF]\|/.test(line))) return shortcutReadings(lines);
  const entries: Reading[] = [];
  let skipped = 0;

  if (lines.some(line => /^\s*(date|time)\s*:/i.test(line))) {
    const chunks = cleanText.split(/(?:^|\r?\n)(?=\s*(?:date|time)\s*:)/i);
    for (const chunk of chunks) {
      const fields = new Map(Array.from(chunk.matchAll(/^\s*([^:\r\n]+):[ \t]*(.+)$/gm), match => [match[1].trim().toLowerCase(), match[2].trim()]));
      if (!fields.has("date") && !fields.has("time")) continue;
      const entry = measurement(fields.get("date") ?? fields.get("time") ?? "", fields.get("weight") ?? "", "",
        fields.get("fat rate") ?? fields.get("body fat"), fields.get("muscle mass"), fields.get("body water"), fields.get("bmi"));
      if (entry) entries.push(entry); else skipped++;
    }
  } else {
    const header = lines.findIndex(line => /date|time/i.test(line) && /weight/i.test(line));
    if (header < 0) return {entries, skipped};
    const delimiter = lines[header].includes("\t") ? "\t" : lines[header].includes(";") ? ";" : ",";
    function cells(line: string) {
      const result: string[] = [""];
      let quoted = false;
      for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (char === '"') {
          if (quoted && line[i + 1] === '"') { result[result.length - 1] += '"'; i++; }
          else quoted = !quoted;
        } else if (char === delimiter && !quoted) result.push("");
        else result[result.length - 1] += char;
      }
      return result.map(cell => cell.trim());
    }
    const columns = cells(lines[header]).map(value => value.toLowerCase().replace(/[_-]/g, " "));
    const date = columns.findIndex(value => /^(measurement )?(date|time|timestamp)\b/.test(value));
    const weight = columns.findIndex(value => /^(body )?weight\b/.test(value));
    if (date < 0 || weight < 0) return {entries, skipped};
    const fat = columns.findIndex(value => /^(body fat|fat rate|fat percent)\b/.test(value));
    const muscle = columns.findIndex(value => /^muscle mass\b/.test(value));
    const water = columns.findIndex(value => /^body water\b/.test(value));
    const bmi = columns.findIndex(value => /^bmi\b/.test(value));
    const unit = /\b(?:lb|lbs|pounds?)\b/.test(columns[weight]) ? "lb" : /\bst\b/.test(columns[weight]) ? "st" : "kg";
    for (const line of lines.slice(header + 1)) {
      if (!line.trim()) continue;
      const row = cells(line);
      const muscleText = muscle >= 0 && /\blbs?\b/.test(columns[muscle]) ? row[muscle] + " lb" : row[muscle];
      const entry = measurement(row[date] ?? "", row[weight] ?? "", unit, row[fat], muscleText, row[water], row[bmi]);
      if (entry) entries.push(entry); else skipped++;
    }
  }

  return {entries, skipped};
}

export function mergeReadings(previous: Reading[], incoming: Reading[]) {
  const readings = new Map(previous.map(item => [item.date, item]));
  for (const entry of incoming) {
    const prior = readings.get(entry.date);
    readings.set(entry.date, prior ? {
      ...entry,
      fat: entry.fat ?? prior.fat,
      muscle: entry.muscle ?? prior.muscle,
      water: entry.water ?? prior.water,
      bmi: entry.bmi ?? prior.bmi,
    } : entry);
  }
  return Array.from(readings.values()).sort((a, b) => a.date.localeCompare(b.date)).slice(-READING_LIMIT);
}

export function dailyReadings(items: Reading[]) {
  const days = new Map<string, Reading>();
  for (const item of items) days.set(item.date.slice(0, 10), item);
  return Array.from(days.values());
}

export function recentAverage(items: Reading[], today: string) {
  const todayTime = Date.parse(today);
  const dates = dailyReadings(items).filter(item => {
    const age = (todayTime - Date.parse(item.date.slice(0, 10))) / 86400000;
    return age >= 0 && age < 7;
  });
  if (dates.length < 3) return null;
  const fats = dates.flatMap(item => item.fat === undefined ? [] : [item.fat]);
  return {
    days: dates.length,
    weight: dates.reduce((sum, item) => sum + item.weight, 0) / dates.length,
    fat: fats.length >= 3 ? fats.reduce((sum, value) => sum + value, 0) / fats.length : undefined,
  };
}
