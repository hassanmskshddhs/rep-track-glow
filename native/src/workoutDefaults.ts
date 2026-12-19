export const restChoices = [30, 60, 90, 120, 180];
export const stepChoices = [0.5, 1, 1.25, 2.5, 5];
export const workoutKey = (id: string) => "ironlog:workout-defaults:v1:" + id;

export function readDefaults(raw: string | null) {
  let values;
  try { values = JSON.parse(raw ?? "{}"); } catch { values = {}; }
  return {
    rest: restChoices.find(n => n === values?.rest) ?? 90,
    step: stepChoices.find(n => n === values?.step) ?? 2.5,
    overview: values?.overview === true,
  };
}
