"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useRef, useEffect } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { Line } from "react-chartjs-2";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend,
  type Plugin,
} from "chart.js";
import dayjs from "dayjs";
import { ScaleProgress } from "./scale-progress";
import { dailyReadings, recentAverage, type Reading } from "./scale-readings";
import { estimateMaintenance, forecastMilestones, generateTrend, KG_PER_POUND, MAX_FORECAST_WEEKS, MIN_FORECAST_CALORIES, validateTarget } from "./forecast";

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Tooltip,
  Legend
);
const hoverLine: Plugin<"line"> = {
  id: "hoverLine",
  afterDraw(chart) {
    if (chart.tooltip && chart.tooltip.dataPoints?.length) {
      const ctx = chart.ctx;
      const activePoint = chart.tooltip.dataPoints[0];
      const x = activePoint.element.x;
      const topY = chart.scales.y.top;
      const bottomY = chart.scales.y.bottom;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x, topY);
      ctx.lineTo(x, bottomY);
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(255,255,255,0.3)";
      ctx.stroke();
      ctx.restore();
    }
  },
};

type ResultsType = {
  targetWeight: string;
  scaleSignature?: string;
  weeksToGoal: number;
  trend: number[];
  proteinTarget: number;
  fatTarget: number;
  carbTarget: number;
  suggestedCalories: number;
  targetBF: number;
  weeklyLossKg: number;
  pace: "Sustainable" | "Ambitious" | "Aggressive";
};

type CheckIn = {
  id: string;
  week_number: number;
  weight_kg: number;
  created_at: string;
};

type WeeklyHabits = {
  calories: boolean;
  protein: boolean;
  steps: boolean;
  training: boolean;
};

type SavedPlan = {
  weight?: string; bodyFat?: string; trainingDays?: string; goalSpeed?: string; stepTarget?: number | null; results?: ResultsType | null;
  targetBodyFat?: string; sex?: string; height?: string; age?: string; weightUnit?: string; heightUnit?: string;
  weightSt?: string; weightLb?: string; heightFt?: string; heightIn?: string; goalDate?: string | null; milestones?: number[];
  customCalories?: string; customProtein?: string; maintenanceCalories?: number | null; dailyDeficitValue?: number | null;
  weeklyLossValue?: number | null; customSteps?: number | null; extraExerciseCalories?: number; startingCut?: boolean;
  checkins?: CheckIn[]; weeklyHabits?: WeeklyHabits;
};

const defaultWeeklyHabits: WeeklyHabits = {
  calories: false,
  protein: false,
  steps: false,
  training: false,
};

type AnalyticsWindow = Window & {
  gtag?: (command: "event", eventName: string, parameters?: Record<string, string | number | boolean>) => void;
};

