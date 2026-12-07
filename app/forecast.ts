/** A bounded, deterministic trend estimate in kilograms. */
export const MAX_FORECAST_WEEKS = 520;
export const MIN_FORECAST_CALORIES = 1200;
export const KG_PER_POUND = 0.45359237;

export function estimateMaintenance(weight: number, height: number, age: number, sex: string, days: number, steps: number, extraCalories: number) {
  const resting = 10 * weight + 6.25 * height - 5 * age + (sex === "male" ? 5 : -161);
  const activity = days === 0 ? 1.2 : days <= 3 ? 1.375 : days <= 5 ? 1.55 : 1.725;
  return Math.round(resting * activity + (steps - 8000) * 0.04 + extraCalories);
}

export function generateTrend(start: number, target: number, weeklyLoss: number, bodyFat: number, startingCut: boolean, maxWeeks = MAX_FORECAST_WEEKS) {
  if (![start, target, weeklyLoss, bodyFat].every(Number.isFinite) || weeklyLoss <= 0 || target <= 0) return null;
  if (start <= target) return [];

  const nominalWeeks = (start - target) / weeklyLoss;
  if (nominalWeeks > maxWeeks / 0.65) return null;
  const waterDrop = !startingCut ? 0 : bodyFat > 25 ? 1.2 : bodyFat > 20 ? 0.9 : bodyFat > 15 ? 0.6 : bodyFat > 12 ? 0.3 : 0;
  const trend: number[] = [];
  let tissueWeight = start;

  for (let week = 0; week < maxWeeks; week++) {
    const timeEffect = 1 - Math.min(1, week / nominalWeeks) * 0.15;
    const sizeEffect = tissueWeight / start;
    tissueWeight -= weeklyLoss * timeEffect * sizeEffect;
    // Water shifts change the estimate on the scale, independently of tissue loss.
    const projected = tissueWeight - waterDrop * (week === 0 ? 1 : 1.4);
    if (projected <= target) {
      trend.push(target);
      return trend;
    }
    trend.push(Math.max(target, Math.round(projected * 100) / 100));
  }

  return null;
}

export function forecastMilestones(trend: number[]) {
  const count = Math.min(3, trend.length);
  return Array.from({ length: count }, (_, index) => trend[Math.round(((index + 1) / count) * trend.length) - 1]);
}

export function validateTarget(start: number, target: number, height: number, targetBodyFat: number, sex: string) {
  if (!Number.isFinite(target) || target < 35 || target >= start) {
    return "Choose a goal weight below your current weight and at least 35 kg.";
  }
  if (target / (height / 100) ** 2 < 18.5) {
    return "That goal would put your estimated BMI below 18.5. Choose a higher target weight.";
  }
  if (!Number.isFinite(targetBodyFat) || targetBodyFat < (sex === "female" ? 14 : 6)) {
    return "That goal is below the body-fat range supported by this calculator. Choose a less aggressive goal.";
  }
  return "";
}
