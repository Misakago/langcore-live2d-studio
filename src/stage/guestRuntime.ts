import { parseRigManifest } from '../characters/parseRig';
import type { CharacterPack } from '../characters/types';
import { Live2DPhysicsEngine } from '../engine/physics';
import { Live2DWebGLRenderer } from '../engine/webglRenderer';
import {
  createDefaultParams,
  type ParamValues,
  type PhysicsConfig,
  type PhysicsExternalForce,
  type RenderOptions,
} from '../types/live2d';
import { applyActorView, applyLookShift, mirrorParams, type GuestActor } from './cast';

/**
 * One guest character on the shared stage: its own canvas, WebGL2 renderer and physics engine.
 * The studio's frame loop calls `step` once per frame with the live control frame; nothing in
 * here allocates per frame.
 */
export class GuestActorRuntime {
  private renderer: Live2DWebGLRenderer | null = null;
  private readonly physics = new Live2DPhysicsEngine();
  /** Last control frame this actor followed; replayed while the actor is unlinked. */
  private readonly held = createDefaultParams();
  private readonly scratch = createDefaultParams();
  private readonly view: RenderOptions = {
    showMeshWireframe: false,
    showPivots: false,
    showBounds: false,
    backgroundStyle: 'transparent',
    zoom: 1,
    panX: 0,
    panY: 0,
  };
  private ready = false;

  constructor(canvas: HTMLCanvasElement, onContextRestored: () => void) {
    this.renderer = new Live2DWebGLRenderer(canvas, { onContextRestored });
  }

  public async load(pack: CharacterPack, signal: AbortSignal): Promise<boolean> {
    const renderer = this.renderer;
    if (!renderer) return false;
    const res = await fetch(pack.rigUrl, { signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const manifest = parseRigManifest((await res.json()) as unknown, pack.id);
    const loaded = await renderer.loadRig(manifest, pack.render, signal);
    if (signal.aborted || !loaded) return false;
    const parts: Record<string, { visible: boolean; opacity: number }> = {};
    for (const p of manifest.parts) parts[p.id] = { visible: p.visible, opacity: p.opacity };
    renderer.updatePartState(parts);
    this.physics.reset();
    this.ready = true;
    return true;
  }

  /**
   * @param frame    live control frame (pre-physics); never mutated
   * @param stageView stage-level zoom / pan before any per-actor offset
   * @param lookAtCursor true in cursor-follow mode: the actor looks at the pointer from its own spot
   */
  public step(
    dt: number,
    frame: ParamValues,
    actor: GuestActor,
    stageView: RenderOptions,
    physicsConfig: PhysicsConfig,
    allowAutoBlink: boolean,
    externalForce: PhysicsExternalForce | undefined,
    lookAtCursor: boolean
  ): void {
    const renderer = this.renderer;
    if (!renderer || !this.ready) return;

    let input = this.held;
    let autoBlink = true;
    if (actor.linked) {
      if (actor.mirror) mirrorParams(frame, this.scratch);
      else Object.assign(this.scratch, frame);
      if (lookAtCursor) {
        const shift = actor.offsetX * stageView.zoom;
        applyLookShift(this.scratch, actor.mirror ? -shift : shift);
      }
      Object.assign(this.held, this.scratch);
      input = this.scratch;
      autoBlink = allowAutoBlink;
    }

    const finalParams = this.physics.update(
      dt,
      input,
      physicsConfig,
      autoBlink,
      actor.linked ? externalForce : undefined
    );
    renderer.render(finalParams, applyActorView(stageView, actor, this.view));
  }

  public dispose(): void {
    this.ready = false;
    this.renderer?.dispose();
    this.renderer = null;
  }
}

/** Live runtimes keyed by `GuestActor.key`; owned by App, filled by `GuestActorCanvas`. */
export type GuestRuntimeRegistry = Map<string, GuestActorRuntime>;
