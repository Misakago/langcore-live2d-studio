import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';

const main = new URL('../electron/pet-main.cjs', import.meta.url);
const require = createRequire(main);
const { getDefaultBounds, validateBoundsOnDisplays, PET_ASPECT_RATIO } = require('./petBounds.cjs');

const large = { x: 0, y: 0, width: 2560, height: 1400 };
const small = { x: 0, y: 0, width: 1280, height: 680 };
const right = { x: 2560, y: 0, width: 1920, height: 1040 };
const big = { x: 1200, y: 100, width: 780, height: 1055 };

function assertInside(b, area) {
  assert.ok(b.x >= area.x && b.x + b.width <= area.x + area.width, `x: ${JSON.stringify(b)}`);
  assert.ok(b.y >= area.y && b.y + b.height <= area.y + area.height, `y: ${JSON.stringify(b)}`);
}

async function launchPet(saved, workAreas, platformInput = {}) {
  const ipcMain = Object.assign(new EventEmitter(), { handle() {} });
  const timers = new Map();
  const intervals = new Map();
  let nextTimer = 1;
  let areas = workAreas;
  let ready;
  let win;
  const written = [];
  const cursor = { x: 0, y: 0 };
  const contents = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    setWindowOpenHandler() {},
    getBackgroundThrottling: () => false,
    setBackgroundThrottling() {},
    send() {},
  });
  class BrowserWindow extends EventEmitter {
    constructor({ x, y, width, height }) {
      super();
      win = this;
      this.bounds = { x, y, width, height };
    }
    webContents = contents;
    moves = 0;
    shapes = 0;
    isDestroyed() { return false; }
    getBounds() { return { ...this.bounds }; }
    setBounds(next) { this.moves += 1; this.bounds = { ...next }; }
    setShape() { this.shapes += 1; }
    getNativeWindowHandle() { return Buffer.alloc(8, 1); }
    setAlwaysOnTop() {}
    setIgnoreMouseEvents() {}
    loadURL() {}
  }
  const screen = Object.assign(new EventEmitter(), {
    getPrimaryDisplay: () => ({ workArea: areas[0] }),
    getAllDisplays: () => areas.map((workArea) => ({ workArea })),
    getDisplayMatching: () => ({ workArea: areas[0] }),
    getCursorScreenPoint: () => ({ ...cursor }),
  });
  const electron = {
    ipcMain,
    BrowserWindow,
    screen,
    app: {
      on() {},
      getPath: () => '.',
      requestSingleInstanceLock: () => true,
      whenReady: () => (ready = Promise.resolve()),
    },
    session: {
      defaultSession: { setPermissionCheckHandler() {}, setPermissionRequestHandler() {} },
    },
    nativeImage: { createFromPath: () => ({ isEmpty: () => false }) },
    Tray: class extends EventEmitter { setToolTip() {} setContextMenu() {} },
    Menu: { setApplicationMenu() {}, buildFromTemplate: () => ({}) },
  };
  runInNewContext(readFileSync(main, 'utf8'), {
    __dirname: '.',
    process: { argv: [], platform: 'linux', on() {} },
    setTimeout(fn) {
      timers.set(nextTimer, fn);
      return nextTimer++;
    },
    clearTimeout: (id) => timers.delete(id),
    setInterval(fn) {
      intervals.set(nextTimer, fn);
      return nextTimer++;
    },
    clearInterval: (id) => intervals.delete(id),
    require(id) {
      if (id === 'electron') return electron;
      if (id === 'node:fs') {
        return {
          existsSync: () => true,
          readFileSync: () => JSON.stringify(saved),
          writeFileSync: (_file, json) => written.push(JSON.parse(json)),
        };
      }
      if (id === './petInput.cjs') return { ...require(id), createPlatformInput: () => platformInput };
      return require(id);
    },
  });
  await ready;
  await null;
  return {
    win,
    written,
    cursor,
    emit: (channel, ...args) => ipcMain.emit(channel, { sender: contents }, ...args),
    quit() {
      win.emit('close');
      return written.at(-1);
    },
    pendingTimers: () => timers.size,
    changeDisplays(nextAreas, ...events) {
      areas = nextAreas;
      for (const event of events) screen.emit(event);
    },
    runIntervals() {
      for (const fn of [...intervals.values()]) fn();
    },
    flushTimers() {
      while (timers.size > 0) {
        const [id, fn] = timers.entries().next().value;
        timers.delete(id);
        fn();
      }
    },
  };
}

