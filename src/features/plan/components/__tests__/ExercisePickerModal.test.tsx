import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { ExercisePickerModal } from "../ExercisePickerModal";

jest.mock("@shared/services/exercisePictures", () => ({
  useExercisePictures: () => [{ uri: "picture" }],
}));
jest.mock("@utils/exerciseDb", () => ({
  filterExercises: () => [
    { id: "dip", name: "Dip", primaryMuscles: ["chest"], secondaryMuscles: [] },
  ],
  muscleLabel: () => "Chest",
}));
jest.mock("../MuscleChips", () => ({ MuscleChips: () => null }));
jest.mock("@shared/context/ThemeContext", () => ({ useTheme: () => ({ colors: {} }) }));
jest.mock("@shared/components/ModalSheet", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));

it("opens the pictures of an exercise without picking it, even one already in the day", async () => {
  const onSelect = jest.fn();
  await render(
    <ExercisePickerModal visible onClose={jest.fn()} onSelect={onSelect} existingNames={["Dip"]} />,
  );

  await act(async () => fireEvent.press(screen.getByLabelText("Show pictures of Dip")));

  expect(screen.getByLabelText("Picture 1 of 1")).toBeTruthy();
  expect(onSelect).not.toHaveBeenCalled();
});
