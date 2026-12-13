import { CameraState, GameState } from '../types/game';
import {
  gridToScreen,
  RenderInputState,
  renderWorld,
  screenToGrid,
} from './renderer';

export interface WorldRendererFrame {
  state: GameState;
  camera: CameraState;
  input: RenderInputState;
  width: number;
  height: number;
  pixelRatio: number;
  timeSec: number;
}

export interface WorldRenderer {
  init(canvas: HTMLCanvasElement): void | Promise<void>;
  render(frame: WorldRendererFrame): void;
  screenToGrid(
    x: number,
    y: number,
    camera: CameraState,
    state: GameState,
    width: number,
    height: number
  ): { gx: number; gy: number } | null;
  gridToScreen(
    x: number,
    y: number,
    elevation: number,
    camera: CameraState,
    state: GameState,
    width: number,
    height: number
  ): { sx: number; sy: number } | null;
  dispose(): void;
}

export class Canvas2DWorldRenderer implements WorldRenderer {
  private canvas: HTMLCanvasElement | null = null;
  private context: CanvasRenderingContext2D | null = null;
  private pixelRatio = 1;

  init(canvas: HTMLCanvasElement): void {
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) {
      throw new Error('Unable to initialize the 2.5D canvas renderer.');
    }
    this.canvas = canvas;
    this.context = context;
  }

  render(frame: WorldRendererFrame): void {
    if (!this.canvas || !this.context) return;
    this.resize(frame.width, frame.height, frame.pixelRatio);
    this.context.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
    renderWorld(
      this.context,
      frame.state,
      frame.camera,
      frame.input,
      frame.width,
      frame.height,
      frame.timeSec
    );
  }

  screenToGrid(
    x: number,
    y: number,
    camera: CameraState,
    state: GameState,
    width: number,
    height: number
  ): { gx: number; gy: number } {
    return screenToGrid(x, y, camera, state, width, height);
  }

  gridToScreen(
    x: number,
    y: number,
    elevation: number,
    camera: CameraState,
    state: GameState,
    width: number,
    height: number
  ): { sx: number; sy: number } {
    return gridToScreen(x, y, elevation, camera, state, width, height);
  }

  dispose(): void {
    this.context = null;
    this.canvas = null;
  }

  private resize(width: number, height: number, pixelRatio: number): void {
    if (!this.canvas) return;
    this.pixelRatio = pixelRatio;
    const targetWidth = Math.max(1, Math.floor(width * pixelRatio));
    const targetHeight = Math.max(1, Math.floor(height * pixelRatio));
    if (this.canvas.width !== targetWidth) this.canvas.width = targetWidth;
    if (this.canvas.height !== targetHeight) this.canvas.height = targetHeight;
  }
}
