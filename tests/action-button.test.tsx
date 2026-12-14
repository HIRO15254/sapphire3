// @vitest-environment jsdom
/// <reference lib="dom" />
import { MantineProvider } from "@mantine/core";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { ActionButton } from "../src/components/ActionButton";

beforeAll(() => {
  // jsdom には matchMedia がないので、Mantine 用に用意する
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
});

afterEach(() => cleanup());

describe("ActionButton", () => {
  it("処理中は loading になり、終わると戻る", async () => {
    let finish: (() => void) | undefined;
    const action = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );

    render(
      <MantineProvider>
        <ActionButton action={action}>削除</ActionButton>
      </MantineProvider>,
    );
    const button = screen.getByRole("button", { name: "削除" });

    fireEvent.click(button);
    expect(action).toHaveBeenCalledTimes(1);
    expect(button.dataset.loading).toBe("true");

    await act(async () => finish?.());
    expect(button.dataset.loading).toBeUndefined();
  });
});