export default function Home({ embedded = false, goalAmountKg }: { embedded?: boolean; goalAmountKg?: number }) {
  const chartRef = useRef<ChartJS<"line"> | null>(null);
  const dragStartTrendRef = useRef<number[] | null>(null);
  const dragStartDateRef = useRef<string | null>(null);
  const pathname = usePathname();
  const pageCopy = {
    "/body-fat-calculator": {
      title: "Body Fat Calculator",
      description: "Estimate the target weight, calorie target, macros, and timeline that fit your goal body-fat percentage.",
    },
    "/calorie-deficit-calculator": {
      title: "Calorie Deficit Calculator",
      description: "Build a practical calorie deficit, see your macro targets, and forecast a realistic fat-loss timeline.",
    },
    "/how-long-to-lose-weight": {
      title: "How Long To Lose Weight?",
      description: "Estimate how long your goal could take using your current body composition, activity, and preferred pace.",
    },
    "/weight-loss-calculator": {
      title: "Weight Loss Calculator",
      description: "Get a calorie target, macro split, goal date, and realistic weight-loss forecast tailored to your cut.",
    },
  }[pathname] ?? {
    title: "Weight Loss Calculator",
    description: "Predict how long it will take to reach your goal body fat using calorie deficits, training frequency and realistic fat-loss modelling. Explore how changes to activity or scale weight could affect your estimated timeline.",
  };

  const [weight, setWeight] = useState("");
  const [bodyFat, setBodyFat] = useState("");
  const [trainingDays, setTrainingDays] = useState("");
  const [goalSpeed, setGoalSpeed] = useState("moderate");
  const [stepTarget, setStepTarget] = useState<number | null>(null);
  const [results, setResults] = useState<ResultsType | null>(null);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [targetBodyFat, setTargetBodyFat] = useState("");
  const [sex, setSex] = useState("");
  const [height, setHeight] = useState("");
  const [age, setAge] = useState("");
  const [weightUnit, setWeightUnit] = useState("kg");
  const [heightUnit, setHeightUnit] = useState("cm");
  const [weightSt, setWeightSt] = useState("");
  const [weightLb, setWeightLb] = useState("");
  const [heightFt, setHeightFt] = useState("");
  const [heightIn, setHeightIn] = useState("");
  const [goalDate, setGoalDate] = useState<string | null>(null);
  const [milestones, setMilestones] = useState<number[]>([]);
  const [cheatImpact, setCheatImpact] = useState<number | null>(null);
  const shareCardRef = useRef<HTMLDivElement>(null);
  const [customCalories, setCustomCalories] = useState("");
  const [customProtein, setCustomProtein] = useState("");
  const [maintenanceCalories, setMaintenanceCalories] = useState<number | null>(null);
  const [sliderColor, setSliderColor] = useState("green");
  const [dailyDeficitValue, setDailyDeficitValue] = useState<number | null>(null);
  const [weeklyLossValue, setWeeklyLossValue] = useState<number | null>(null);
  const [customSteps, setCustomSteps] = useState<number | null>(null);
  const [extraExerciseCalories, setExtraExerciseCalories] = useState(0);
  const [scenarioInput, setScenarioInput] = useState("");
  const [scenarioMessage, setScenarioMessage] = useState("");
  const [startingCut, setStartingCut] = useState(true);
  const [validationError, setValidationError] = useState("");
  const [checkInWeek, setCheckInWeek] = useState(1);
  const [checkInWeight, setCheckInWeight] = useState("");
  const [checkInMessage, setCheckInMessage] = useState("");
  const [checkins, setCheckins] = useState<CheckIn[]>([]);
  const [scaleReadings, setScaleReadings] = useState<Reading[]>([]);
  const scaleMigrationDone = useRef(false);
  const [weeklyHabits, setWeeklyHabits] = useState<WeeklyHabits>(defaultWeeklyHabits);
  const [hydrated, setHydrated] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [cloudReadyFor, setCloudReadyFor] = useState<string | null>(null);
  const [syncMessage, setSyncMessage] = useState("");
  const [shareMessage, setShareMessage] = useState("");
  // 🔥 Default empty graph

  const parsedGoalDate = dayjs(goalDate);
  const startDate = results && parsedGoalDate.isValid() ? parsedGoalDate.subtract(results.weeksToGoal, "week") : dayjs();
  const latestCheckin = checkins[checkins.length - 1];
  const restorePlan = (data: SavedPlan) => {
    setWeight(data.weight ?? "");
    setBodyFat(data.bodyFat ?? "");
    setTrainingDays(data.trainingDays ?? "");
    setSex(data.sex ?? "");
    setHeight(data.height ?? "");
    setAge(data.age ?? "");
    setGoalSpeed(data.goalSpeed ?? "moderate");
    setTargetBodyFat(data.targetBodyFat ?? "");
    setWeightUnit(data.weightUnit ?? "kg");
    setHeightUnit(data.heightUnit ?? "cm");
    setWeightSt(data.weightSt ?? "");
    setWeightLb(data.weightLb ?? "");
    setHeightFt(data.heightFt ?? "");
    setHeightIn(data.heightIn ?? "");
    setCustomCalories(data.customCalories ?? "");
    setCustomProtein(data.customProtein ?? "");
    setStepTarget(data.stepTarget ?? null);
    setCustomSteps(data.customSteps ?? null);
    setMaintenanceCalories(data.maintenanceCalories ?? null);
    setExtraExerciseCalories(data.extraExerciseCalories ?? 0);
    setStartingCut(data.startingCut ?? true);
    setResults(data.results ?? null);
    setGoalDate(data.goalDate ?? null);
    setMilestones(data.milestones ?? []);
    setDailyDeficitValue(data.dailyDeficitValue ?? null);
    setWeeklyLossValue(data.weeklyLossValue ?? null);
    setCheckins(data.checkins ?? []);
    setWeeklyHabits(data.weeklyHabits ?? defaultWeeklyHabits);
  };

  const trackEvent = (eventName: string, parameters?: Record<string, string | number | boolean>) => {
    (window as AnalyticsWindow).gtag?.("event", eventName, parameters);
  };

  const calculate = (scale?: { weight: number; fat?: number; signature: string }) => {

  let w = Number(weight);
  let h = Number(height);

  // weight conversion
if (weightUnit === "st") {

  const st = Number(weightSt) || 0;
  const lb = Number(weightLb) || 0;

  w = (st * 14 + lb) * KG_PER_POUND;

}

// height conversion
if (heightUnit === "ft") {

  const ft = Number(heightFt) || 0;
  const inch = Number(heightIn) || 0;

  h = (ft * 12 + inch) * 2.54;

}

  if (scale) w = scale.weight;
  const currentBodyFat = scale?.fat ?? Number(bodyFat);
  const targetBodyFatNumber = Number(targetBodyFat);
  const days = Number(trainingDays);
  const a = Number(age);

  if (!w || !h || !a || !sex || !currentBodyFat || trainingDays.trim() === "" || !Number.isInteger(days)) {
    setValidationError("Add your weight, height, body fat, age, sex, and training days to build your plan.");
    return;
  }

  if (w < 35 || w > 350 || h < 120 || h > 240 || a < 18 || a > 100 || days < 0 || days > 7 || currentBodyFat < 3 || currentBodyFat > 70) {
    setValidationError("Check the values entered. This calculator supports ages 18–100, 0–7 training days, and realistic weight, height, and body-fat ranges.");
    return;
  }

  if (!goalAmountKg && (!targetBodyFat.trim() || !Number.isFinite(targetBodyFatNumber) || targetBodyFatNumber >= currentBodyFat)) {
    setValidationError("Enter a target body-fat percentage below your current estimate.");
    return;
  }

  const bf = currentBodyFat / 100;
  const defaultDeficit = goalSpeed === "slow" ? 300 : goalSpeed === "aggressive" ? 700 : 500;
  const defaultSteps = goalSpeed === "slow" ? 7000 : goalSpeed === "aggressive" ? 11000 : 9000;
  const preferredDeficit = scale ? dailyDeficitValue ?? defaultDeficit : defaultDeficit;
  const steps = scale ? customSteps ?? stepTarget ?? defaultSteps : defaultSteps;
  const TDEE = estimateMaintenance(w, h, a, sex, days, steps, scale ? extraExerciseCalories : 0);
  const dailyDeficit = Math.floor(Math.min(preferredDeficit, TDEE - MIN_FORECAST_CALORIES, scale ? w * 11 : Infinity));
  if (dailyDeficit <= 0) {
    setValidationError("These inputs leave no room for a deficit within the calculator’s supported calorie range.");
    return;
  }
  const LBM = w * (1 - bf);

const targetWeight = goalAmountKg ? w - goalAmountKg : LBM / (1 - targetBodyFatNumber / 100);

const targetBF = goalAmountKg
  ? Number((((targetWeight - LBM) / targetWeight) * 100).toFixed(1))
  : targetBodyFatNumber;
const targetError = validateTarget(w, targetWeight, h, targetBF, sex);
if (targetError) {
  setValidationError(targetError);
  return;
}
const weeklyLossKg = (dailyDeficit * 7) / 7700;
const trend = generateTrend(w, targetWeight, weeklyLossKg, currentBodyFat, scale ? false : startingCut);
if (!trend?.length) {
  setValidationError("The goal is outside the forecast range for these inputs.");
  return;
}
const weeksToGoal = trend.length;
setValidationError(dailyDeficit < preferredDeficit ? "Your starting deficit was reduced to stay within the calculator’s supported calorie range." : "");
setMaintenanceCalories(TDEE);
setStepTarget(steps);
setCustomSteps(steps);
if (!scale) {
  setExtraExerciseCalories(0);
  setCustomProtein("");
}

const suggestedCalories = TDEE - dailyDeficit;
const fatTarget = Math.min(Math.max(40, Math.round(w * 0.6)), Math.floor(suggestedCalories * 0.35 / 9));
const preferredProtein = scale && Number(customProtein) > 0 ? Number(customProtein) : Math.round(LBM * 2.2);
const proteinTarget = Math.min(preferredProtein, Math.floor((suggestedCalories - fatTarget * 9) / 4));
const carbTarget = Math.floor((suggestedCalories - proteinTarget * 4 - fatTarget * 9) / 4);
const pace = weeklyLossKg / w < 0.0075 ? "Sustainable" : weeklyLossKg / w <= 0.01 ? "Ambitious" : "Aggressive";

setResults({
  targetWeight: targetWeight.toFixed(2),
  scaleSignature: scale?.signature ?? results?.scaleSignature,
  weeksToGoal,
  trend,
  proteinTarget,
  fatTarget,
  carbTarget,
  suggestedCalories,
  targetBF,
  weeklyLossKg: Number(weeklyLossKg.toFixed(2)),
  pace,
});

setCustomCalories(String(suggestedCalories));
setDailyDeficitValue(dailyDeficit);
setWeeklyLossValue(Number(weeklyLossKg.toFixed(2)));

const goal = dayjs().add(weeksToGoal, "week").format("MMM D YYYY");

setGoalDate(goal);

setMilestones(forecastMilestones(trend));

setCheatImpact(null);
setCheckInMessage("");
trackEvent("plan_calculated", { goal_speed: goalSpeed, pace });
if (!scale && window.innerWidth < 768) {
  window.setTimeout(() => document.getElementById("your-plan")?.scrollIntoView({ behavior: "smooth", block: "start" }), 100);
}
return true;
};

  const applyScaleReadings = (items: Reading[]) => {
    const today = dayjs().format("YYYY-MM-DD");
    const latest = items.filter(item => item.date.slice(0, 10) <= today).at(-1);
    const average = recentAverage(items, today, 1);
    if (!latest || !average) return "Older readings added to the main graph.";
    if (latest.weight >= 35 && latest.weight <= 350) {
      setWeight(String(latest.weight));
      const pounds = latest.weight / KG_PER_POUND;
      const roundedPounds = Math.round(pounds);
      setWeightSt(String(Math.floor(roundedPounds / 14)));
      setWeightLb(String(roundedPounds % 14));
    }
    if (latest.fat != null && latest.fat >= 3 && latest.fat <= 70) setBodyFat(String(latest.fat));
    const signature = [latest.date, average.days, average.weight, average.fat ?? latest.fat].join("|");
    if (results?.scaleSignature === signature) return "The main graph and plan are up to date.";
    const updated = calculate({ weight: average.weight, fat: average.fat ?? latest.fat, signature });
    return updated
      ? "Your Stats, Your Plan and the main graph have been updated."
      : "Readings are on the main graph. Check Your Stats to finish updating Your Plan.";
  };

  useEffect(() => {
    if (!hydrated || !scaleReadings.length || scaleMigrationDone.current) return;
    scaleMigrationDone.current = true;
    applyScaleReadings(scaleReadings);
    // Bring existing local scale imports into the plan once after hydration.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, scaleReadings]);

  const plottedScale = dailyReadings(scaleReadings).slice(-180);
  const scaleByDay = new Map(plottedScale.map(reading => [reading.date.slice(0, 10), reading.weight]));
  const forecastDays = (results?.trend ?? []).map((_, index) => startDate.add(index + 1, "week").format("YYYY-MM-DD"));
  const checkinByDay = new Map(checkins.map(entry => [
    plottedScale.length ? dayjs(entry.created_at).format("YYYY-MM-DD") : startDate.add(entry.week_number, "week").format("YYYY-MM-DD"),
    entry.weight_kg,
  ]));
  const chartDays = [...new Set([...scaleByDay.keys(), ...forecastDays, ...checkinByDay.keys()])].sort();
  const forecastIndexByDay = new Map(forecastDays.map((day, index) => [day, index]));
  const displayChartWeight = (kg: number | undefined) =>
    kg === undefined ? null : weightUnit === "kg" ? kg : Math.round(kg / KG_PER_POUND * 10) / 10;

  useEffect(() => {
  if (navigator.language === "en-GB") {
    setWeightUnit("st");
    setHeightUnit("ft");
  }
}, []);
useEffect(() => {
  try {
    const saved = localStorage.getItem("cutforecast-data");
    if (!saved) return;
    const data: unknown = JSON.parse(saved);
    if (data && typeof data === "object") restorePlan(data as SavedPlan);
  } catch {
    try { localStorage.removeItem("cutforecast-data"); } catch { /* Storage may be unavailable. */ }
  } finally {
    setHydrated(true);
  }
}, []);

useEffect(() => {
  const params = new URLSearchParams(window.location.search);
  if (params.get("cf") !== "1") return;

  setWeightUnit("kg");
  setHeightUnit("cm");
  setWeight(params.get("weight") ?? "");
  setHeight(params.get("height") ?? "");
  setBodyFat(params.get("bodyFat") ?? "");
  setSex(params.get("sex") ?? "");
  setAge(params.get("age") ?? "");
  setTrainingDays(params.get("trainingDays") ?? "");
  setCustomCalories(params.get("calories") ?? "");
}, []);

useEffect(() => {
  if (!hydrated) return;
  try { localStorage.setItem("cutforecast-data", JSON.stringify({
    weight, bodyFat, trainingDays, goalSpeed, stepTarget, results, targetBodyFat, sex, height, age,
    weightUnit, heightUnit, weightSt, weightLb, heightFt, heightIn, goalDate, milestones,
    customCalories, customProtein, maintenanceCalories, dailyDeficitValue, weeklyLossValue,
    customSteps, extraExerciseCalories, startingCut, checkins, weeklyHabits,
  })); } catch { /* The calculator also works without browser storage. */ }
}, [hydrated, weight, bodyFat, trainingDays, goalSpeed, stepTarget, results, targetBodyFat, sex, height, age, weightUnit, heightUnit, weightSt, weightLb, heightFt, heightIn, goalDate, milestones, customCalories, customProtein, maintenanceCalories, dailyDeficitValue, weeklyLossValue, customSteps, extraExerciseCalories, startingCut, checkins, weeklyHabits]);

useEffect(() => {
  const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
    setAuthUser(session?.user ?? null);
  });
  supabase.auth.getUser().then(({ data }) => setAuthUser(data.user));
  return () => listener.subscription.unsubscribe();
}, []);

useEffect(() => {
  if (!authUser) {
    setCloudReadyFor(null);
    return;
  }

  let active = true;
  setCloudReadyFor(null);
  Promise.all([
    supabase.from("user_plans").select("plan").eq("user_id", authUser.id).maybeSingle(),
    supabase.from("user_checkins").select("id, week_number, weight_kg, created_at").eq("user_id", authUser.id).order("week_number"),
  ]).then(([planResult, checkinResult]) => {
    if (!active) return;
    if (planResult.error || checkinResult.error) {
      setSyncMessage("Cloud sync is unavailable. Your plan can still be used on this device.");
      return;
    }
    setSyncMessage("");
    if (planResult.data?.plan) restorePlan(planResult.data.plan as unknown as SavedPlan);
    if (checkinResult.data) setCheckins(checkinResult.data as CheckIn[]);
    setCloudReadyFor(authUser.id);
  });
  return () => { active = false; };
}, [authUser]);

useEffect(() => {
  if (!hydrated || !authUser || cloudReadyFor !== authUser.id) return;
  const plan = {
    weight, bodyFat, trainingDays, goalSpeed, stepTarget, results, targetBodyFat, sex, height, age,
    weightUnit, heightUnit, weightSt, weightLb, heightFt, heightIn, goalDate, milestones,
    customCalories, customProtein, maintenanceCalories, dailyDeficitValue, weeklyLossValue,
    customSteps, extraExerciseCalories, startingCut, weeklyHabits,
  };
  let active = true;
  const timer = window.setTimeout(async () => {
    const { error } = await supabase.from("user_plans").upsert({ user_id: authUser.id, plan, updated_at: new Date().toISOString() });
    if (active) setSyncMessage(error ? "Your plan is saved on this device. Cloud sync failed." : "");
  }, 600);
  return () => { active = false; window.clearTimeout(timer); };
}, [hydrated, authUser, cloudReadyFor, weight, bodyFat, trainingDays, goalSpeed, stepTarget, results, targetBodyFat, sex, height, age, weightUnit, heightUnit, weightSt, weightLb, heightFt, heightIn, goalDate, milestones, customCalories, customProtein, maintenanceCalories, dailyDeficitValue, weeklyLossValue, customSteps, extraExerciseCalories, startingCut, weeklyHabits]);

const handleAuth = async (mode: "sign-in" | "sign-up") => {
  if (!authEmail || authPassword.length < 8) {
    setAuthMessage("Enter an email and a password with at least 8 characters.");
    return;
  }
  const result = mode === "sign-up"
    ? await supabase.auth.signUp({ email: authEmail, password: authPassword, options: { emailRedirectTo: window.location.origin } })
    : await supabase.auth.signInWithPassword({ email: authEmail, password: authPassword });
  setAuthMessage(result.error ? result.error.message : mode === "sign-up" ? "Check your email to confirm your account, then sign in here." : "Signed in — your plan will now sync across devices.");
  if (!result.error) trackEvent(mode === "sign-up" ? "account_created" : "account_signed_in");
  if (!result.error && mode === "sign-in") setAuthOpen(false);
};

const resetPlan = async () => {
  try { localStorage.removeItem("cutforecast-data"); } catch { /* Storage may be unavailable. */ }
  setWeight(""); setBodyFat(""); setTrainingDays(""); setTargetBodyFat(""); setSex(""); setHeight(""); setAge("");
  setWeightSt(""); setWeightLb(""); setHeightFt(""); setHeightIn(""); setCustomCalories(""); setCustomProtein("");
  setStepTarget(null); setCustomSteps(null); setMaintenanceCalories(null); setResults(null); setGoalDate(null); setMilestones([]); setWeeklyHabits(defaultWeeklyHabits);
  setDailyDeficitValue(null); setWeeklyLossValue(null); setExtraExerciseCalories(0); setCheckInWeight(""); setCheckInWeek(1); setCheckInMessage(""); setCheckins([]);
  if (authUser) await supabase.from("user_checkins").delete().eq("user_id", authUser.id);
};
const recalculateFromCustom = ({
  calorieInput = customCalories,
  proteinInput = customProtein,
  steps = customSteps ?? stepTarget ?? 8000,
  exercise = extraExerciseCalories,
}: { calorieInput?: string; proteinInput?: string; steps?: number; exercise?: number }) => {
  if (!results) return;

  let w = Number(weight);
let h = Number(height);

if (weightUnit === "st") {
  const st = Number(weightSt) || 0;
  const lb = Number(weightLb) || 0;
  w = (st * 14 + lb) * KG_PER_POUND;
}

if (heightUnit === "ft") {
  const ft = Number(heightFt) || 0;
  const inch = Number(heightIn) || 0;
  h = (ft * 12 + inch) * 2.54;
}

const bf = Number(bodyFat) / 100;
  const a = Number(age);

  const LBM = w * (1 - bf);

  const TDEE = estimateMaintenance(w, h, a, sex, Number(trainingDays), steps, exercise);
  const calories = Number(calorieInput || results.suggestedCalories);
  if (!Number.isFinite(TDEE) || !Number.isFinite(calories) || calories < MIN_FORECAST_CALORIES || calories >= TDEE) {
    setValidationError(`Enter a calorie target from ${MIN_FORECAST_CALORIES} kcal up to your estimated maintenance.`);
    return;
  }

  const dailyDeficit = TDEE - calories;
  const weeklyLossKg = (dailyDeficit * 7) / 7700;
  const targetWeight = Number(results.targetWeight);
  const targetError = validateTarget(w, targetWeight, h, results.targetBF, sex);
  if (targetError) { setValidationError(targetError); return; }
  const trend = generateTrend(w, targetWeight, weeklyLossKg, Number(bodyFat), startingCut);
  if (!trend?.length) {
    setValidationError("The goal is outside the forecast range for these settings.");
    return;
  }
  const weeksToGoal = trend.length;
  const targetBF = results.targetBF;
  const proteinTarget = proteinInput.trim() ? Number(proteinInput) : Math.min(Math.round(LBM * 2.2), Math.floor((calories - results.fatTarget * 9) / 4));
  if (!Number.isFinite(proteinTarget) || proteinTarget <= 0 || proteinTarget * 4 + results.fatTarget * 9 > calories) {
    setValidationError("Choose a protein target that fits the calorie budget with the current fat target.");
    return;
  }
  setValidationError("");
  setStepTarget(steps);
  setMaintenanceCalories(TDEE);
  setDailyDeficitValue(dailyDeficit);
  setSliderColor(dailyDeficit < 400 ? "green" : dailyDeficit < 700 ? "orange" : "red");
  setWeeklyLossValue(Number(weeklyLossKg.toFixed(2)));

  setResults({
    ...results,
    targetWeight: targetWeight.toFixed(1),
    targetBF,
    weeksToGoal,
    trend,
    suggestedCalories: calories,
    proteinTarget,
    fatTarget: results.fatTarget,
    carbTarget: Math.max(0, Math.floor((calories - proteinTarget * 4 - results.fatTarget * 9) / 4)),
    weeklyLossKg: Number(weeklyLossKg.toFixed(2)),
    pace: weeklyLossKg / w < 0.0075 ? "Sustainable" : weeklyLossKg / w <= 0.01 ? "Ambitious" : "Aggressive",
  });

  const goal = startDate.add(weeksToGoal, "week").format("MMM D YYYY");
  setGoalDate(goal);

  setMilestones(forecastMilestones(trend));
};
const applyCheckIn = async () => {
  if (!results || !checkInWeight) return;

  const enteredWeight = Number(checkInWeight);
  const loggedWeight = weightUnit === "kg" ? enteredWeight : enteredWeight * KG_PER_POUND;
  if (!Number.isInteger(checkInWeek) || checkInWeek < 1 || checkInWeek > results.weeksToGoal) {
    setCheckInMessage("Enter a whole week number within the forecast.");
    return;
  }
  const week = checkInWeek;
  const expectedWeight = results.trend[week - 1];

  if (!enteredWeight || loggedWeight < 35 || loggedWeight > 350) {
    setCheckInMessage("Enter a realistic 7-day average weight to update the forecast.");
    return;
  }

  const remainingTrend = generateTrend(loggedWeight, Number(results.targetWeight), (dailyDeficitValue ?? results.weeklyLossKg * 7700 / 7) * 7 / 7700, Number(bodyFat), false, MAX_FORECAST_WEEKS - week);
  if (!remainingTrend) {
    setCheckInMessage("These inputs put the goal outside the forecast range.");
    return;
  }
  const adjustedTrend = [...results.trend.slice(0, week - 1), loggedWeight, ...remainingTrend];
  const updatedWeeks = adjustedTrend.length;
  const difference = loggedWeight - expectedWeight;
  const localCheckin: CheckIn = {
    id: `${week}-${Date.now()}`,
    week_number: week,
    weight_kg: Number(loggedWeight.toFixed(2)),
    created_at: new Date().toISOString(),
  };

  setCheckins((current) => [...current.filter((entry) => entry.week_number !== week), localCheckin].sort((a, b) => a.week_number - b.week_number));

  setResults({ ...results, trend: adjustedTrend, weeksToGoal: updatedWeeks });
  setMilestones(forecastMilestones(adjustedTrend));
  setGoalDate(startDate.add(updatedWeeks, "week").format("MMM D YYYY"));
  setCheckInMessage(
    difference > 0.25
      ? `Your average is ${difference.toFixed(1)} kg above forecast. Your timeline has been refreshed.`
      : difference < -0.25
      ? `You are ${(Math.abs(difference)).toFixed(1)} kg ahead of forecast. Your timeline has been refreshed.`
      : "You are tracking close to forecast. Your timeline has been refreshed."
  );
  trackEvent("weekly_checkin_added", { week_number: week, signed_in: Boolean(authUser) });
  if (authUser && cloudReadyFor === authUser.id) {
    const fields = "id, week_number, weight_kg, created_at";
    const updated = await supabase.from("user_checkins").update({ weight_kg: loggedWeight })
      .eq("user_id", authUser.id).eq("week_number", week).select(fields);
    const saved = updated.error || updated.data?.length ? updated : await supabase.from("user_checkins").insert({
      user_id: authUser.id,
      week_number: week,
      weight_kg: loggedWeight,
    }).select(fields);
    const entry = saved.data?.[0];
    if (entry) setCheckins((current) => current.map((item) => item.id === localCheckin.id ? entry as CheckIn : item));
    else setCheckInMessage("This check-in is saved on this device. It could not sync to your account.");
  }
};

  // 🔥 Dragging logic
  const handleMouseDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const chart = chartRef.current;
    if (!chart || !results) return;

    const points = chart.getElementsAtEventForMode(
      e.nativeEvent,
      "nearest",
      { intersect: true },
      false
    );

    const point = points[0];
    const weekIndex = point?.datasetIndex === 0 ? forecastIndexByDay.get(chartDays[point.index]) : undefined;
    if (weekIndex !== undefined) {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragStartTrendRef.current = [...results.trend];
      dragStartDateRef.current = startDate.format("YYYY-MM-DD");
      setDraggingIndex(weekIndex);
    }
  };

  const handleMouseMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (draggingIndex === null || !results) return;

    const chart = chartRef.current;
    if (!chart) return;
    const yAxis = chart.scales.y;
    const canvasBounds = chart.canvas.getBoundingClientRect();
    const chartY = (e.clientY - canvasBounds.top) * (chart.height / canvasBounds.height);
    const valueAtPointer = yAxis.getValueForPixel(chartY);
    if (typeof valueAtPointer !== "number") return;
    const chartValue = Math.max(yAxis.min, Math.min(yAxis.max, valueAtPointer));
    const originalTrend = dragStartTrendRef.current ?? results.trend;
    const target = Number(results.targetWeight);
    const newWeight = Math.max(target, weightUnit === "kg" ? chartValue : chartValue * KG_PER_POUND);
    const change = newWeight - originalTrend[draggingIndex];
    const finalTrend = originalTrend.slice(0, draggingIndex);
    finalTrend.push(Math.round(newWeight * 100) / 100);

    for (let i = draggingIndex + 1; i < originalTrend.length && finalTrend.at(-1)! > target; i++) {
      finalTrend.push(Math.max(target, Math.round((originalTrend[i] + change) * 100) / 100));
    }
    const last = finalTrend.at(-1)!;
    if (last > target) {
      const extension = generateTrend(last, target, (dailyDeficitValue ?? results.weeklyLossKg * 7700 / 7) * 7 / 7700, Number(bodyFat), false, MAX_FORECAST_WEEKS - finalTrend.length);
      if (!extension) return;
      finalTrend.push(...extension);
    }

    const weeksToGoal = finalTrend.length;
    setCheatImpact(weeksToGoal > originalTrend.length ? (weeksToGoal - originalTrend.length) * 7 : null);
    setResults({ ...results, trend: finalTrend, weeksToGoal });
    setMilestones(forecastMilestones(finalTrend));
    setGoalDate(dayjs(dragStartDateRef.current).add(weeksToGoal, "week").format("MMM D YYYY"));
  };

  const handleMouseUp = () => {
    setDraggingIndex(null);
    dragStartTrendRef.current = null;
    dragStartDateRef.current = null;
  };
