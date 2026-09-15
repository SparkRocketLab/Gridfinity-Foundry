import type { ToolOutlineIssue } from "@gridfinity-studio/document";

export function outlineIssueMessage(
  issue: ToolOutlineIssue,
  stage: "trace" | "layout",
): string {
  if (issue.kind === "self-intersection") {
    return `${issue.name} trace crosses itself. Drag the points so the outline does not cross.`;
  }
  if (issue.kind === "out-of-bin") {
    return `${issue.name} is outside the bin. Drag it back onto the grid or auto-place.`;
  }
  if (issue.kind === "under-lip") {
    return `${issue.name} is under the stacking lip. Move it inside the dashed border or auto-place.`;
  }
  if (issue.aId === issue.bId) {
    return `${issue.aName} has overlapping outlines. Edit the traces so they do not overlap.`;
  }
  if (stage === "trace") {
    return `${issue.aName} overlaps ${issue.bName}. Move or edit the traces so they do not overlap.`;
  }
  return `${issue.aName} overlaps ${issue.bName}. Move them apart or use a smaller trace offset.`;
}

export function issueToolIds(issues: ToolOutlineIssue[]): Set<string> {
  const ids = new Set<string>();
  for (const issue of issues) {
    if (
      issue.kind === "self-intersection" ||
      issue.kind === "out-of-bin" ||
      issue.kind === "under-lip"
    ) {
      ids.add(issue.toolId);
    } else {
      ids.add(issue.aId);
      ids.add(issue.bId);
    }
  }
  return ids;
}

export function isBoundsWarning(issue: ToolOutlineIssue): boolean {
  return issue.kind === "out-of-bin" || issue.kind === "under-lip";
}

export function issuePrimaryToolId(issue: ToolOutlineIssue): string {
  if (issue.kind === "overlap") {
    return issue.aId;
  }
  return issue.toolId;
}
