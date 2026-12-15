import { GeoJSON } from 'geojson';

export type SmkMap = any;

export class SmkApi {
  constructor(private smkMap: SmkMap) {}

  with<T>(block: (smk: SmkMap) => T, fail?: T) {
    if (!this.smkMap) {
      return fail;
    }

    return block(this.smkMap);
  }

  showFeature(acetate: string, geometry?: GeoJSON, opt?: object): void {
    if (!this.smkMap) {
return;
}

    this.smkMap.showFeature(acetate, geometry, opt);
  }

  panToFeature(geometry: GeoJSON, zoomIn?) {
    if (!this.smkMap) {
return;
}

    this.smkMap.$viewer.panToFeature(geometry, zoomIn);
  }

  setDisplayContextItemsVisible(
    ...layerVisibilities: {
      itemId: string;
      visible: boolean;
      reload?: boolean;
    }[]
  ): Promise<any> {
    if (!this.smkMap) {
      return Promise.reject();
    }

    const viewer = this.smkMap.$viewer;
    const displayLayers = viewer?.displayContext?.layers;
    const itemIdMap = displayLayers?.itemId;

    layerVisibilities.forEach(({ itemId: id, visible, reload }) => {
      if (itemIdMap) {
        if (!(id in itemIdMap) && !reload) {
          return;
        }
        const entries = itemIdMap[id];
        const needsChange =
          visible === false
            ? Boolean(entries?.[0]?.isVisible)
            : !entries?.every((entry: any) => Boolean(entry.isVisible));
        if (reload || needsChange) {
          displayLayers.setItemVisible(id, visible);
        }
      } else {
        displayLayers?.setItemVisible?.(id, visible);
      }

      if (reload && viewer?.layerIdPromise) {
        viewer.layerIdPromise[id] = null;
      }
    });

    return Promise.resolve(viewer.updateLayersVisible()).then((res) => {
      if (
        !viewer.loading &&
        viewer.deadViewerLayer &&
        Object.keys(viewer.deadViewerLayer).length > 0
      ) {
        viewer.finishedLoading?.();
      }
      return res;
    });
  }

  getVisibleLayers() {
    if (!this.smkMap) {
      return;
    }

    return this.smkMap.$viewer.visibleLayer;
  }

  withLayerConfig(layerId: string, block: (config) => void) {
    if (!this.smkMap) {
      return;
    }

    block(this.smkMap.$viewer.layerId[layerId].config);
  }

  /** Makes SMK fetch the data of each visible feature layer again. */
  reloadDataLayers(): Promise<void> {
    const viewer = this.smkMap?.$viewer;
    if (!viewer?.visibleLayer || !viewer.deadViewerLayer) {
      return Promise.resolve();
    }
    const keys = Object.keys(viewer.visibleLayer).filter((key) =>
      key.split('##').some((id) => loadsOnce(viewer.layerId?.[id]?.config)),
    );
    if (!keys.length) {
      return Promise.resolve();
    }

    // SMK reuses a layer that is on the map and removes one only in finishedLoading.
    keys.forEach((key) => {
      viewer.deadViewerLayer[key] = true;
      viewer.layerIdPromise[key] = null;
    });
    viewer.finishedLoading();
    return Promise.resolve(viewer.updateLayersVisible()).then(() => undefined);
  }
}

// These types fetch all their data once, when SMK creates the layer.
function loadsOnce(config: any): boolean {
  return config?.type === 'esri-feature' || (config?.type === 'vector' && !!config.dataUrl);
}
