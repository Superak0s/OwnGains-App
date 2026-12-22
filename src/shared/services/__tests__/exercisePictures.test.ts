import * as FileSystem from "expo-file-system/legacy";
import { renderHook } from "@testing-library/react-native";
import { unzipPictures } from "../../../../modules/picture-zip";
import { setStorageItem } from "../sqliteStorage";
import {
  buildPictureIndex,
  importPictureZip,
  loadGitHubPictures,
  parseRepository,
  picturesFor,
  removePictures,
  useExercisePictures,
  usePictureSource,
} from "../exercisePictures";

jest.mock("../sqliteStorage", () => ({
  getStorageItemSync: jest.fn(() => null),
  setStorageItem: jest.fn(async () => {}),
  removeStorageItem: jest.fn(async () => {}),
}));

jest.mock("../../../../modules/picture-zip", () => ({ unzipPictures: jest.fn() }));

const mockFolders = new Set<string>();
jest.mock("expo-file-system/legacy", () => ({
  documentDirectory: "file:///docs/",
  readDirectoryAsync: jest.fn(async () => [...mockFolders]),
  deleteAsync: jest.fn(async (uri: string) => {
    mockFolders.delete(uri.split("/").pop() ?? "");
  }),
}));

const fetchMock = jest.fn();
globalThis.fetch = fetchMock;

const answer = (status: number, body: unknown = {}) =>
  fetchMock.mockResolvedValueOnce({ ok: status === 200, status, json: async () => body });

const blob = (path: string, size = 1000) => ({ type: "blob", path, sha: `sha-${path}`, size });

const unzip = unzipPictures as jest.Mock;
const unpack = (...paths: string[]) =>
  unzip.mockImplementationOnce(async (_uri: string, folder: string) => {
    mockFolders.add(folder.split("/").filter(Boolean).pop() ?? "");
    return paths.map((path, i) => ({ path, file: `${i}.jpg` }));
  });

const shown = async (name: string) =>
  (await renderHook(() => useExercisePictures(name))).result.current;
const source = async () => (await renderHook(() => usePictureSource())).result.current;

beforeEach(async () => {
  await removePictures();
  mockFolders.clear();
  jest.clearAllMocks();
});

describe("parseRepository", () => {
  it.each([
    ["https://github.com/sam/lifts", "sam/lifts"],
    ["http://www.github.com/sam/lifts/", "sam/lifts"],
    ["github.com/sam/lifts.git", "sam/lifts"],
    ["  sam/my.lifts ", "sam/my.lifts"],
    ["https://github.com/sam/lifts?tab=readme-ov-file#top", "sam/lifts"],
  ])("reads %s", (text, expected) => {
    expect(parseRepository(text)).toBe(expected);
  });

  it.each(["", "lifts", "github.com/sam", "https://gitlab.com/sam/lifts", "sam/..", "sam/lifts/tree/main"])(
    "refuses %s",
    (text) => {
      expect(parseRepository(text)).toBeNull();
    },
  );
});

describe("matching pictures to exercises", () => {
  const find = (paths: string[], name: string) =>
    picturesFor(buildPictureIndex(paths.map((path) => ({ path, id: path }))), name).map((f) => f.path);

  it("puts numbered files of an exercise folder in number order", () => {
    expect(
      find(["pics/Ab_Roller/10.jpg", "pics/Ab_Roller/0.jpg", "pics/Ab_Roller/2.png"], "Ab Roller"),
    ).toEqual(["pics/Ab_Roller/0.jpg", "pics/Ab_Roller/2.png", "pics/Ab_Roller/10.jpg"]);
  });

  it("reads the exercise and the order from the file name", () => {
    expect(find(["ab_roller_1.jpg", "ab_roller_0.jpg"], "Ab Roller")).toEqual([
      "ab_roller_0.jpg",
      "ab_roller_1.jpg",
    ]);
  });

  it("takes one picture without a number, put first when others have one", () => {
    expect(find(["Barbell Curl.webp"], "barbell curl")).toEqual(["Barbell Curl.webp"]);
    expect(find(["Curl_1.jpg", "Curl.jpg"], "Curl")).toEqual(["Curl.jpg", "Curl_1.jpg"]);
  });

  it("prefers a file named after the exercise over a folder", () => {
    expect(find(["Squat/front.jpg", "legs/Squat.jpg"], "Squat")).toEqual(["legs/Squat.jpg"]);
  });

  it("keeps a number that belongs to the exercise name", () => {
    expect(find(["Kettlebell_Figure_8.jpg"], "Kettlebell Figure 8")).toHaveLength(1);
    expect(find(["Kettlebell_Figure_8_1.jpg"], "Kettlebell Figure 8")).toHaveLength(1);
  });

  it("ignores apostrophes and slashes that file names cannot hold", () => {
    expect(find(["Childs_Pose/0.jpg"], "Child's Pose")).toHaveLength(1);
    expect(find(["3_4_Sit-Up.jpg"], "3/4 Sit-Up")).toHaveLength(1);
  });

  it("matches names outside the Latin alphabet without mixing them up", () => {
    const paths = ["Κάμψεις.jpg", "Έλξεις_0.jpg"];
    expect(find(paths, "Έλξεις")).toEqual(["Έλξεις_0.jpg"]);
    expect(find(paths, "Βυθίσεις")).toEqual([]);
    expect(find(["Développé".normalize("NFD") + ".jpg"], "Développé".normalize("NFC"))).toHaveLength(1);
  });

  it("falls back to the database name of a sure match", () => {
    expect(find(["Dumbbell_Bicep_Curl/0.jpg"], "DB Bicep Curls")).toHaveLength(1);
    expect(find(["Triceps_Pushdown/0.jpg"], "tricep extension")).toHaveLength(1);
  });

  it("finds nothing for an empty name or an unrelated picture", () => {
    expect(find(["0.jpg", "Squat.jpg"], "")).toEqual([]);
    expect(find(["0.jpg", "Squat.jpg"], "Bench Press")).toEqual([]);
  });
});

