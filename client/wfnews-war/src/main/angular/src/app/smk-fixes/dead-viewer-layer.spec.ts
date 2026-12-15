import { registerDeadViewerLayerFix } from './dead-viewer-layer';

// Marks every hidden layer dead and never clears a mark, as SMK's updateLayersVisible does.
class FakeViewer {
  visible: Record<string, boolean> = {};
  deadViewerLayer: Record<string, boolean> = {};
  isDisplayContextItemVisible(id: string) {
    return !!this.visible[id];
  }
  updateLayersVisible() {
    Object.keys(this.visible)
      .filter((id) => !this.visible[id])
      .forEach((id) => (this.deadViewerLayer[id] = true));
    return 'updated';
  }
}

describe('registerDeadViewerLayerFix', () => {
  function patchedViewer() {
    const ViewerType = class extends FakeViewer {};
    registerDeadViewerLayerFix({ TYPE: { Viewer: { maplibre: ViewerType } } });
    return new ViewerType();
  }

  it('takes the dead mark off a layer that is shown again before finishedLoading', () => {
    const viewer = patchedViewer();
    viewer.visible = { 'area-restrictions': false, 'bans-and-prohibitions-cat1': true };
    viewer.updateLayersVisible();
    expect(viewer.deadViewerLayer).toEqual({ 'area-restrictions': true });

    viewer.visible['area-restrictions'] = true;
    viewer.visible['bans-and-prohibitions-cat1'] = false;
    expect(viewer.updateLayersVisible()).toBe('updated');

    expect(viewer.deadViewerLayer).toEqual({ 'bans-and-prohibitions-cat1': true });
  });

  it('keeps a merged group dead while any of its layers is hidden', () => {
    const viewer = patchedViewer();
    viewer.visible = { a: true, b: false };
    viewer.deadViewerLayer['a##b'] = true;

    viewer.updateLayersVisible();

    expect(viewer.deadViewerLayer['a##b']).toBe(true);
  });

  it('patches each viewer type once', () => {
    const ViewerType = class extends FakeViewer {};
    const smk = { TYPE: { Viewer: { maplibre: ViewerType } } };
    registerDeadViewerLayerFix(smk);
    const once = ViewerType.prototype.updateLayersVisible;
    registerDeadViewerLayerFix(smk);

    expect(ViewerType.prototype.updateLayersVisible).toBe(once);
  });
});
