import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import * as DocumentPicker from "expo-document-picker";
import { showToast } from "@shared/components/toast";
import {
  importPictureZip,
  loadGitHubPictures,
  PictureSourceError,
  removePictures,
} from "@shared/services/exercisePictures";
import ExercisePicturesSheet from "../ExercisePicturesSheet";

let mockSource: { kind: string; name: string; count: number } | null = null;

jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
jest.mock("@shared/services/exercisePictures", () => ({
  PictureSourceError: class extends Error {},
  importPictureZip: jest.fn(async () => 1),
  loadGitHubPictures: jest.fn(async () => 12),
  removePictures: jest.fn(async () => {}),
  usePictureSource: () => mockSource,
}));
jest.mock("@shared/components/toast", () => ({ showToast: jest.fn() }));
jest.mock("@shared/services/apiError", () => ({
  userFacingError: (_: unknown, fallback: string) => fallback,
}));
jest.mock("@shared/context/ThemeContext", () => ({
  useTheme: () => ({ colors: {}, isDark: true }),
}));
jest.mock("@shared/components/ModalSheet", () => {
  const { Pressable, Text } = jest.requireActual("react-native");
  const Sheet = ({
    children,
    confirmText,
    onConfirm,
    confirmDisabled,
  }: {
    children: React.ReactNode;
    confirmText: string;
    onConfirm: () => void;
    confirmDisabled: boolean;
  }) => (
    <>
      {children}
      <Pressable onPress={onConfirm} disabled={confirmDisabled} accessibilityRole="button">
        <Text>{confirmText}</Text>
      </Pressable>
    </>
  );
  return { __esModule: true, default: Sheet };
});

const onClose = jest.fn();
const open = () => render(<ExercisePicturesSheet visible onClose={onClose} />);
const press = (name: string) =>
  act(async () => fireEvent.press(screen.getByRole("button", { name })));
const pick = (asset: { uri: string; name: string } | null) =>
  (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValueOnce(
    asset ? { canceled: false, assets: [asset] } : { canceled: true, assets: null },
  );

beforeEach(() => {
  jest.clearAllMocks();
  mockSource = null;
});

describe("ExercisePicturesSheet", () => {
  it("loads the pictures of the typed address and closes", async () => {
    await open();
    await press("Load pictures");
    expect(loadGitHubPictures).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByLabelText("GitHub repository address"), "sam/lifts");
    await press("Load pictures");

    expect(loadGitHubPictures).toHaveBeenCalledWith("sam/lifts");
    expect(showToast).toHaveBeenCalledWith("12 pictures loaded");
    expect(onClose).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
  });

  it("shows why loading failed and stays open", async () => {
    (loadGitHubPictures as jest.Mock).mockRejectedValueOnce(new PictureSourceError("Not public."));
    await open();
    await fireEvent.changeText(screen.getByLabelText("GitHub repository address"), "sam/lifts");
    await press("Load pictures");

    expect(screen.getByText("Not public.")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("imports a zip and refuses other files", async () => {
    await open();
    pick({ uri: "file:///cache/x", name: "notes.pdf" });
    await press("Choose a zip file");
    expect(importPictureZip).not.toHaveBeenCalled();
    expect(screen.getByText("Choose a file that ends in .zip.")).toBeTruthy();

    pick(null);
    await press("Choose a zip file");
    expect(importPictureZip).not.toHaveBeenCalled();

    pick({ uri: "file:///cache/y", name: "Lifts.ZIP" });
    await press("Choose a zip file");
    expect(importPictureZip).toHaveBeenCalledWith("file:///cache/y", "Lifts.ZIP");
    expect(showToast).toHaveBeenCalledWith("1 picture loaded");
  });

  it("offers to load a saved address again or remove it", async () => {
    mockSource = { kind: "github", name: "sam/lifts", count: 12 };
    await open();
    expect(screen.getByText("12 pictures from sam/lifts")).toBeTruthy();

    await press("Load pictures");
    expect(loadGitHubPictures).toHaveBeenCalledWith("https://github.com/sam/lifts");

    await press("Remove");
    expect(removePictures).toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith("Exercise pictures removed");
  });
});
