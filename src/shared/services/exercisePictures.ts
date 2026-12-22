import { useMemo, useSyncExternalStore } from "react";
import * as FileSystem from "expo-file-system/legacy";
import { createEmitter } from "@utils/emitter";
import { exerciseKey, findExerciseByName, matchExercise } from "@utils/exerciseDb";
import { unzipPictures } from "../../../modules/picture-zip";
import { getStorageItemSync, removeStorageItem, setStorageItem } from "./sqliteStorage";

const EXERCISE_PICTURES_KEY = "@exercise_pictures";

const MAX_PICTURES = 5000;
const MAX_PICTURE_BYTES = 5 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 30_000;

interface PictureFile {
  path: string;
  /** Git blob id, or the name of the unpacked file. */
  id: string;
}

interface PictureSet {
  kind: "github" | "zip";
  /** `owner/repository`, or the name of the zip. */
  name: string;
  /** Where a zip was unpacked, inside the pictures folder. */
  folder?: string;
  files: PictureFile[];
}

type PictureIndex = Map<string, PictureFile[]>;

/**
 * An error whose message is meant for the user. It never holds the address,
 * because error messages can end up in crash reports.
 */
export class PictureSourceError extends Error {}

/** Reads `owner/repository` from a GitHub address, or null for anything else. */
export const parseRepository = (text: string): string | null => {
  const match =
    /^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?([\w-]+)\/([\w.-]+?)(?:\.git)?\/?(?:[?#].*)?$/i.exec(
      text.trim(),
    );
  return match && !/^\.+$/.test(match[2]) ? `${match[1]}/${match[2]}` : null;
};

const isPicture = (path: string): boolean =>
  /\.(jpe?g|png|webp)$/i.test(path) &&
  !path.split("/").some((part) => part.startsWith(".") || part === "__MACOSX");

/** Groups pictures by exercise: `Exercise/0.jpg`, `exercise_0.jpg` or `exercise.jpg`. */
export const buildPictureIndex = (files: PictureFile[]): PictureIndex => {
  const byFolder = new Map<string, { file: PictureFile; order: number }[]>();
  const byName: typeof byFolder = new Map();
  const add = (index: typeof byFolder, name: string, file: PictureFile, order: number) => {
    const key = exerciseKey(name);
    if (!key) return;
    if (!index.has(key)) index.set(key, []);
    index.get(key)!.push({ file, order });
  };

  for (const file of files) {
    const parts = file.path.split("/");
    const name = (parts.pop() ?? "").replace(/\.\w+$/, "");
    // "Kettlebell Figure 8" ends in a number that is not a picture number.
    const numbered = findExerciseByName(name) ? null : /^(.*?)[\s_-]*\(?(\d+)\)?$/.exec(name);
    const order = numbered ? Number(numbered[2]) : -1;
    add(byName, numbered ? numbered[1] : name, file, order);
    add(byFolder, parts.pop() ?? "", file, order);
  }

  return new Map(
    [...byFolder, ...byName].map(([key, entries]) => [
      key,
      entries.sort((a, b) => a.order - b.order).map((entry) => entry.file),
    ]),
  );
};

export const picturesFor = (index: PictureIndex, name: string): PictureFile[] => {
  if (index.size === 0) return [];
  const own = index.get(exerciseKey(name));
  if (own) return own;
  const { status, candidates } = matchExercise(name);
  return (
    (status === "confident" && index.get(exerciseKey(candidates[0].exercise.name))) || []
  );
};

const picturesDir = (): string => `${FileSystem.documentDirectory}exercise-pictures/`;

let current: PictureSet | null | undefined;
let currentIndex: PictureIndex | undefined;
const change = createEmitter();

const getCurrent = (): PictureSet | null => {
  if (current === undefined) {
    const stored = getStorageItemSync(EXERCISE_PICTURES_KEY);
    current = stored ? (JSON.parse(stored) as PictureSet) : null;
  }
  return current;
};

const setCurrent = (next: PictureSet | null): void => {
  current = next;
  currentIndex = undefined;
  change.trigger();
};

const deleteUnusedFolders = async (): Promise<void> => {
  const names = await FileSystem.readDirectoryAsync(picturesDir()).catch(() => []);
  for (const name of names) {
    if (name !== getCurrent()?.folder) {
      await FileSystem.deleteAsync(picturesDir() + name, { idempotent: true }).catch(() => {});
    }
  }
};

// One at a time, so deleting unused folders never hits a zip being unpacked.
let queue: Promise<unknown> = Promise.resolve();
const enqueue = <T>(job: () => Promise<T>): Promise<T> => {
  const result = queue.then(job).finally(deleteUnusedFolders);
  queue = result.catch(() => {});
  return result;
};

const save = async (set: PictureSet): Promise<number> => {
  const files = set.files.filter((file) => isPicture(file.path));
  if (files.length === 0) {
    throw new PictureSourceError("No pictures found. Add JPG, PNG or WebP files up to 5 MB each.");
  }
  if (files.length > MAX_PICTURES) throw tooManyPictures();
  const next = { ...set, files };
  await setStorageItem(EXERCISE_PICTURES_KEY, JSON.stringify(next));
  setCurrent(next);
  return files.length;
};

const tooManyPictures = () =>
  new PictureSourceError("That's too many pictures. The limit is 5,000 pictures and 1 GB.");

const gitHubError = (status: number): string => {
  if (status === 404) {
    return "Couldn't find that repository. Check the address and that the repository is public.";
  }
  if (status === 403 || status === 429) {
    return "GitHub's hourly limit is reached. Try again in an hour.";
  }
  if (status === 409) return "No pictures found. The repository is empty.";
  return "GitHub couldn't send the list. Try again later.";
};

const fetchTree = async (repository: string) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(
      `https://api.github.com/repos/${repository}/git/trees/HEAD?recursive=1`,
      { headers: { Accept: "application/vnd.github+json" }, signal: controller.signal },
    );
    if (!response.ok) throw new PictureSourceError(gitHubError(response.status));
    return (await response.json()) as {
      tree: { type: string; path: string; sha: string; size?: number }[];
      truncated?: boolean;
    };
  } catch (error) {
    if (error instanceof PictureSourceError) throw error;
    throw new PictureSourceError("Couldn't reach GitHub. Check your connection and try again.");
  } finally {
    clearTimeout(timer);
  }
};

