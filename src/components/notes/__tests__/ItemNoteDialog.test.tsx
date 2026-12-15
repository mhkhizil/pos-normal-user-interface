import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ItemNoteDialog } from "../ItemNoteDialog";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const phway = { id: "h1", name: "ဖွေးဖွေး" };
const popo = { id: "h2", name: "ပိုပို" };

const renderDialog = (quantity: number, onSave = vi.fn()) => {
  render(
    <ItemNoteDialog
      name="Jager Bomb"
      quickNotes={[]}
      ladies={[phway, popo]}
      quantity={quantity}
      onSave={onSave}
      onClose={vi.fn()}
    />
  );
  return onSave;
};

const type = (value: string) =>
  fireEvent.change(screen.getByPlaceholderText("itemNote.placeholder"), { target: { value } });

describe("ItemNoteDialog with ladies", () => {
  it("moves the lady out of the note and into Ordered by", () => {
    const onSave = renderDialog(1);
    type("ဖွေးဖွေး no ice");
    expect(screen.getByText(/itemNote.orderedBy/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "itemNote.save" }));
    expect(onSave).toHaveBeenCalledWith("no ice", [phway]);
  });

  it("shares an even quantity between two ladies", () => {
    const onSave = renderDialog(2);
    type("ဖွေးဖွေး/ပိုပို");
    expect(screen.getByText(/itemNote.shareQuantity/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "itemNote.save" }));
    expect(onSave).toHaveBeenCalledWith(undefined, [phway, popo]);
  });

  it("asks which lady when one item has two names", () => {
    const onSave = renderDialog(1);
    type("ဖွေးဖွေး/ပိုပို");
    fireEvent.click(screen.getByRole("button", { name: "ပိုပို" }));
    fireEvent.click(screen.getByRole("button", { name: "itemNote.save" }));
    expect(onSave).toHaveBeenCalledWith(undefined, [popo]);
  });

  it("keeps the note as typed when no lady is picked", () => {
    const onSave = renderDialog(1);
    type("ဖွေးဖွေး/ပိုပို");
    fireEvent.click(screen.getByRole("button", { name: "itemNote.save" }));
    expect(onSave).toHaveBeenCalledWith("ဖွေးဖွေး/ပိုပို", undefined);
  });
});