describe("GitHub pictures", () => {
  it("sends nothing while no source is set", async () => {
    expect(await shown("Squat")).toEqual([]);
    expect(await source()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reads the list once and points at the raw files", async () => {
    answer(200, {
      tree: [
        blob("my pics/Barbell Curl_0.jpg"),
        blob("README.md"),
        blob(".github/Squat.jpg"),
        blob("Deadlift.jpg", 6 * 1024 * 1024),
        { type: "tree", path: "folder.jpg", sha: "x" },
      ],
    });

    expect(await loadGitHubPictures("https://github.com/sam/lifts")).toBe(1);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.github.com/repos/sam/lifts/git/trees/HEAD?recursive=1",
      expect.anything(),
    );
    expect(await shown("Barbell Curl")).toEqual([
      {
        uri: "https://raw.githubusercontent.com/sam/lifts/HEAD/my%20pics/Barbell%20Curl_0.jpg",
        cacheKey: "sha-my pics/Barbell Curl_0.jpg",
      },
    ]);
    expect(await source()).toEqual({ kind: "github", name: "sam/lifts", count: 1 });
  });

  it("refuses a bad address without a request", async () => {
    await expect(loadGitHubPictures("lifts")).rejects.toThrow(/github\.com\/name\/repository/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [404, {}, /public/],
    [403, {}, /limit/],
    [429, {}, /limit/],
    [409, {}, /No pictures/],
    [500, {}, /later/],
    [200, { tree: [blob("Squat.jpg")], truncated: true }, /too many files/],
    [200, { tree: [blob("README.md")] }, /No pictures/],
  ])("explains status %i and keeps the earlier list", async (status, body, message) => {
    answer(200, { tree: [blob("Squat.jpg")] });
    await loadGitHubPictures("sam/lifts");

    answer(status, body);
    const failure = await loadGitHubPictures("kim/secret").catch((e: Error) => e);

    expect((failure as Error).message).toMatch(message);
    expect((failure as Error).message).not.toMatch(/kim|secret/);
    expect((await source())?.name).toBe("sam/lifts");
  });

  it("explains a missing connection", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Network request failed"));
    await expect(loadGitHubPictures("sam/lifts")).rejects.toThrow(/connection/);
  });
});

describe("zip pictures", () => {
  let now = 0;
  beforeEach(() => jest.spyOn(Date, "now").mockImplementation(() => ++now));
  afterEach(() => jest.restoreAllMocks());

  it("shows the unpacked files and skips what a computer adds to a zip", async () => {
    unpack("Squat/1.jpg", "__MACOSX/Squat/._1.jpg", "Squat/0.jpg");

    expect(await importPictureZip("file:///cache/a.zip", "lifts.zip")).toBe(2);
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith("file:///cache/a.zip", { idempotent: true });

    const [folder] = [...mockFolders];
    expect((await shown("Squat")).map((s) => s.uri)).toEqual([
      `file:///docs/exercise-pictures/${folder}/2.jpg`,
      `file:///docs/exercise-pictures/${folder}/0.jpg`,
    ]);
    expect(await source()).toEqual({ kind: "zip", name: "lifts.zip", count: 2 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("deletes the earlier pictures only after a new zip worked", async () => {
    unpack("Squat.jpg");
    await importPictureZip("file:///cache/a.zip", "a.zip");
    const [first] = [...mockFolders];

    unpack("notes/.hidden.jpg");
    await expect(importPictureZip("file:///cache/b.zip", "b.zip")).rejects.toThrow(/No pictures/);
    expect([...mockFolders]).toEqual([first]);
    expect((await source())?.name).toBe("a.zip");

    unpack("Squat.jpg");
    await importPictureZip("file:///cache/c.zip", "c.zip");
    expect(mockFolders.size).toBe(1);
    expect(mockFolders.has(first)).toBe(false);
  });

  it("explains a zip over the limit and one that cannot be read", async () => {
    unzip.mockRejectedValueOnce(Object.assign(new Error("x"), { code: "ERR_ZIP_LIMIT" }));
    await expect(importPictureZip("file:///cache/a.zip", "a.zip")).rejects.toThrow(/5,000/);
    unzip.mockRejectedValueOnce(new Error("java.util.zip.ZipException: /private/path"));
    await expect(importPictureZip("file:///cache/a.zip", "a.zip")).rejects.toThrow(/Couldn't open/);
  });

  it("deletes the files when switching to GitHub and when removed", async () => {
    unpack("Squat.jpg");
    await importPictureZip("file:///cache/a.zip", "a.zip");
    answer(200, { tree: [blob("Squat.jpg")] });
    await loadGitHubPictures("sam/lifts");
    expect(mockFolders.size).toBe(0);

    await removePictures();
    expect(await source()).toBeNull();
    expect(await shown("Squat")).toEqual([]);
  });

  it("keeps the earlier pictures when the list cannot be saved", async () => {
    unpack("Squat.jpg");
    await importPictureZip("file:///cache/a.zip", "a.zip");
    const [first] = [...mockFolders];

    unpack("Squat.jpg");
    (setStorageItem as jest.Mock).mockRejectedValueOnce(new Error("disk full"));
    await expect(importPictureZip("file:///cache/b.zip", "b.zip")).rejects.toThrow();
    expect([...mockFolders]).toEqual([first]);
    expect(FileSystem.deleteAsync).toHaveBeenCalled();
  });
});