/** Reads the picture list of a public repository. Returns how many pictures it has. */
export const loadGitHubPictures = async (address: string): Promise<number> => {
  const repository = parseRepository(address);
  if (!repository) {
    throw new PictureSourceError("Enter an address like https://github.com/name/repository.");
  }
  return enqueue(async () => {
    const { tree, truncated } = await fetchTree(repository);
    if (truncated) {
      throw new PictureSourceError("The repository has too many files for GitHub to list.");
    }
    const files = tree
      .filter((entry) => entry.type === "blob" && (entry.size ?? 0) <= MAX_PICTURE_BYTES)
      .map(({ path, sha }) => ({ path, id: sha }));
    return save({ kind: "github", name: repository, files });
  });
};

/** Unpacks the pictures of a zip on the phone, then deletes the zip at `uri`. Returns how many pictures it has. */
export const importPictureZip = (uri: string, name: string): Promise<number> =>
  enqueue(async () => {
    const folder = String(Date.now());
    const pictures = await unzipPictures(
      uri,
      `${picturesDir()}${folder}/`,
      MAX_PICTURES,
      MAX_PICTURE_BYTES,
    )
      .catch((error: { code?: string }) => {
        if (error.code === "ERR_ZIP_LIMIT") throw tooManyPictures();
        throw new PictureSourceError(
          "Couldn't open that zip file. Check the file and the free space on your phone.",
        );
      })
      .finally(() => FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {}));
    const files = pictures.map(({ path, file }) => ({ path, id: file }));
    return save({ kind: "zip", name, folder, files });
  });

export const removePictures = (): Promise<void> =>
  enqueue(async () => {
    await removeStorageItem(EXERCISE_PICTURES_KEY);
    setCurrent(null);
  });

const imageSource = (set: PictureSet, file: PictureFile) =>
  set.kind === "zip"
    ? { uri: `${picturesDir()}${set.folder}/${file.id}` }
    : {
        uri: `https://raw.githubusercontent.com/${set.name}/HEAD/${file.path
          .split("/")
          .map(encodeURIComponent)
          .join("/")}`,
        // The address stays the same when a picture is replaced, the blob id doesn't.
        cacheKey: file.id,
      };

export type ExercisePictureSource = ReturnType<typeof imageSource>;

/** The user's own pictures of an exercise, in order. Empty without a source. */
export const useExercisePictures = (name: string): ExercisePictureSource[] => {
  const set = useSyncExternalStore(change.subscribe, getCurrent);
  return useMemo(() => {
    if (!set) return [];
    currentIndex ??= buildPictureIndex(set.files);
    return picturesFor(currentIndex, name).map((file) => imageSource(set, file));
  }, [set, name]);
};

export const usePictureSource = () => {
  const set = useSyncExternalStore(change.subscribe, getCurrent);
  return set && { kind: set.kind, name: set.name, count: set.files.length };
};
