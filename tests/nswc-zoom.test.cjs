const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('pinching zooms the chart and dragging moves it without browser gestures', () => {
  const handlers = {};
  const area = {
    clientWidth: 400, clientHeight: 400,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 400 }),
    addEventListener: (name, handler) => { handlers[name] = handler; }
  };
  const image = { parentElement: area, naturalWidth: 400, naturalHeight: 400, style: {}, addEventListener() {} };
  const context = vm.createContext({ window: { addEventListener() {} }, document: {
    addEventListener() {}, getElementById: () => image
  }, console });
  vm.runInContext(fs.readFileSync('app.js', 'utf8'), context);
  vm.runInContext('initializeNswcZoom()', context);
  const touch = (x, y) => ({ clientX: x, clientY: y });
  const fire = (name, touches) => {
    let prevented = false;
    handlers[name]({ touches, preventDefault() { prevented = true; } });
    return prevented;
  };
  assert.ok(fire('touchstart', [touch(150, 200), touch(250, 200)]));
  assert.ok(fire('touchmove', [touch(100, 200), touch(300, 200)]));
  assert.equal(image.style.transform, 'translate(0px, 0px) scale(2)');
  fire('touchend', [touch(100, 200)]);
  assert.ok(fire('touchmove', [touch(150, 200)]));
  assert.equal(image.style.transform, 'translate(50px, 0px) scale(2)');
  vm.runInContext('resetNswcZoom()', context);
  assert.equal(image.style.transform, 'translate(0px, 0px) scale(1)');
  let prevented = false;
  handlers.wheel({ clientX: 200, clientY: 200, deltaY: -400, deltaMode: 0, ctrlKey: true,
    preventDefault() { prevented = true; } });
  assert.ok(prevented);
  assert.ok(Number(image.style.transform.match(/scale\(([^)]+)\)/)[1]) > 1);
  handlers.wheel({ clientX: 200, clientY: 200, deltaX: 0, deltaY: 50, deltaMode: 0,
    preventDefault() {} });
  assert.match(image.style.transform, /translate\(0px, -50px\)/);
});