const downloadShareImage = () => {
  const chart = chartRef.current;

  if (!chart) {
    console.error("Chart not found");
    return;
  }

  // get chart image
  const chartImage = chart.toBase64Image();

  // create canvas for final export
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");

  canvas.width = 900;
  canvas.height = 700;

  if (!ctx) return;

  // background
  const background = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  background.addColorStop(0, "#08131a");
  background.addColorStop(1, "#12352b");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const img = new Image();
  img.src = chartImage;

  img.onload = () => {
    // draw graph
    ctx.drawImage(img, 50, 80, 800, 350);

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 36px sans-serif";
    ctx.fillText("CutForecast", 50, 50);

    ctx.font = "22px sans-serif";

    const startWeightText =
  weightUnit === "kg"
    ? `${weight} kg`
    : `${weightSt} st ${weightLb} lb`;

ctx.fillText(`Start Weight: ${startWeightText}`, 50, 470);

    if (results) {
      ctx.fillText(`Goal Body Fat: ${results.targetBF}%`, 50, 510);
      ctx.fillText(`Calories: ${results.suggestedCalories} kcal`, 50, 550);
      ctx.fillText(`Protein: ${results.proteinTarget} g/day`, 450, 510);
      ctx.fillText(`Steps: ${stepTarget}`, 450, 550);
    }

    if (goalDate) {
      ctx.fillText(`Goal Date: ${goalDate}`, 50, 590);
    }

    ctx.font = "16px sans-serif";
    ctx.fillStyle = "#9ca3af";
    ctx.fillText("Generated with CutForecast.com", 50, 640);

    const link = document.createElement("a");
    link.download = "cutforecast-forecast.png";
    link.href = canvas.toDataURL("image/png");
    link.click();
  };
};
const sharePlan = async () => {
  if (!results) return;
  const text = `My CutForecast plan: ${results.suggestedCalories} kcal/day, ${results.proteinTarget}g protein, and a ${results.weeksToGoal}-week timeline to ${results.targetBF}% body fat.`;

  try {
    if (navigator.share) {
      await navigator.share({ title: "My CutForecast plan", text, url: "https://cutforecast.com" });
      setShareMessage("Thanks for sharing your plan.");
      trackEvent("plan_shared", { method: "native" });
    } else {
      await navigator.clipboard.writeText(`${text} https://cutforecast.com`);
      trackEvent("plan_shared", { method: "clipboard" });
      setShareMessage("Plan summary copied — paste it into your post or message.");
    }
  } catch {
    setShareMessage("");
  }
};
const applyScenario = () => {

  if (!results) return;

  const text = scenarioInput.toLowerCase();

  let extraCalories = 0;

  if (text.includes("cycle") || text.includes("cycling") || text.includes("bike")) {
    extraCalories += 500;
  }

  if (text.includes("run") || text.includes("running")) {
    extraCalories += 700;
  }

  if (text.includes("walk") || text.includes("walking")) {
    extraCalories += 250;
  }

  if (text.includes("hockey")) {
    extraCalories += 600;
  }

  const hoursMatch = text.match(/(\d+(?:\.\d+)?)\s*hour/);

  if (hoursMatch) {
    const hours = Number(hoursMatch[1]);
    if (hours <= 0 || hours > 20) {
      setScenarioMessage("Enter between 0 and 20 extra activity hours per week.");
      return;
    }
    extraCalories *= hours;
  }

  if (extraCalories > 0) {

  const dailyBurn = Math.round(extraCalories / 7);

  setExtraExerciseCalories(dailyBurn);
  recalculateFromCustom({ exercise: dailyBurn });

  setScenarioMessage(
    `Detected activity change. Estimated extra burn: ${extraCalories} kcal/week (+${dailyBurn} kcal/day).`
  );

} else {

    setScenarioMessage("Couldn't detect a fitness change.");

  }

};
  return (
    <main className="min-h-screen bg-zinc-950 text-white px-4 py-8 sm:p-8">
      <div className="max-w-5xl mx-auto space-y-8">

        <header className="text-center space-y-4 pt-4 sm:pt-8">
          <p className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.18em] text-emerald-300">
            CutForecast <span className="h-1 w-1 rounded-full bg-emerald-300" /> Personal cutting plan
          </p>
          {embedded ? (
            <h2 className="text-4xl font-black tracking-tight sm:text-6xl">Your personalised calculator</h2>
          ) : (
            <h1 className="text-4xl font-black tracking-tight sm:text-6xl">{pageCopy.title}</h1>
          )}
          <p className="text-center text-zinc-400 max-w-2xl mx-auto text-base leading-7 sm:text-lg">
            {pageCopy.description}
          </p>
          <nav aria-label="CutForecast tools" className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-sm font-semibold text-zinc-300">
            <Link href="/" className="transition hover:text-emerald-300">Cut calculator</Link>
            <Link href="/body-fat-calculator" className="transition hover:text-emerald-300">Body fat calculator</Link>
            <Link href="/calorie-deficit-calculator" className="transition hover:text-emerald-300">Calorie deficit</Link>
            <Link href="/how-long-to-lose-weight" className="transition hover:text-emerald-300">Weight-loss timeline</Link>
          {!embedded && <a href="#scale-progress" className="rounded-full border border-sky-400/30 px-3 py-1.5 text-sm font-semibold text-sky-200">Scale progress</a>}
          </nav>
          <div className="flex flex-wrap items-center justify-center gap-3 text-xs">
            <span className="rounded-full bg-zinc-900/80 px-3 py-1.5 text-zinc-400">{authUser ? "Plan syncing securely across your devices" : "Your plan saves automatically on this device"}</span>
            {authUser ? (
              <button onClick={() => supabase.auth.signOut()} className="rounded-full border border-sky-400/40 px-3 py-1.5 font-semibold text-sky-200">Signed in as {authUser.email} · Sign out</button>
            ) : (
              <button onClick={() => { setAuthOpen(!authOpen); setAuthMessage(""); }} className="rounded-full border border-emerald-400/40 bg-emerald-400/10 px-3 py-1.5 font-semibold text-emerald-200">Create account to sync</button>
            )}
            {(results || weight || weightSt) && <button onClick={resetPlan} className="rounded-full border border-zinc-700 px-3 py-1.5 font-semibold text-zinc-300 hover:border-rose-400 hover:text-rose-200">Start a new plan</button>}
          </div>
          {authOpen && !authUser && (
            <div className="mx-auto max-w-md rounded-2xl border border-emerald-400/20 bg-zinc-900 p-4 text-left shadow-xl">
              <h2 className="text-lg font-bold">Save your plan everywhere</h2>
              <p className="mt-1 text-sm text-zinc-400">Create a free account to keep your plan and weekly check-ins when you switch device.</p>
              <div className="mt-3 space-y-2">
                <input type="email" value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} placeholder="Email address" className="w-full rounded-lg bg-zinc-800 p-3 text-sm" />
                <input type="password" value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} placeholder="Password (8+ characters)" className="w-full rounded-lg bg-zinc-800 p-3 text-sm" />
                <div className="grid grid-cols-2 gap-2">
                  <button onClick={() => handleAuth("sign-up")} className="rounded-lg bg-emerald-400 px-3 py-2 font-bold text-zinc-950">Create free account</button>
                  <button onClick={() => handleAuth("sign-in")} className="rounded-lg bg-zinc-700 px-3 py-2 font-bold">Sign in</button>
                </div>
                {authMessage && <p role="status" className="text-xs text-emerald-200">{authMessage}</p>}
              </div>
            </div>
          )}
        </header>
        <section className="grid md:grid-cols-2 gap-5">

          {/* 🔥 INPUTS */}
          <div className="bg-zinc-900 p-5 rounded-2xl space-y-3">
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-400 font-bold text-zinc-950">1</span>
              <h2 className="text-xl font-semibold">Your Stats</h2>
            </div>
            


          <div className="flex justify-between items-center">
