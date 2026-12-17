import { PageData, Interaction } from './types';
import { interpolateColor } from './utils';
import { HeatmapConfig } from './config';

interface DensityGrid {
  width: number;
  height: number;
  cellSize: number;
  grid: number[][];
  counts: number[][];
  maxDensity: number;
}

const HOVER_WEIGHT = 0.25;
const DENSITY_VISIBILITY_THRESHOLD = 0.03;
const GAUSSIAN_SUPPORT_SIGMAS = 2.8;

export class HeatmapGenerator {
  private config: HeatmapConfig;

  constructor(config: HeatmapConfig) {
    this.config = config;
  }

  private getDimensions(pageData: PageData): { width: number; height: number } {
    return {
      width: pageData.viewportWidth || this.config.viewportWidth,
      height: pageData.viewportHeight || this.config.viewportHeight,
    };
  }

  private getMatchingInteractions(pageData: PageData): Interaction[] {
    const { width, height } = this.getDimensions(pageData);
    return pageData.interactions.filter((interaction) => {
      if (interaction.viewportWidth && interaction.viewportWidth !== width) {
        return false;
      }
      if (interaction.viewportHeight && interaction.viewportHeight !== height) {
        return false;
      }
      return true;
    });
  }

  generate(pageData: PageData): string {
    const base64 = pageData.screenshots[0] || '';
    const { width, height } = this.getDimensions(pageData);
    const interactions = this.getMatchingInteractions(pageData);

    if (!interactions.length) {
      return this.createSvgWithImage(base64, '', width, height);
    }

    const densityGrid = this.computeDensityGrid(
      interactions,
      width,
      height,
      this.config.heatmapRadius,
      pageData.screenshotScroll
    );

    const overlay = this.renderDensityOverlay(densityGrid);

    return this.createSvgWithImage(base64, overlay, width, height);
  }

  private computeDensityGrid(
    interactions: Interaction[],
    viewportWidth: number,
    viewportHeight: number,
    radius: number,
    screenshotScroll?: { x: number; y: number }
  ): DensityGrid {
    const effectiveRadius = Math.max(1, radius);
    // Treat heatmapRadius as the visible hotspot radius (CSS pixels).
    const sigma = effectiveRadius / 2;
    const cellSize = Math.max(1, Math.floor(effectiveRadius / 6));
    const gridWidth = Math.max(1, Math.ceil(viewportWidth / cellSize));
    const gridHeight = Math.max(1, Math.ceil(viewportHeight / cellSize));

    const grid: number[][] = Array.from({ length: gridHeight }, () =>
      new Array<number>(gridWidth).fill(0)
    );
    const counts: number[][] = Array.from({ length: gridHeight }, () =>
      new Array<number>(gridWidth).fill(0)
    );

    const offsetX = screenshotScroll?.x || 0;
    const offsetY = screenshotScroll?.y || 0;
    const supportPixels = sigma * GAUSSIAN_SUPPORT_SIGMAS;
    const supportCells = Math.max(1, Math.ceil(supportPixels / cellSize));

    for (const interaction of interactions) {
      const weight =
        interaction.weight ?? (interaction.type === 'hover' ? HOVER_WEIGHT : 1);
      if (weight <= 0) {
        continue;
      }

      // Interaction coordinates are stored in document space; convert into
      // the screenshot's viewport space.
      const px = interaction.x - offsetX;
      const py = interaction.y - offsetY;
      const cellX = Math.floor(px / cellSize);
      const cellY = Math.floor(py / cellSize);

      for (let dy = -supportCells; dy <= supportCells; dy++) {
        for (let dx = -supportCells; dx <= supportCells; dx++) {
          const gx = cellX + dx;
          const gy = cellY + dy;

          if (gx < 0 || gx >= gridWidth || gy < 0 || gy >= gridHeight) {
            continue;
          }

          const centerX = (gx + 0.5) * cellSize;
          const centerY = (gy + 0.5) * cellSize;
          const deltaX = centerX - px;
          const deltaY = centerY - py;
          const distanceSquared = deltaX * deltaX + deltaY * deltaY;

          if (distanceSquared > supportPixels * supportPixels) {
            continue;
          }

          const weightValue =
            weight * Math.exp(-distanceSquared / (2 * sigma * sigma));

          if (weightValue <= 0.0001) {
            continue;
          }

          grid[gy][gx] += weightValue;
          counts[gy][gx] += 1;
        }
      }
    }

    let maxDensity = 0;
    for (let y = 0; y < gridHeight; y++) {
      for (let x = 0; x < gridWidth; x++) {
        if (grid[y][x] > maxDensity) {
          maxDensity = grid[y][x];
        }
      }
    }

    return { width: gridWidth, height: gridHeight, cellSize, grid, counts, maxDensity };
  }

  private renderDensityOverlay(densityGrid: DensityGrid): string {
    const { grid, counts, width, height, cellSize, maxDensity } = densityGrid;
    const circles: string[] = [];

    if (maxDensity <= 0) {
      return '';
    }

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const density = grid[y][x];
        if (density <= 0) {
          continue;
        }
        const normalized = density / maxDensity;
        if (normalized < DENSITY_VISIBILITY_THRESHOLD) {
          continue;
        }

        const color = interpolateColor(normalized);
        const cx = (x + 0.5) * cellSize;
        const cy = (y + 0.5) * cellSize;
        const circleRadius = cellSize * (0.75 + 0.75 * Math.sqrt(normalized));
        const count = counts[y][x];

        circles.push(
          `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${circleRadius.toFixed(
            1
          )}" fill="${color}" data-count="${count}" style="mix-blend-mode: multiply;"/>`
        );
      }
    }

    return circles.join('\n');
  }

  private createSvgWithImage(
    base64: string,
    overlay: string,
    width: number,
    height: number
  ): string {
    return `<svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" preserveAspectRatio="xMidYMid meet">
  <image x="0" y="0" width="${width}" height="${height}" xlink:href="data:image/jpeg;base64,${base64}" />
  <g opacity="${this.config.heatmapOpacity}">
    ${overlay}
  </g>
</svg>`;
  }

  generateOverlaySvg(pageData: PageData): string {
    const interactions = this.getMatchingInteractions(pageData);
    if (!interactions.length) {
      return '';
    }

    const { width, height } = this.getDimensions(pageData);
    const densityGrid = this.computeDensityGrid(
      interactions,
      width,
      height,
      this.config.heatmapRadius,
      pageData.screenshotScroll
    );

    const overlay = this.renderDensityOverlay(densityGrid);

    return `<svg viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet">
  <g opacity="${this.config.heatmapOpacity}">
    ${overlay}
  </g>
</svg>`;
  }
}
