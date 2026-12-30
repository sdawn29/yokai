import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deviceCommands, touchDevice } from '../src/main/touch-device';

test('a phone and a tablet are Android devices with touch, and the rest are the browser itself', () => {
  assert.equal(touchDevice({ name: 'phone', turned: true }), 'phone');
  assert.equal(touchDevice({ name: 'desktop' }), undefined);
  assert.equal(touchDevice(undefined), undefined);
  const told = (device?: 'phone' | 'tablet') => Object.fromEntries(deviceCommands(device, '146.0.7680.2')) as Record<string, { enabled?: boolean; userAgent?: string }>;
  assert.match(told('phone')['Emulation.setUserAgentOverride']!.userAgent!, /Android.* Chrome\/146\.0\.0\.0 Mobile Safari/);
  assert.match(told('tablet')['Emulation.setUserAgentOverride']!.userAgent!, /Android.* Chrome\/146\.0\.0\.0 Safari/);
  assert.equal(told('phone')['Emulation.setTouchEmulationEnabled']!.enabled, true);
  assert.deepEqual([told()['Emulation.setTouchEmulationEnabled']!.enabled, told()['Emulation.setEmitTouchEventsForMouse']!.enabled, told()['Emulation.setUserAgentOverride']!.userAgent], [false, false, '']);
});