<p className="text-sm text-zinc-500">Weight</p>

<select
aria-label="Weight units" value={weightUnit}
onChange={(e) => setWeightUnit(e.target.value)}
className="bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-xs"
>
<option value="kg">kg</option>
<option value="st">st / lb</option>
</select>
</div>

            {weightUnit === "kg" ? (

<input
type="number"
min="35"
max="350"
aria-label="Weight" value={weight}
onChange={(e) => setWeight(e.target.value)}
placeholder="Enter your weight (kg)"
className="w-full p-3 bg-zinc-800 rounded placeholder-gray-400"
/>

) : (

<div className="flex gap-2">

<select
aria-label="Stone" value={weightSt}
onChange={(e) => setWeightSt(e.target.value)}
className="w-full p-3 bg-zinc-800 rounded"
>
<option value="">st</option>
{Array.from({ length: 30 }, (_, i) => (
<option key={i+5} value={i+5}>{i+5} st</option>
))}
</select>

<select
aria-label="Pounds" value={weightLb}
onChange={(e) => setWeightLb(e.target.value)}
className="w-full p-3 bg-zinc-800 rounded"
>
<option value="">lb</option>
{Array.from({ length: 14 }, (_, i) => (
<option key={i} value={i}>{i} lb</option>
))}
</select>

</div>

)}
            <p className="text-sm text-zinc-500">Body Fat %</p>
            <input
              type="number"
              min="3"
              max="70"
              aria-label="Current body fat" value={bodyFat}
              onChange={(e) => setBodyFat(e.target.value)}
              placeholder="Enter body fat %"
              className="w-full p-3 bg-zinc-800 rounded placeholder-gray-400"
            />
            <p className="text-sm text-zinc-500">Training Days</p>
            <input
              type="number"
              min="0"
              max="7"
              aria-label="Training days per week" value={trainingDays}
              onChange={(e) => setTrainingDays(e.target.value)}
              placeholder="Training days per week"
              className="w-full p-3 bg-zinc-800 rounded placeholder-gray-400"


            />
            <p className="text-sm text-zinc-500">Sex</p>
            <select
            aria-label="Sex" value={sex}
            onChange={(e) => setSex(e.target.value)}
            className="w-full p-3 bg-zinc-800 rounded text-gray-400"
            >
            <option value="">Select sex</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
            </select>
            <p className="text-sm text-zinc-500">Age</p>
            <input
              type="number"
              min="18"
              max="100"
              aria-label="Age" value={age}
              onChange={(e) => setAge(e.target.value)}
              placeholder="Enter your age"
              className="w-full p-3 bg-zinc-800 rounded placeholder-gray-400"
            />

            <div className="flex justify-between items-center mt-2">
