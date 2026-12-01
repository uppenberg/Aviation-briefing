const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('AWOS pinch zooms the report while one finger can scroll normally', () => {
  const handlers = {};
  const area = {
    scrollLeft: 0, scrollTop: 0,
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
    addEventListener: (name, handler) => { handlers[name] = handler; }
  };
  const report = { parentElement: area, style: {} };
  const context = vm.createContext({ window: { addEventListener() {} }, document: {
    addEventListener() {}, getElementById: () => report
  }, console });
  vm.runInContext(fs.readFileSync('app.js', 'utf8'), context);
  vm.runInContext('initializeAwosZoom()', context);
  const touch = (x, y) => ({ clientX: x, clientY: y });
  const fire = (name, touches) => {
    let prevented = false;
    handlers[name]({ touches, preventDefault() { prevented = true; } });
    return prevented;
  };
  assert.equal(fire('touchstart', [touch(150, 200)]), false);
  assert.ok(fire('touchstart', [touch(150, 200), touch(250, 200)]));
  assert.ok(fire('touchmove', [touch(100, 200), touch(300, 200)]));
  assert.equal(report.style.fontSize, '28px');
  assert.equal(area.scrollLeft, 200);
  assert.equal(area.scrollTop, 200);
  fire('touchend', [touch(100, 200)]);
  assert.equal(fire('touchmove', [touch(110, 200)]), false);
  vm.runInContext('resetAwosZoom()', context);
  assert.equal(report.style.fontSize, '');
  assert.equal(area.scrollTop, 0);
});
