import { describe, expect, it } from "vitest";
import { scriptedCall } from "../harness/scripted.ts";
import { calibrate, DRAFT_WARNING, loadCalibration, renderSummary } from "./calibrate.ts";
import { loadRubric } from "./judge.ts";

describe("calibration set", () => {
  const items = loadCalibration();
  const rubric = loadRubric();

  it("has ten labelled transcripts, each on a rubric criterion and marked as drafts", () => {
    expect(items).toHaveLength(10);
    for (const item of items) {
      expect(rubric.criteria).toHaveProperty([item.criterion]);
      expect(item.labelled_by).toBe("claude-draft");
    }
    expect(items.filter((i) => i.label.pass)).toHaveLength(5);
  });

  it("reports agreement and the score gap, and warns that the labels need a human pass", async () => {
    const summary = await calibrate(scriptedCall(undefined), rubric, items, "fake-judge");
    expect(summary.agreement).toBe(0.5);
    expect(summary.draft_labels).toBe(10);
    expect(renderSummary(summary)).toContain(DRAFT_WARNING);
  });
});