<p className="text-sm text-zinc-500">Height</p>

<select
aria-label="Height units" value={heightUnit}
onChange={(e) => setHeightUnit(e.target.value)}
className="bg-zinc-800 border border-zinc-700 rounded px-2 py-1 text-xs"
>
<option value="cm">cm</option>
<option value="ft">ft / in</option>
</select>
</div>

            {heightUnit === "cm" ? (

<input
type="number"
min="120"
max="240"
aria-label="Height" value={height}
onChange={(e) => setHeight(e.target.value)}
placeholder="Enter your height (cm)"
className="w-full p-3 bg-zinc-800 rounded placeholder-gray-400"
/>

) : (

<div className="flex gap-2">

<select
aria-label="Feet" value={heightFt}
onChange={(e) => setHeightFt(e.target.value)}
className="w-full p-3 bg-zinc-800 rounded"
>
<option value="">ft</option>
{Array.from({ length: 8 }, (_, i) => (
<option key={i+3} value={i+3}>{i+3} ft</option>
))}
</select>

<select
aria-label="Inches" value={heightIn}
onChange={(e) => setHeightIn(e.target.value)}
className="w-full p-3 bg-zinc-800 rounded"
>
<option value="">in</option>
{Array.from({ length: 12 }, (_, i) => (
<option key={i} value={i}>{i} in</option>
))}
</select>

</div>

)}

            {goalAmountKg ? (
              <div className="rounded-xl border border-sky-400/30 bg-sky-400/10 p-3">
                <p className="text-xs font-bold uppercase tracking-wider text-sky-300">Your page goal</p>
                <p className="mt-1 font-semibold">Lose {goalAmountKg} kg from your current weight</p>
                <p className="mt-1 text-xs text-zinc-400">Your forecast will calculate a goal date and estimated body-fat change for this amount.</p>
              </div>
            ) : (
              <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              aria-label="Target body fat" value={targetBodyFat}
              onChange={(e) => setTargetBodyFat(e.target.value)}
              placeholder="Target body fat % (e.g. 12)"
              className="w-full p-3 bg-zinc-800 rounded placeholder-gray-400"
              />
            )}

            <fieldset>
              <legend className="mb-2 text-sm font-semibold text-zinc-200">Choose your preferred pace</legend>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { value: "slow", label: "Steady", detail: "300 kcal/day" },
                  { value: "moderate", label: "Balanced", detail: "500 kcal/day" },
                  { value: "aggressive", label: "Fast", detail: "700 kcal/day" },
                ].map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={goalSpeed === option.value}
                    onClick={() => setGoalSpeed(option.value)}
                    className={`rounded-xl border p-3 text-left transition ${goalSpeed === option.value ? "border-emerald-400 bg-emerald-400/10 text-white shadow-[0_0_0_1px_rgba(52,211,153,0.2)]" : "border-zinc-700 bg-zinc-800 text-zinc-300 hover:border-zinc-500"}`}
                  >
                    <span className="block text-sm font-bold">{option.label}</span>
                    <span className="mt-1 block text-[11px] text-zinc-400">{option.detail}</span>
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs leading-5 text-zinc-500">Your forecast uses this starting deficit and gives you full control to adjust calories and steps afterwards.</p>
            </fieldset>

