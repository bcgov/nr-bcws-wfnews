// SMK defects fixed inside WFNEWS while the SMK library is frozen. Each line is one fix
// to port to SMK; delete the line and its file when SMK has the fix.
import { registerDeadViewerLayerFix } from './dead-viewer-layer';

export function registerSmkFixes(SMK: any): void {
  // A layer shown again before finishedLoading kept its dead mark and was removed.
  registerDeadViewerLayerFix(SMK);
}
