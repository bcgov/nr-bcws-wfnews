import { SmkApi } from './smk';

describe('SmkApi setDisplayContextItemsVisible', () => {
  it('skips setItemVisible for unchanged or unknown items when itemId map exists, and flushes deadViewerLayer when idle', async () => {
    const itemId: Record<string, Array<{ isVisible: boolean }>> = {
      'area-restrictions': [{ isVisible: false }],
      'bans-and-prohibitions-cat1': [{ isVisible: true }],
      'fire-perimeters': [{ isVisible: true }],
    };
    const setItemVisible = jasmine.createSpy('setItemVisible').and.callFake((id: string, v: boolean) => {
      itemId[id] = [{ isVisible: v }];
    });
    const updateLayersVisible = jasmine.createSpy('updateLayersVisible').and.returnValue(Promise.resolve('updated'));
    const finishedLoading = jasmine.createSpy('finishedLoading');
    const layerIdPromise: Record<string, any> = { 'fire-perimeters': Promise.resolve() };

    const api = new SmkApi({
      $viewer: {
        loading: false,
        deadViewerLayer: { 'bans-and-prohibitions-cat1': true },
        layerIdPromise,
        displayContext: {
          layers: {
            itemId,
            setItemVisible,
          },
        },
        updateLayersVisible,
        finishedLoading,
      },
    });

    const result = await api.setDisplayContextItemsVisible(
      { itemId: 'area-restrictions', visible: true },
      { itemId: 'bans-and-prohibitions-cat1', visible: false },
      { itemId: 'fire-perimeters', visible: true }, // unchanged -> skipped
      { itemId: 'unknown-layer', visible: false }, // missing from itemId -> skipped
    );

    expect(result).toBe('updated');
    expect(setItemVisible).toHaveBeenCalledTimes(2);
    expect(setItemVisible).toHaveBeenCalledWith('area-restrictions', true);
    expect(setItemVisible).toHaveBeenCalledWith('bans-and-prohibitions-cat1', false);
    expect(updateLayersVisible).toHaveBeenCalledTimes(1);
    expect(finishedLoading).toHaveBeenCalledTimes(1);

    // reload: true forces setItemVisible and clears layerIdPromise
    await api.setDisplayContextItemsVisible({ itemId: 'fire-perimeters', visible: true, reload: true });
    expect(setItemVisible).toHaveBeenCalledTimes(3);
    expect(layerIdPromise['fire-perimeters']).toBeNull();
  });

  it('does not call finishedLoading while viewer.loading is true or deadViewerLayer is empty', async () => {
    const setItemVisible = jasmine.createSpy('setItemVisible');
    const finishedLoading = jasmine.createSpy('finishedLoading');

    const viewer = {
      loading: true,
      deadViewerLayer: { 'area-restrictions': true },
      displayContext: { layers: { setItemVisible } },
      updateLayersVisible: () => Promise.resolve(),
      finishedLoading,
    };

    const api = new SmkApi({ $viewer: viewer });
    await api.setDisplayContextItemsVisible({ itemId: 'area-restrictions', visible: false });
    expect(setItemVisible).toHaveBeenCalledWith('area-restrictions', false);
    expect(finishedLoading).not.toHaveBeenCalled();

    viewer.loading = false;
    viewer.deadViewerLayer = {} as any;
    await api.setDisplayContextItemsVisible({ itemId: 'area-restrictions', visible: true });
    expect(finishedLoading).not.toHaveBeenCalled();
  });
});