<div className="flex items-center justify-between bg-zinc-800 p-3 rounded mt-2">
  <span className="text-sm text-zinc-400">
    Recently started dieting (water weight drop)
  </span>

  <button
    onClick={() => setStartingCut(!startingCut)}
    className={`px-3 py-1 rounded text-xs font-semibold ${
      startingCut ? "bg-green-500 text-black" : "bg-zinc-700 text-white"
    }`}
  >
    {startingCut ? "ON" : "OFF"}
  </button>
</div>

            {validationError && (
              <p role="alert" className="rounded-lg border border-rose-400/30 bg-rose-400/10 px-3 py-2 text-sm text-rose-200">
                {validationError}
              </p>
            )}
            <button
              onClick={() => calculate()}
              className="w-full py-3 bg-green-500 rounded font-bold text-black"
            >
              Calculate
            </button>
          </div>

          {/* 🔥 PLAN (always visible) */}
          <div id="your-plan" className="bg-zinc-900 p-5 rounded-2xl space-y-3">
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-400 font-bold text-zinc-950">2</span>
              <h2 className="text-xl font-semibold">Your Plan</h2>
            </div>
            {!results && <p className="text-sm text-zinc-500">Your personalised targets will appear here.</p>}
            {syncMessage && <p role="status" className="text-sm text-amber-200">{syncMessage}</p>}

            {results && (
              <>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <div className="rounded-xl bg-zinc-800 p-3"><p className="text-zinc-500">Daily calories</p><p className="text-xl font-bold">{results.suggestedCalories}</p><p className="text-zinc-500">kcal/day</p></div>
                  <div className="rounded-xl bg-zinc-800 p-3"><p className="text-zinc-500">Goal date</p><p className="text-lg font-bold">{goalDate || "--"}</p><p className="text-zinc-500">~{results.weeksToGoal} weeks</p></div>
                </div>
                <div className="rounded-xl border border-emerald-400/20 bg-emerald-400/10 p-3 text-center">
                  <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">{results.pace} pace</p>
                  <p className="mt-1 text-lg font-semibold">{results.weeklyLossKg} kg/week expected</p>
                  <p className="mt-1 text-xs text-zinc-400">The forecast is an estimate. Water weight, activity, and adherence can move your actual goal date.</p>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center text-sm">
                  <div className="rounded-lg bg-zinc-800 p-2"><p className="font-semibold">{results.proteinTarget}g</p><p className="text-xs text-zinc-500">protein</p></div>
                  <div className="rounded-lg bg-zinc-800 p-2"><p className="font-semibold">{results.fatTarget}g</p><p className="text-xs text-zinc-500">fat</p></div>
                  <div className="rounded-lg bg-zinc-800 p-2"><p className="font-semibold">{results.carbTarget}g</p><p className="text-xs text-zinc-500">carbs</p></div>
                </div>
                <p className="text-center text-xs text-zinc-500">Goal: {goalAmountKg ? `lose ${goalAmountKg} kg (target ~${results.targetWeight} kg)` : `${results.targetBF}% body fat`} · {stepTarget} daily steps</p>
                <div className="rounded-xl border border-emerald-400/20 bg-emerald-400/5 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div><h3 className="font-semibold text-emerald-100">This week&apos;s focus</h3><p className="mt-1 text-xs text-zinc-400">Tick these off as you build consistency.</p></div>
                    <span className="rounded-full bg-emerald-400/10 px-2.5 py-1 text-xs font-bold text-emerald-300">{Object.values(weeklyHabits).filter(Boolean).length}/4</span>
                  </div>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {([
                      { key: "calories", label: `Follow ~${results.suggestedCalories} kcal/day` },
                      { key: "protein", label: `Hit ${results.proteinTarget}g protein/day` },
                      { key: "steps", label: `Average ${stepTarget} daily steps` },
                      { key: "training", label: `Complete ${trainingDays} training days` },
                    ] as const).map((habit) => (
                      <button key={habit.key} type="button" aria-pressed={weeklyHabits[habit.key]} onClick={() => { const complete = !weeklyHabits[habit.key]; setWeeklyHabits((current) => ({ ...current, [habit.key]: complete })); trackEvent("weekly_habit_toggled", { habit: habit.key, complete }); }} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-xs transition ${weeklyHabits[habit.key] ? "border-emerald-400/50 bg-emerald-400/10 text-emerald-100" : "border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-500"}`}>
                        <span aria-hidden="true" className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] ${weeklyHabits[habit.key] ? "border-emerald-300 bg-emerald-300 text-zinc-950" : "border-zinc-600"}`}>{weeklyHabits[habit.key] ? "✓" : ""}</span>
                        {habit.label}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
            {results && !authUser && (
              <div className="rounded-xl border border-sky-400/25 bg-sky-400/10 p-4">
                <p className="font-semibold text-sky-100">Keep this plan when you switch device.</p>
                <p className="mt-1 text-xs leading-5 text-zinc-300">Create a free account to sync your plan, weekly weigh-ins, and forecast across phone and desktop.</p>
                <button onClick={() => { setAuthOpen(true); setAuthMessage(""); trackEvent("account_prompt_opened", { source: "results" }); }} className="mt-3 rounded-lg bg-sky-400 px-3 py-2 text-sm font-bold text-zinc-950">Save my plan for free</button>
              </div>
            )}
            {results && (
          <div className="bg-zinc-900 p-4 rounded-xl mt-4 space-y-3">
          {validationError && <p role="status" className="text-sm text-amber-200">{validationError}</p>}

          <h3 className="text-lg font-semibold text-center">
          Adjust your diet
          </h3>
          <div className="space-y-3 mt-4">

  <div className="flex justify-between text-sm text-zinc-500">
    <span>Daily steps</span>
    <span className="font-semibold text-white">
      {customSteps || stepTarget} steps
    </span>
  </div>

  <input
    type="range"
    min="3000"
    max="20000"
    step="500"
    value={customSteps || stepTarget || 8000}
    aria-label="Daily steps"
    onChange={(e) => { const steps = Number(e.target.value); setCustomSteps(steps); recalculateFromCustom({ steps }); }}
    className="w-full h-2 bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
  />

  <div className="flex justify-between text-xs text-zinc-500">
    <span>3k</span>
    <span>20k</span>
  </div>

</div>    
          <div className="space-y-3">

  <div className="flex justify-between text-sm text-zinc-500">
    <span>Calories per day</span>
    <span className="font-semibold text-white">
      {customCalories || results?.suggestedCalories} kcal
    </span>
  </div>

  <input
  type="range"
  min={Math.max(MIN_FORECAST_CALORIES, maintenanceCalories ? maintenanceCalories - 900 : 1500)}
  max={maintenanceCalories ? Math.max(MIN_FORECAST_CALORIES, maintenanceCalories - 1) : 2600}
  step="1"
  value={Number(customCalories || results.suggestedCalories)}
  aria-label="Calories per day"
  onChange={(e) => { const calorieInput = e.target.value; setCustomCalories(calorieInput); recalculateFromCustom({ calorieInput }); }}
  className={`w-full h-2 bg-zinc-700 rounded-lg appearance-none cursor-pointer ${
  sliderColor === "green"
    ? "accent-green-500"
    : sliderColor === "orange"
    ? "accent-orange-500"
    : "accent-red-500"
}`}
/>
{dailyDeficitValue && weeklyLossValue && (
  <div className="text-xs text-zinc-400 mt-2 text-center">
    <p>Daily deficit: {dailyDeficitValue} kcal</p>
    <p>Expected loss: {weeklyLossValue} kg/week</p>
  </div>
)}

  <div className="flex justify-between text-xs text-zinc-500">
    <span>{Math.max(MIN_FORECAST_CALORIES, maintenanceCalories ? maintenanceCalories - 900 : 1500)}</span>
    <span>{maintenanceCalories ? Math.max(MIN_FORECAST_CALORIES, maintenanceCalories - 1) : 2600}</span>
  </div>

</div>

          <input
          type="number"
          value={customProtein}
          aria-label="Protein per day"
          onChange={(e) => { const proteinInput = e.target.value; setCustomProtein(proteinInput); recalculateFromCustom({ proteinInput }); }}
          placeholder="Protein per day (optional)"
          className="w-full p-3 bg-zinc-800 rounded"
          />
          <div className="bg-zinc-800 p-3 rounded mt-4">

<p className="text-sm text-zinc-400 mb-2">
Describe a change to your routine
</p>

<input
  type="text"
  aria-label="Activity change" value={scenarioInput}
  onChange={(e) => setScenarioInput(e.target.value)}
  placeholder="Example: I'll start cycling 4 hours a week"
  className="w-full p-3 bg-zinc-900 rounded"
/>

<button
  onClick={applyScenario}
  className="mt-2 bg-purple-500 px-4 py-2 rounded font-bold"
>
Apply scenario
</button>

{scenarioMessage && (
  <p className="text-xs text-zinc-400 mt-2">{scenarioMessage}</p>
)}

</div>

          

          </div>
          )}
          {results && (
            <div className="mt-4 rounded-xl border border-sky-400/20 bg-sky-400/10 p-4 space-y-3">
              <div>
                <h3 className="font-semibold text-sky-200">Weekly check-in</h3>
                <p className="text-xs text-zinc-400">Enter your 7-day average weight to refresh the remaining forecast.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-zinc-400">Week into plan
                  <input type="number" min="1" max={results.weeksToGoal} aria-label="Check-in week" value={checkInWeek} onChange={(e) => setCheckInWeek(Number(e.target.value))} className="mt-1 w-full rounded bg-zinc-900 p-2 text-white" />
                </label>
                <label className="text-xs text-zinc-400">7-day average ({weightUnit === "kg" ? "kg" : "lb"})
                  <input type="number" min={weightUnit === "kg" ? 35 : Math.ceil(35 / KG_PER_POUND)} step="0.1" aria-label="Average weight" value={checkInWeight} onChange={(e) => setCheckInWeight(e.target.value)} placeholder={weightUnit === "kg" ? "e.g. 78.4" : "e.g. 173"} className="mt-1 w-full rounded bg-zinc-900 p-2 text-white" />
                </label>
              </div>
              <button onClick={applyCheckIn} className="w-full rounded bg-sky-400 px-4 py-2 text-sm font-bold text-zinc-950">Refresh forecast</button>
              {checkInMessage && <p className="text-xs text-sky-100">{checkInMessage}</p>}
              {latestCheckin && (
                <div className="rounded-lg border border-sky-400/30 bg-sky-400/10 p-3 text-center">
                  <p className="text-xs font-bold uppercase tracking-wider">Latest weekly average</p>
                  <p className="mt-1 text-xs text-zinc-300">Latest check-in: {weightUnit === "kg" ? `${latestCheckin?.weight_kg} kg` : `${Math.round((latestCheckin?.weight_kg || 0) * 2.20462)} lb`} at week {latestCheckin?.week_number}</p>
                </div>
              )}
              {checkins.length > 0 && (
                <div className="border-t border-white/10 pt-3">
                  <p className="text-xs font-semibold text-zinc-300">Check-in history {authUser ? "· synced to your account" : "· saved on this device"}</p>
                  <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                    {checkins.slice(-4).map((entry) => (
                      <div key={entry.id} className="rounded bg-zinc-900 p-2 text-zinc-300">Week {entry.week_number}: <span className="font-semibold text-white">{weightUnit === "kg" ? `${entry.weight_kg} kg` : `${Math.round(entry.weight_kg * 2.20462)} lb`}</span></div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
          </div>
        </section>
        {milestones.length > 0 && (
        <div className="mt-3 text-sm text-zinc-500">
        <p className="font-semibold text-white">Projected milestones</p>
        {milestones.map((w, i) => {
  const week = Math.round(((i + 1) / milestones.length) * (results?.weeksToGoal || 1));

  let displayWeight = "";

  if (weightUnit === "kg") {
    displayWeight = `${Number(w.toFixed(2))} kg`;
  } else {
    const totalLb = Math.round(w / KG_PER_POUND);
    const st = Math.floor(totalLb / 14);
    const lb = totalLb % 14;

    displayWeight = `${st} st ${lb} lb`;
  }

  return <p key={i}>Week {week}: {displayWeight}</p>;
})}
        </div>
        )}

        {!embedded && <ScaleProgress imperial={weightUnit !== "kg"} onLoad={setScaleReadings} onSave={items => {
          scaleMigrationDone.current = true;
          setScaleReadings(items);
          return items.length ? applyScaleReadings(items) : "";
        }} />}

        {/* 🔥 GRAPH (always visible) */}
        <div id="main-forecast" className="bg-white text-black p-5 sm:p-7 rounded-2xl w-full shadow-2xl shadow-black/30">
          <p className="text-center text-xs text-gray-500 mb-2">
  Generated with CutForecast.com
</p>
          <div
            className={results ? "touch-pan-x" : undefined}
            onPointerDown={handleMouseDown}
            onPointerMove={handleMouseMove}
            onPointerUp={handleMouseUp}
            onPointerCancel={handleMouseUp}
            onLostPointerCapture={handleMouseUp}
          >
           
            <Line
ref={chartRef} aria-label="Main weight forecast and actual scale readings" role="img"
plugins={[hoverLine]}
options={{
responsive: true,
animation: false,
interaction: {
mode: "index",
intersect: false
},
plugins: {
legend: {
display: true,
position: "top"
},
tooltip: {
callbacks: {
title: (context) => {
const day = chartDays[context[0].dataIndex];
return dayjs(day).format("D MMM YYYY");
},
label: (context) => {
const weight = Number(context.raw);
const date = context.label;

return [
  `Date: ${date}`,
  `Weight: ${weight} ${weightUnit === "kg" ? "kg" : "lb"}`
];
}
}
}
},
scales: {
y: {
title: {
display: true,
text: weightUnit === "kg" ? "Weight (kg)" : "Weight (lb)"
}
},
x: {
title: {
display: true,
text: "Timeline"
}
}
}
}}
data={{
labels: chartDays.map(day => dayjs(day).format("MMM D")),
datasets: [
  {
    label: "Predicted Weight",
    data: chartDays.map(day => {
      const week = forecastIndexByDay.get(day);
      return displayChartWeight(week === undefined ? undefined : results?.trend[week]);
    }),
    borderColor: "red",
    backgroundColor: "red",
    spanGaps: true,
    tension: 0.4,
    pointRadius: 4,
    pointHoverRadius: 7,
    pointHitRadius: 10,
  },
  {
    label: "Scale readings",
    data: chartDays.map(day => displayChartWeight(scaleByDay.get(day))),
    borderColor: "#047857",
    backgroundColor: "#047857",
    spanGaps: true,
    pointRadius: 4,
  },
  {
    label: "Your check-ins",
    data: chartDays.map(day => displayChartWeight(checkinByDay.get(day))),
    borderColor: "#0ea5e9",
    backgroundColor: "#0ea5e9",
    showLine: false,
    pointRadius: 5,
  },
  {
    label: "Goal Weight",
    data: chartDays.map(() => displayChartWeight(results ? Number(results.targetWeight) : undefined)),
    borderColor: "green",
    borderDash: [5, 5],
    pointRadius: 0,
  },
]
}}

/>            <p className="text-sm text-gray-600 mt-3 text-center">
            Drag a forecast point to see how a different scale reading could change your timeline.
            </p>
            <p className="text-xs text-gray-500 text-center mt-2">
            The forecast allows for weight loss to slow over time. The plotted line is an estimate.
            </p>
            {cheatImpact && (
            <p className="text-red-400 text-center mt-2">
            This change may delay your goal by about {cheatImpact} days.
            </p>
            )}
        
        
        </div>
        </div>
        {results && (
  <div className="mt-6 text-center space-y-4">

    <div
  ref={shareCardRef}
  className="relative overflow-hidden border border-emerald-400/20 bg-gradient-to-br from-emerald-950 via-zinc-900 to-sky-950 text-white p-6 rounded-2xl max-w-sm mx-auto shadow-xl"
>
  <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-300">My CutForecast plan</p>
  <h3 className="mt-2 text-2xl font-black">Built for the long run.</h3>

  <p className="mt-4 text-sm text-zinc-300">
Start Weight: {weightUnit === "kg"
  ? `${weight} kg`
  : `${weightSt} st ${weightLb} lb`}
</p>

  {results && (
    <>
      <div className="mt-4 grid grid-cols-2 gap-2 text-left text-sm">
        <div className="rounded-lg bg-white/10 p-3"><p className="text-zinc-400">Calories</p><p className="text-lg font-bold">{results.suggestedCalories}</p></div>
        <div className="rounded-lg bg-white/10 p-3"><p className="text-zinc-400">Timeline</p><p className="text-lg font-bold">{results.weeksToGoal} weeks</p></div>
        <div className="rounded-lg bg-white/10 p-3"><p className="text-zinc-400">Protein</p><p className="text-lg font-bold">{results.proteinTarget}g</p></div>
        <div className="rounded-lg bg-white/10 p-3"><p className="text-zinc-400">Goal date</p><p className="text-sm font-bold">{goalDate}</p></div>
      </div>
    </>
  )}

  <p className="text-xs text-zinc-400 mt-2">
    Generated with CutForecast.com
  </p>
</div>

    <div className="flex flex-wrap justify-center gap-2">
      <button onClick={sharePlan} className="rounded-lg bg-emerald-400 px-5 py-2.5 font-bold text-zinc-950">Share my plan</button>
      <button onClick={downloadShareImage} className="rounded-lg bg-sky-500 px-5 py-2.5 font-bold">Download image</button>
    </div>
    <p className="text-xs text-zinc-400">Share a goal, invite a training partner, and start your cut together.</p>
    {shareMessage && <p role="status" className="text-xs text-emerald-300">{shareMessage}</p>}

  </div>
)}
        
        {/* 🔥 SEO */}
        {/* 🔥 SEO */}
<div className="text-zinc-400 text-sm space-y-6 max-w-3xl mx-auto">

  <div>
    <h2 className="text-white text-lg font-semibold">Weight Loss Calculator</h2>
    <p>
      This weight loss calculator estimates how long it will take to reach your
      target body fat based on your calorie deficit, body weight, and training
      frequency. Enter your current stats above to generate a personalised
      fat-loss forecast and timeline.
    </p>
  </div>

  <div>
    <h2 className="text-white text-lg font-semibold">How does the calculator work?</h2>
    <p>
      Fat loss occurs when you consistently maintain a calorie deficit.
      Roughly 7700 calories correspond to one kilogram of body fat. This
      calculator estimates your maintenance calories, predicts your weekly
      weight loss, and generates a realistic timeline to reach your goal.
    </p>
  </div>

  <div>
    <h2 className="text-white text-lg font-semibold">How fast can you lose weight safely?</h2>
    <p>
      Most people can safely lose around 0.5–1% of their body weight per week.
      Faster weight loss can increase the risk of muscle loss and metabolic
      slowdown. A moderate calorie deficit combined with resistance training
      usually produces the best long-term results.
    </p>
  </div>

  <div>
    <h2 className="text-white text-lg font-semibold">Is this weight loss calculator accurate?</h2>
    <p>
      This calculator provides an estimate based on metabolic formulas and
      typical fat-loss patterns. Real results may vary depending on diet
      adherence, sleep, stress, and training intensity.
    </p>
  </div>

</div>
<div className="mt-6 text-center space-y-2">
  <h3 className="text-white font-semibold">Popular fat loss timelines</h3>

  <Link href="/how-long-to-lose/5kg" className="block text-green-400">
    How long to lose 5kg
  </Link>

  <Link href="/how-long-to-lose/10kg" className="block text-green-400">
    How long to lose 10kg
  </Link>

  <Link href="/how-long-to-lose/15kg" className="block text-green-400">
    How long to lose 15kg
  </Link>

  <Link href="/how-long-to-lose/20kg" className="block text-green-400">
    How long to lose 20kg
  </Link>
</div>

        {/* 🔥 FOOTER */}
        <div className="text-center text-xs text-zinc-500 mt-10">
          <a href="/privacy" className="mr-4">Privacy Policy</a>
          <a href="/terms">Terms of Service</a>
        </div>

      </div>
    </main>
  );
}
