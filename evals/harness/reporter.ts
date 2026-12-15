import { writeFileSync } from "node:fs";
import type { RunRecord } from "./types.ts";

interface CaseLike {
  name: string;
  meta: () => { records?: RunRecord[] };
  result: () => { state: string; errors?: readonly { message?: string }[] };
}

/** Collects the run records each scenario test leaves in its meta and writes them where the CLI asked. */
export default class RecordsReporter {
  private records: RunRecord[] = [];
  private failures: { scenario: string; error: string }[] = [];

  onTestCaseResult(testCase: CaseLike): void {
    this.records.push(...(testCase.meta().records ?? []));
    const result = testCase.result();
    if (result.state === "failed") this.failures.push({ scenario: testCase.name, error: result.errors?.map((e) => e.message).join("\n") ?? "failed" });
  }

  onTestRunEnd(): void {
    const out = process.env.EVAL_RAW_OUT;
    if (out) writeFileSync(out, JSON.stringify({ records: this.records, failures: this.failures }));
  }
}
