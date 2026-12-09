import { loadDesignContext } from "./context.js";
import { markFastTrack } from "./fast-track.js";
import { gateDesign, nextDesign, requestTriageApproval } from "./gate.js";
import { publishDesign } from "./publish.js";
import { readDesignReview, resumeDesign } from "./review.js";
import { blockDesign } from "./timeout.js";

export const tools = {
  request_triage_approval: {
    input: ["project", "issue-number", "post"],
    run: requestTriageApproval,
  },
  next_design: {
    input: ["project"],
    run: nextDesign,
  },
  gate_design: {
    input: ["project", "issue-number"],
    run: gateDesign,
  },
  load_design_context: {
    input: ["project", "issue-number"],
    run: loadDesignContext,
  },
  publish_design: {
    input: ["project", "issue-number", "note", "post"],
    run: publishDesign,
  },
  read_design_review: {
    input: ["project", "issue-number"],
    run: readDesignReview,
  },
  block_design: {
    input: ["project", "issue-number", "post"],
    run: blockDesign,
  },
  resume_design: {
    input: ["project", "issue-number"],
    run: resumeDesign,
  },
  mark_fast_track: {
    input: ["project", "issue-number"],
    run: markFastTrack,
  },
};
