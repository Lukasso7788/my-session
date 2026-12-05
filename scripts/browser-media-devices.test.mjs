import assert from 'node:assert/strict';
import test from 'node:test';
import {groupBrowserMediaDevices,selectEnumeratedDeviceId} from '../src/lib/browserMediaDevices.ts';
const device=(kind,deviceId,label='Device')=>({kind,deviceId,label,groupId:''});
test('groups all device kinds without collapsing default aliases across kinds',()=>{
 const mic=device('audioinput','default'),camera=device('videoinput','default'),speaker=device('audiooutput','default');
 const groups=groupBrowserMediaDevices([mic,camera,mic,speaker,device('audioinput','usb')]);
 assert.equal(groups.audioInputs.length,2);assert.equal(groups.videoInputs.length,1);assert.equal(groups.audioOutputs.length,1);
});
test('privacy-masked or temporarily empty lists retain saved device preference',()=>{
 assert.equal(selectEnumeratedDeviceId('usb',[]),'usb');
 assert.equal(selectEnumeratedDeviceId('usb',[device('audioinput','', '')]),'usb');
});
test('keeps a present chosen device and falls back only when it is actually absent',()=>{
 const inputs=[device('audioinput','default'),device('audioinput','usb')];
 assert.equal(selectEnumeratedDeviceId('usb',inputs),'usb');
 assert.equal(selectEnumeratedDeviceId('removed',inputs),'default');
});
