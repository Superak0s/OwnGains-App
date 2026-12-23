import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { ExercisePicture } from "../ExercisePicture";
import { SuggestionsBox } from "../SuggestionsBox";

let mockPictures: { uri: string }[] = [];

jest.mock("@shared/services/exercisePictures", () => ({
  useExercisePictures: () => mockPictures,
}));
jest.mock("expo-image", () => {
  const { View } = jest.requireActual("react-native");
  return {
    Image: (props: { source: { uri: string } }) => <View testID={props.source.uri} {...props} />,
  };
});
jest.mock("@shared/context/ThemeContext", () => ({ useTheme: () => ({ colors: {} }) }));
jest.mock("@shared/components/ModalSheet", () => ({
  __esModule: true,
  default: ({ visible, children }: { visible: boolean; children: React.ReactNode }) =>
    visible ? children : null,
}));

const fail = (uri: string) => act(async () => fireEvent(screen.getByTestId(uri), "error"));

beforeEach(() => {
  mockPictures = [{ uri: "first" }, { uri: "second" }];
});

describe("ExercisePicture", () => {
  it("takes no space without a picture or after a failed load", async () => {
    mockPictures = [];
    const { rerender } = await render(<ExercisePicture name="Barbell Curl" />);
    expect(screen.toJSON()).toBeNull();

    mockPictures = [{ uri: "first" }];
    await rerender(<ExercisePicture name="Barbell Curl" />);
    await fail("first");
    expect(screen.toJSON()).toBeNull();

    mockPictures = [{ uri: "other" }];
    await rerender(<ExercisePicture name="Dip" />);
    expect(screen.getByTestId("other")).toBeTruthy();
  });

  it("opens every picture in order on a tap", async () => {
    await render(<ExercisePicture name="Barbell Curl" />);
    expect(screen.queryByTestId("second")).toBeNull();

    await act(async () =>
      fireEvent.press(screen.getByRole("button", { name: "Show pictures of Barbell Curl" })),
    );

    expect(screen.getByLabelText("Picture 1 of 2")).toHaveProp("testID", "first");
    expect(screen.getByLabelText("Picture 2 of 2")).toHaveProp("testID", "second");
    await fail("second");
    expect(screen.queryByTestId("second")).toBeNull();
  });

  it("gives each picture a page to swipe through", async () => {
    mockPictures = [{ uri: "first" }, { uri: "second" }, { uri: "third" }];
    await render(<ExercisePicture name="Barbell Curl" />);
    await act(async () => fireEvent.press(screen.getByRole("button")));
    await act(async () =>
      fireEvent(screen.getByLabelText("Picture 1 of 3"), "layout", {
        nativeEvent: { layout: { width: 360 } },
      }),
    );

    expect(screen.getByLabelText("Picture 1 of 3")).toHaveStyle({ width: 360 });
    expect(screen.getByLabelText("Picture 3 of 3")).toHaveStyle({ width: 360 });
    expect(screen.getByText("3 of 3")).toBeTruthy();

    await fail("second");
    expect(screen.getByLabelText("Picture 2 of 2")).toHaveProp("testID", "third");
    await fail("third");
    expect(screen.queryByText("1 of 1")).toBeNull();
  });

  it("shows beside suggestions only when they are exercises", async () => {
    const items = [{ label: "Barbell Curl" }];
    const { rerender } = await render(<SuggestionsBox items={items} onSelect={jest.fn()} />);
    expect(screen.queryByTestId("first")).toBeNull();

    await rerender(<SuggestionsBox items={items} onSelect={jest.fn()} exercises />);
    expect(screen.getByLabelText("Show pictures of Barbell Curl")).toBeTruthy();
  });
});
