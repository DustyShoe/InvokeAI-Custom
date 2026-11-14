import type { CanvasInpaintMaskLayerContract } from '@workbench/canvas-engine/contracts';
import type { Vec2 } from '@workbench/canvas-engine/types';

import { lookupDocumentLeaf } from '@workbench/canvas-engine/document-model/documentModel';
import { getDocumentLeaves } from '@workbench/canvas-engine/document/documentIndex';
import { leafEditRefusal } from '@workbench/canvas-engine/document/layerEligibility';
import { DEFAULT_INPAINT_MASK_FILL, nextInpaintMaskName } from '@workbench/canvas-engine/document/layerFactories';

import type { ToolContext } from './tool';

import { MASK_PAINT_COLOR } from './paintConstants';
import { commitShapePixels, polygonShapeFrom } from './shapePixels';

/** Adds a closed lasso to the inpaint mask; Alt erases its footprint. Pixel selections restrict the edit. */
export const commitLassoMask = (ctx: ToolContext, points: readonly Vec2[], subtract: boolean): void => {
  const document = ctx.getDocument();
  const placed = polygonShapeFrom(points, { fill: MASK_PAINT_COLOR, stroke: null, strokeWidth: 0 });
  if (!document || !placed) {
    return;
  }
  const layers = getDocumentLeaves(document);
  const masks = layers
    .filter((layer) => layer.type === 'inpaint_mask')
    .filter((layer) => {
      const leaf = lookupDocumentLeaf(document, layer.id);
      return leaf?.contributionEnabled;
    });
  const existing = masks.find((layer) => layer.id === document.selectedLayerId) ?? masks[0];
  if (!existing && subtract) {
    return;
  }
  if (existing) {
    const leaf = lookupDocumentLeaf(document, existing.id);
    const refusal = leaf && leafEditRefusal(leaf);
    if (refusal) {
      ctx.reportEditRefusal?.({ layerId: existing.id, layerName: existing.name, status: refusal });
      return;
    }
    if (existing.mask.bitmap) {
      const cache = ctx.layers.get(existing.id);
      if (!cache || cache.stale) {
        ctx.requestLayerRasterization?.(existing.id);
        ctx.reportEditRefusal?.({ layerId: existing.id, layerName: existing.name, status: 'layer-loading' });
        return;
      }
    }
  }
  const layer: CanvasInpaintMaskLayerContract = existing ?? {
    blendMode: 'normal',
    id: ctx.createLayerId(),
    isEnabled: true,
    isLocked: false,
    mask: { bitmap: null, fill: { ...DEFAULT_INPAINT_MASK_FILL } },
    name: nextInpaintMaskName(layers.map((candidate) => candidate.name)),
    opacity: 1,
    transform: { rotation: 0, scaleX: 1, scaleY: 1, x: 0, y: 0 },
    type: 'inpaint_mask',
  };
  commitShapePixels(ctx, layer, placed, subtract ? 'cutout' : 'draw', {
    ...(existing ? {} : { createdLayer: { anchor: ctx.captureInsertionAnchor('inpaint_mask', null), layer } }),
    tool: subtract ? 'lasso-mask-cutout' : 'lasso-mask',
  });
};
