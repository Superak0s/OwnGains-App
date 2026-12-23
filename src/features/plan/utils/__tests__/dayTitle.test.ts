import { suggestDayTitles } from "../dayTitle";

const day = (...rows: [muscle: string, sets: string][]) =>
  rows.map(([muscle, sets]) => ({
    name: muscle,
    exerciseId: "",
    primaryMuscles: [muscle],
    secondaryMuscles: [],
    sets,
    reps: "",
  }));

describe("suggestDayTitles", () => {
  it("names the two muscles with the most sets, then the kind of day", () => {
    expect(
      suggestDayTitles(day(["triceps", "3"], ["chest", "8"], ["shoulders", "2"])),
    ).toEqual(["Chest & Triceps", "Push"]);
  });

  it("leaves out a second muscle that gets only a few sets", () => {
    expect(suggestDayTitles(day(["chest", "12"], ["triceps", "2"]))).toEqual([
      "Chest",
      "Push",
    ]);
  });

  it("adds up the back muscles and still calls a day with face pulls Pull", () => {
    expect(
      suggestDayTitles(
        day(
          ["lats", "4"],
          ["middle back", "4"],
          ["biceps", "6"],
          ["shoulders", "3"],
        ),
      ),
    ).toEqual(["Back & Biceps", "Pull"]);
  });

  it.each([
    ["Legs", day(["quadriceps", "6"], ["hamstrings", "5"], ["abdominals", "4"])],
    ["Arms", day(["biceps", "6"], ["triceps", "6"])],
    ["Upper", day(["chest", "6"], ["lats", "6"])],
    ["Full Body", day(["quadriceps", "4"], ["chest", "4"], ["lats", "4"])],
  ])("recognizes a day as %s", (title, exercises) => {
    expect(suggestDayTitles(exercises)[1]).toBe(title);
  });

  it("tells two leg days apart by their main muscles", () => {
    expect(suggestDayTitles(day(["quadriceps", "6"], ["glutes", "4"]))).toEqual([
      "Quads & Glutes",
      "Legs",
    ]);
    expect(suggestDayTitles(day(["hamstrings", "6"], ["calves", "4"]))).toEqual([
      "Hamstrings & Calves",
      "Legs",
    ]);
  });

  it("counts a blank set field as the default and skips exercises set to 0", () => {
    expect(suggestDayTitles(day(["chest", ""], ["biceps", "0"]))).toEqual([
      "Chest",
      "Push",
    ]);
  });

  it("suggests nothing without a known muscle", () => {
    expect(suggestDayTitles([])).toEqual([]);
    expect(suggestDayTitles(day(["Something", "3"]))).toEqual([]);
  });

  it("names a core day without guessing a kind", () => {
    expect(suggestDayTitles(day(["abdominals", "6"]))).toEqual(["Core"]);
  });
});
