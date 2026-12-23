import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { SuggestionList } from "../SuggestionList";

jest.mock("@shared/services/exercisePictures", () => ({
  useExercisePictures: (name: string) => (name === "Dip" ? [{ uri: "dip" }] : []),
}));
jest.mock("@shared/context/ThemeContext", () => ({ useTheme: () => ({ colors: {} }) }));
jest.mock("@shared/components/ModalSheet", () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => children,
}));

it("opens the pictures of a suggested exercise without choosing it", async () => {
  const onPick = jest.fn();
  await render(
    <SuggestionList
      title="Swap for similar exercise:"
      items={[{ name: "Dip" }, { name: "Push Up" }]}
      onPick={onPick}
      styles={{} as React.ComponentProps<typeof SuggestionList>["styles"]}
    />,
  );

  expect(screen.queryByLabelText("Show pictures of Push Up")).toBeNull();
  await act(async () => fireEvent.press(screen.getByLabelText("Show pictures of Dip")));
  expect(screen.getByLabelText("Picture 1 of 1")).toBeTruthy();
  expect(onPick).not.toHaveBeenCalled();

  await act(async () => fireEvent.press(screen.getByLabelText("Use Dip")));
  expect(onPick).toHaveBeenCalledWith("Dip");
});

it("shows every suggestion after the second Load more press", async () => {
  await render(
    <SuggestionList
      title="Swap for similar exercise:"
      items={Array.from({ length: 20 }, (_, i) => ({ name: `Exercise ${i}` }))}
      onPick={jest.fn()}
      styles={{} as React.ComponentProps<typeof SuggestionList>["styles"]}
    />,
  );
  const shown = () => screen.getAllByLabelText(/^Use Exercise/).length;

  expect(shown()).toBe(3);
  await act(async () => fireEvent.press(screen.getByLabelText("Show 3 more suggestions")));
  expect(shown()).toBe(6);
  await act(async () => fireEvent.press(screen.getByLabelText("Show 14 more suggestions")));
  expect(shown()).toBe(20);
  expect(screen.queryByText(/^Load/)).toBeNull();
});