test('restoring a pet larger than the current display shrinks it into view', () => {
  const restored = validateBoundsOnDisplays({ x: 100, y: 0, width: 780, height: 1055 }, [small], small);
  assertInside(restored, small);
  assert.ok(Math.abs(restored.width / restored.height - PET_ASPECT_RATIO) < 0.01);
});

test('restoring keeps a pet tucked against an edge, including a few pixels of DIP rounding', () => {
  for (const saved of [
    { x: -150, y: 300, width: 340, height: 460 },
    { x: -150, y: 0, width: 505, height: 683 },
  ]) {
    assert.deepEqual(validateBoundsOnDisplays(saved, [small], small), saved);
  }
});

test('lowering the resolution refits a large pet once without saving the temporary bounds', async () => {
  const pet = await launchPet(big, [large]);
  pet.changeDisplays([small], 'display-metrics-changed', 'display-metrics-changed');
  assert.equal(pet.pendingTimers(), 1);
  pet.flushTimers();
  assertInside(pet.win.getBounds(), small);
  assert.equal(pet.win.moves, 1);
  assert.deepEqual(pet.quit(), big);
});

test('unplugging the display under the pet moves it to the primary at the same size', async () => {
  const pet = await launchPet({ x: 3000, y: 200, width: 400, height: 541 }, [large, right]);
  pet.changeDisplays([large], 'display-removed');
  pet.flushTimers();
  const bounds = pet.win.getBounds();
  assertInside(bounds, large);
  assert.deepEqual([bounds.width, bounds.height], [400, 541]);
});

test('display changes that leave the pet visible do not move it', async () => {
  const saved = { x: -150, y: 300, width: 340, height: 460 };
  const pet = await launchPet(saved, [large]);
  pet.changeDisplays([large, right], 'display-added');
  pet.flushTimers();
  pet.changeDisplays([large], 'display-removed', 'display-metrics-changed');
  pet.flushTimers();
  assert.equal(pet.win.moves, 0);
  assert.deepEqual(pet.win.getBounds(), saved);
});

test('a display change refreshes the region even when the DIP size stays the same', async () => {
  const pet = await launchPet({ x: 100, y: 100, width: 340, height: 460 }, [large]);
  const shapes = pet.win.shapes;
  pet.changeDisplays([large], 'display-metrics-changed');
  pet.flushTimers();
  assert.equal(pet.win.moves, 0);
  assert.equal(pet.win.shapes, shapes + 1);
});

test('restoring the resolution brings back the size and position the user chose', async () => {
  const pet = await launchPet(big, [large]);
  for (const areas of [[small], [{ ...small, height: 600 }], [large]]) {
    pet.changeDisplays(areas, 'display-metrics-changed');
    pet.flushTimers();
  }
  assert.deepEqual(pet.win.getBounds(), big);
  assert.deepEqual(pet.quit(), big);
});

test('reconnecting a display restores the pet even if the OS moved it first', async () => {
  const saved = { x: 3000, y: 200, width: 400, height: 541 };
  for (const osMovesFirst of [true, false]) {
    const pet = await launchPet(saved, [large, right]);
    if (osMovesFirst) {
      pet.win.bounds = { ...saved, x: 900 };
      pet.win.emit('moved');
    }
    pet.changeDisplays([large], 'display-removed');
    if (!osMovesFirst) {
      pet.win.bounds = { ...saved, x: 900 };
      pet.win.emit('moved');
    }
    pet.flushTimers();
    assert.deepEqual(pet.win.getBounds(), { ...saved, x: 900 });
    pet.changeDisplays([large, right], 'display-added');
    pet.flushTimers();
    assert.deepEqual(pet.win.getBounds(), saved);
    assert.deepEqual(pet.quit(), saved);
  }
});

