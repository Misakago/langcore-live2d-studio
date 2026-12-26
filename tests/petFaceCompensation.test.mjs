import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { computeEyeAndGazeParams } from 'banana-live2d-player/tracking';
import ts from 'typescript';

test('Pet enables eye compensation for both background telemetry and rendered frames', () => {
  const source = readFileSync(new URL('../src/PetApp.tsx', import.meta.url), 'utf8');
  const app = ts.createSourceFile('PetApp.tsx', source, ts.ScriptTarget.Latest, true);
  const paths = new Set();
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
      && node.expression.name.text === 'step' && node.expression.expression.getText(app) === 'trackerRef.current') {
      const options = node.arguments[1];
      assert.ok(options && ts.isObjectLiteralExpression(options), 'Expected Pet tracker options');
      const flag = options.properties.findLast(p =>
        ts.isSpreadAssignment(p) || p.name?.text === 'petEyeCompensation'
      );
      assert.equal(flag?.initializer?.kind, ts.SyntaxKind.TrueKeyword, 'Pet tracker must enable eye compensation');
      for (let parent = node.parent; parent; parent = parent.parent) {
        if (ts.isCallExpression(parent) && parent.expression.name?.text === 'setInterval') paths.add('telemetry');
        if (ts.isPropertyAssignment(parent) && parent.name.text === 'onFrame') paths.add('render');
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(app);
  assert.deepEqual(paths, new Set(['telemetry', 'render']));
});

const lookingDown = {
  blinkL: 0.26, blinkR: 0.27, wideL: 0, wideR: 0,
  lookOutL: 0, lookInL: 0.6, lookOutR: 0.6, lookInR: 0,
  lookUp: 0, lookDown: 0.5, eyeSensitivity: 1.15,
};

test('pet compensation keeps eyes open while looking down and mirrors horizontal gaze', () => {
  for (const mirror of [false, true]) {
    const direct = computeEyeAndGazeParams({ ...lookingDown, mirror, petMode: false });
    const pet = computeEyeAndGazeParams({ ...lookingDown, mirror, petMode: true });
    assert.ok(pet.eyeLOpen > direct.eyeLOpen && pet.eyeROpen > direct.eyeROpen);
    assert.ok(pet.eyeLOpen >= 0.92 && pet.eyeROpen >= 0.92);
    assert.ok(Math.abs(pet.gazeY) < Math.abs(direct.gazeY) && Math.abs(pet.gazeY) <= 0.35);
    assert.ok(mirror ? pet.gazeX > 0.5 : pet.gazeX < -0.5);
  }
});

test('downward gaze compensation preserves an intentional wink and a full blink', () => {
  for (const mirror of [false, true]) {
    const wink = { ...lookingDown, petMode: true, mirror, blinkL: 1 };
    const one = computeEyeAndGazeParams(wink);
    assert.equal(mirror ? one.eyeROpen : one.eyeLOpen, 0);
    assert.ok((mirror ? one.eyeLOpen : one.eyeROpen) > 0.9);
    const both = computeEyeAndGazeParams({ ...wink, blinkR: 1 });
    assert.equal(both.eyeLOpen, 0);
    assert.equal(both.eyeROpen, 0);
  }
});
