import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { LineEditDialog } from "../LineEditDialog";

vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

const renderDialog = (onSave = vi.fn()) => {
  render(
    <LineEditDialog
      name="Jager Bomb"
      quantity={1}
      unitPrice={15000}
      isFoc={false}
      orderers={[
        { id: "h1", name: "ဖွေးဖွေး" },
        { id: "h2", name: "ပိုပို" },
      ]}
      quickNotes={[]}
      onSave={onSave}
      onRemove={vi.fn()}
      onClose={vi.fn()}
    />
  );
  return onSave;
};

const type = (value: string) =>
  fireEvent.change(screen.getByPlaceholderText("itemNote.placeholder"), { target: { value } });

describe("LineEditDialog note ladies", () => {
  it("sets Ordered by from a lady typed in the note", () => {
    const onSave = renderDialog();
    type("ပိုပို");
    fireEvent.click(screen.getByRole("button", { name: "cashier.lineEdit.save" }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ orderedBy: "h2" }));
    expect(onSave.mock.calls[0][0]).not.toHaveProperty("note");
  });

  it("asks which lady when two are named", () => {
    const onSave = renderDialog();
    type("ဖွေးဖွေး/ပိုပို less ice");
    const which = screen.getByText(/itemNote.whichLady/).parentElement!;
    fireEvent.click(Array.from(which.querySelectorAll("button")).find((b) => b.textContent === "ဖွေးဖွေး")!);
    fireEvent.click(screen.getByRole("button", { name: "cashier.lineEdit.save" }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ orderedBy: "h1", note: "less ice" }));
  });
});
