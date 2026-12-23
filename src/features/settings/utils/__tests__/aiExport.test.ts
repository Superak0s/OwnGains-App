import { CFB } from "xlsx";
import type { DeviceBackup } from "@utils/deviceBackup";
import type { WorkoutSession } from "@shared/types";
import { AI_CATEGORIES, buildAiText, buildAiZipBase64, type AiCategory, type AiExportInput } from "../aiExport";

const row = (value: unknown) => ({ id: "1", sortKey: "", value: JSON.stringify(value) });

const backup: DeviceBackup = {
  format: "owngains-backup",
  version: 1,
  exportedAt: "2026-12-23T10:00:00.000Z",
  userId: "me",
  profile: { username: "SECRET_NAME", email: "SECRET_MAIL" },
  kv: {
    workoutData_user_me: JSON.stringify({ days: [{ dayNumber: 1, dayTitle: "Push day" }] }),
    weight_unit_user_me: "lbs",
    "@offline_macros_goals_user_me": JSON.stringify({ protein: 180 }),
    "@offline:schedule:list_user_me": JSON.stringify([
      { title: "Legs", scheduledBy: { uuid: "t", username: "SECRET_TRAINER" } },
    ]),
    "@server_url": "SECRET_URL",
    homeWidgets_user_me: "SECRET_WIDGETS",
  },
  records: {
    body_weight_user_me: [row({ weightKg: 81.5, note: null })],
    supplement_entries_7_user_me: [row({ amount: 5 })],
    progress_photos_muscle_user_me: [
      row({ uri: "file:///data/files/progress-photos/a.jpg", thumbUri: "file:///x_thumb.jpg", angle: "front" }),
    ],
    messages_cache_user_me: [row({ text: "SECRET_CHAT" })],
  },
  photos: { "a.jpg": "AQID" },
  photosOmitted: 2,
  server: {
    profile: { id: "me", email: "SECRET_MAIL" },
    truncatedTables: ["measurements"],
    messages: [{ body: "SECRET_CHAT" }],
    push_tokens: [{ token: "SECRET_TOKEN" }],
    measurements: [
      { user_id: "me", metric: "weight_kg", value: 82 },
      { user_id: "me", metric: "water_ml", value: 750 },
    ],
    user_settings: [{ user_id: "me", macro_protein_goal: 170, cycle_period_days: 5 }],
    scheduled_workouts: [
      { user_id: "me", title: "My session" },
      { user_id: "client", created_by_trainer_id: "me", title: "SECRET_CLIENT" },
    ],
  },
};

const sessions = [
  {
    id: 1,
    dayTitle: "Push",
    loggedByTrainerUsername: "SECRET_TRAINER",
    setTimings: [
      { id: 9, exerciseName: "Bench", exerciseId: "x", exercisePrimaryMuscles: ["chest"], weight: 100, reps: 5, setIndex: 0 },
      { exerciseName: "Elliptical Trainer", exercisePrimaryMuscles: ["quadriceps"], reps: 1, setIndex: 0, note: "" },
    ],
  },
] as unknown as WorkoutSession[];

const input = (categories: AiCategory[], goal = ""): AiExportInput => ({ backup, sessions, categories, goal });
const all = AI_CATEGORIES.map((c) => c.id);

interface Zip {
  FullPaths: string[];
  FileIndex: { content: Uint8Array }[];
}
const unzip = (base64: string): Record<string, Uint8Array> => {
  const zip = (CFB as { read: (data: string, options: object) => Zip }).read(base64, { type: "base64" });
  return Object.fromEntries(
    zip.FullPaths.map((path, i) => [path.replace(/^[^/]*\//, ""), zip.FileIndex[i].content] as const).filter(
      // The reader adds its own Sh33tJ5 entry, the file has none.
      ([path]) => path && !path.includes("Sh33tJ5"),
    ),
  );
};
const json = (bytes: Uint8Array) => JSON.parse(new TextDecoder().decode(Uint8Array.from(bytes)));

it("never exports accounts, tokens, chats, settings or other people", () => {
  const text = buildAiText(input(all));
  expect(text).not.toContain("SECRET");
  expect(text).toContain("My session");
  const files = unzip(buildAiZipBase64(input(all)));
  const decoded = Object.values(files).map((bytes) => new TextDecoder().decode(Uint8Array.from(bytes)));
  expect(decoded.join()).not.toContain("SECRET");
});

it("exports only the picked categories", () => {
  const nutrition = buildAiText(input(["nutrition"]));
  expect(nutrition).toContain("water_ml");
  expect(nutrition).toContain('"macro_protein_goal":170');
  expect(nutrition).toContain('"protein":180');
  expect(nutrition).not.toMatch(/weight_kg|weightKg|cycle_period_days|Bench/);

  const body = buildAiText(input(["body"]));
  expect(body).toContain("81.5");
  expect(body).toContain("weight_kg");
  expect(body).not.toContain("water_ml");
});

it("puts the goal and the user's unit first and names empty and cut data", () => {
  const text = buildAiText(input(["body", "notes"], "  Why is my bench stuck? "));
  expect(text.indexOf("Why is my bench stuck?")).toBeLessThan(text.indexOf("81.5"));
  expect(text).toContain("lbs");
  expect(text).toMatch(/Muscle notes: nothing logged/);
  expect(text).toContain("measurements");
});

it("writes one valid JSON file per category and the photos into the zip", () => {
  const files = unzip(buildAiZipBase64(input(["workouts", "supplements", "photos"])));
  expect(Object.keys(files).sort()).toEqual([
    "INSTRUCTIONS.md",
    "photos.json",
    "photos/a.jpg",
    "supplements.json",
    "workouts.json",
  ]);
  expect(Array.from(files["photos/a.jpg"])).toEqual([1, 2, 3]);
  expect(json(files["photos.json"])).toEqual({
    progress_photos_muscle: [{ uri: "photos/a.jpg", angle: "front" }],
  });
  expect(json(files["supplements.json"])).toEqual({ supplement_entries_7: [{ amount: 5 }] });
  expect(json(files["workouts.json"])).toEqual({
    muscles: { Bench: ["chest"], "Elliptical Trainer": ["quadriceps"] },
    sessions: [
      {
        dayTitle: "Push",
        setTimings: [
          { exerciseName: "Bench", weight: 100, reps: 5, setIndex: 0 },
          { exerciseName: "Elliptical Trainer", reps: 1, setIndex: 0 },
        ],
      },
    ],
  });
});

it("leaves photos out of the text", () => {
  expect(buildAiText(input(["photos"]))).not.toContain("a.jpg");
});

it("writes set times as seconds from the start of the workout", () => {
  const timed = [
    {
      id: 1,
      startTime: "2026-12-20T17:00:00.000Z",
      setTimings: [
        { exerciseName: "Bench", setIndex: 0, startTime: "2026-12-20T17:05:00.000Z", endTime: "2026-12-20T17:05:40.000Z" },
      ],
    },
  ] as unknown as WorkoutSession[];
  const text = buildAiText({ ...input(["workouts"]), sessions: timed });
  expect(text).toContain('"startedAfter":300,"setDuration":40');
  expect(text).not.toContain("17:05");
});
