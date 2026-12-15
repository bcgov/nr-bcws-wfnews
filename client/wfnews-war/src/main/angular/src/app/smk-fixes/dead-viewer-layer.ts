// Temporary SMK-defect patch: remove it when SMK clears deadViewerLayer itself.

function isShown(viewer: any, key: string): boolean {
  return key.split('##').every((id) => viewer.isDisplayContextItemVisible?.(id));
}

/**
 * SMK marks a hidden layer dead and removes it in finishedLoading, but keeps the mark when
 * the layer is shown again first, so finishedLoading then removes a visible layer.
 */
export function registerDeadViewerLayerFix(SMK: any): void {
  Object.values(SMK?.TYPE?.Viewer || {}).forEach((ViewerType: any) => {
    const proto = ViewerType?.prototype;
    if (typeof proto?.updateLayersVisible !== 'function' || proto._wfnewsDeadLayerPatched) {
      return;
    }
    const original = proto.updateLayersVisible;
    proto.updateLayersVisible = function (...args: any[]) {
      // SMK marks dead layers before it returns, so the marks can be checked here.
      const result = original.apply(this, args);
      const dead = this.deadViewerLayer;
      if (dead) {
        Object.keys(dead)
          .filter((key) => isShown(this, key))
          .forEach((key) => delete dead[key]);
      }
      return result;
    };
    proto._wfnewsDeadLayerPatched = true;
  });
}