test('a first run without saved bounds also returns to its starting spot', async () => {
  const pet = await launchPet(null, [large]);
  const start = pet.win.getBounds();
  pet.win.bounds = { ...start, x: 900, y: 200 };
  pet.changeDisplays([small], 'display-metrics-changed');
  pet.flushTimers();
  pet.changeDisplays([large], 'display-metrics-changed');
  pet.flushTimers();
  assert.deepEqual(pet.win.getBounds(), start);
});

test('restarting on a small display keeps the saved bounds until the large one returns', async () => {
  const pet = await launchPet(big, [small]);
  assertInside(pet.win.getBounds(), small);
  assert.deepEqual(pet.quit(), big);
  pet.changeDisplays([large], 'display-metrics-changed');
  pet.flushTimers();
  assert.deepEqual(pet.win.getBounds(), big);
});

const userChanges = {
  drag(pet) {
    pet.emit('pet:drag-start');
    pet.cursor.x -= 60;
    pet.emit('pet:drag-move');
    pet.emit('pet:drag-end');
  },
  'wheel zoom'(pet) {
    pet.emit('pet:wheel-zoom', 1);
  },
  'corner resize'(pet) {
    pet.emit('pet:resize-start');
    pet.cursor.x -= 80;
    pet.emit('pet:resize-move');
    pet.emit('pet:resize-end');
  },
  reset(pet) {
    pet.emit('pet:reset-bounds');
  },
};

for (const [name, change] of Object.entries(userChanges)) {
  test(`user ${name} after a refit wins over the earlier bounds`, async () => {
    const pet = await launchPet(big, [large]);
    pet.changeDisplays([small], 'display-metrics-changed');
    pet.flushTimers();
    const refitted = pet.win.getBounds();
    change(pet);
    pet.flushTimers();
    const chosen = pet.win.getBounds();
    assert.notDeepEqual(chosen, refitted);
    pet.changeDisplays([large], 'display-metrics-changed');
    pet.flushTimers();
    assert.deepEqual(pet.win.getBounds(), chosen);
    assert.deepEqual(pet.quit(), chosen);
  });
}

test('clicking the pet after a refit does not discard the earlier bounds', async () => {
  const pet = await launchPet(big, [large]);
  pet.changeDisplays([small], 'display-metrics-changed');
  pet.flushTimers();
  pet.emit('pet:drag-start');
  pet.emit('pet:drag-end');
  pet.flushTimers();
  assert.deepEqual(pet.quit(), big);
});

test('a move from outside the app is still saved when no display changed', async () => {
  const pet = await launchPet({ x: 100, y: 100, width: 340, height: 460 }, [large]);
  pet.win.bounds.x = 700;
  pet.win.emit('moved');
  pet.flushTimers();
  assert.equal(pet.quit().x, 700);
});

test('refitting during a Win32 drag ends it like a drop and refreshes the region', async () => {
  let cursorX = 100;
  const physicalMoves = [];
  const pet = await launchPet({ x: 3000, y: 200, width: 400, height: 541 }, [large, right], {
    hasLeftMousePolling: true,
    isLeftMousePressed: () => true,
    win32Api: {
      GetWindowLongW: () => 0,
      SetWindowLongW() {},
      DwmSetWindowAttribute() {},
      SetWindowPos() {},
      readPhysicalCursor(out) { out[0] = cursorX; out[1] = 100; return true; },
      getPhysicalWindowOrigin: () => ({ x: 3000, y: 200 }),
      moveWindowPhysical: (_hwnd, x) => physicalMoves.push(x),
    },
  });
  pet.emit('pet:drag-start');
  cursorX = 150;
  pet.runIntervals();
  assert.deepEqual(physicalMoves, [3050]);
  const shapes = pet.win.shapes;
  pet.changeDisplays([large], 'display-removed');
  pet.flushTimers();
  assertInside(pet.win.getBounds(), large);
  assert.ok(pet.win.shapes > shapes);
  cursorX = 200;
  pet.runIntervals();
  assert.deepEqual(physicalMoves, [3050]);
});

test('startup still falls back to the default spot when the saved display is gone', async () => {
  const pet = await launchPet({ x: 3000, y: 200, width: 400, height: 541 }, [large]);
  assert.deepEqual(pet.win.getBounds(), getDefaultBounds(large));
});
