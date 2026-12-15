import { describe, expect, it } from "vitest";
import { ladiesInNote, resolveNoteLadies } from "../noteLadies";

const phway = { id: "h1", name: "ဖွေးဖွေး" };
const popo = { id: "h2", name: "ပိုပို" };
const phoo = { id: "h3", name: "ဖူးဖူး" };
// Admin saved the dot before the killer; the POS keyboard types it after.
const thein = { id: "h4", name: "သိမ့်" };
const nanSu = { id: "h5", name: "နန်းဆု", nickname: "Nan Su" };
const ladies = [phway, popo, phoo, thein, nanSu];

describe("ladiesInNote", () => {
  it("finds one lady and empties the note", () => {
    expect(ladiesInNote("ဖွေးဖွေး", ladies)).toEqual({ ladies: [phway], rest: undefined });
  });

  it("finds two ladies split by a slash or plus", () => {
    expect(ladiesInNote("ဖွေးဖွေး/ပိုပို", ladies).ladies).toEqual([phway, popo]);
    expect(ladiesInNote("ဖွေးဖွေး + ပိုပို", ladies).ladies).toEqual([phway, popo]);
  });

  it("keeps the rest of the note", () => {
    expect(ladiesInNote("ဖွေးဖွေး no ice", ladies)).toEqual({ ladies: [phway], rest: "no ice" });
    expect(ladiesInNote("Less sugar, ပိုပို", ladies)).toEqual({ ladies: [popo], rest: "Less sugar" });
  });

  it("matches a name typed with its marks in another order", () => {
    expect(ladiesInNote("သိမ့်", ladies).ladies).toEqual([thein]);
  });

  it('reads ဖူး" as ဖူးဖူး', () => {
    expect(ladiesInNote('ဖူး"', ladies).ladies).toEqual([phoo]);
  });

  it("matches a nickname and shows it", () => {
    expect(ladiesInNote("nan su", ladies).ladies).toEqual([{ id: "h5", name: "Nan Su" }]);
  });

  it("leaves a note with no lady alone", () => {
    expect(ladiesInNote("no ice", ladies)).toEqual({ ladies: [], rest: "no ice" });
  });

  it("does not guess when two ladies share a name", () => {
    expect(ladiesInNote("ဖွေးဖွေး", [phway, { id: "h9", name: "ဖွေးဖွေး" }]).ladies).toEqual([]);
  });
});

describe("resolveNoteLadies", () => {
  it("gives the item to the one lady named", () => {
    expect(resolveNoteLadies("ဖွေးဖွေး", ladies, 1)).toEqual({ note: undefined, orderedBy: [phway] });
  });

  it("shares an even quantity between the ladies", () => {
    expect(resolveNoteLadies("ဖွေးဖွေး/ပိုပို", ladies, 2)).toEqual({
      note: undefined,
      orderedBy: [phway, popo],
    });
  });

  it("asks which lady when the quantity does not share out", () => {
    expect(resolveNoteLadies("ဖွေးဖွေး/ပိုပို", ladies, 1)).toEqual({
      note: "ဖွေးဖွေး/ပိုပို",
      mustPick: [phway, popo],
    });
    expect(resolveNoteLadies("ဖွေးဖွေး/ပိုပို", ladies, 1, "h2")).toEqual({
      note: undefined,
      orderedBy: [popo],
    });
  });

  it("keeps the note when there are no ladies to match", () => {
    expect(resolveNoteLadies("ဖွေးဖွေး", undefined, 1)).toEqual({ note: "ဖွေးဖွေး" });
  });
});
