import assert from 'node:assert/strict';
import test from 'node:test';
import { RoomSoundscapeEngine } from '../src/lib/roomSoundscapes.ts';

let gesture = false;
class FakeAudio extends EventTarget {
  static instances = [];
  static rejection = null;
  readyState = 0;
  duration = 120;
  currentTime = 0;
  paused = true;
  volume = 0;
  muted = false;
  calls = [];
  constructor() { super(); FakeAudio.instances.push(this); }
  play() {
    this.calls.push({gesture, volume:this.volume, muted:this.muted});
    if (FakeAudio.rejection) return Promise.reject(FakeAudio.rejection);
    if (!gesture) return Promise.reject(new DOMException('User activation required','NotAllowedError'));
    this.paused=false;
    return Promise.resolve();
  }
  pause() { this.paused=true; }
  removeAttribute() {}
  load() {}
  loaded() { this.readyState=1; this.dispatchEvent(new Event('loadedmetadata')); }
}
globalThis.Audio=FakeAudio;
globalThis.HTMLMediaElement={HAVE_METADATA:1};
globalThis.window=Object.assign(globalThis,{location:{href:'https://mysession.club/5010'}});
function start(engine,id='ambient',position=0) {
  gesture=true;
  const pending=engine.play(id,.4,position);
  gesture=false;
  return pending;
}
function reset(){FakeAudio.instances=[];FakeAudio.rejection=null;}

test('cold load requests audible playback during the click, before metadata arrives',async()=>{
 reset();const engine=new RoomSoundscapeEngine();const pending=start(engine,'ambient',25);
 const audio=FakeAudio.instances[0];
 assert.deepEqual(audio.calls,[{gesture:true,volume:.4,muted:false}]);
 audio.loaded();assert.equal(await pending,true);assert.equal(audio.currentTime,25);
 engine.destroy();
});
test('pausing a pending load cancels it without restarting on loadedmetadata',async()=>{
 reset();const engine=new RoomSoundscapeEngine();const pending=start(engine);engine.pause();
 FakeAudio.instances[0].loaded();assert.equal(await pending,false);assert.equal(FakeAudio.instances[0].paused,true);
 engine.destroy();
});
test('rapid track change cancels only the previous request',async()=>{
 reset();const engine=new RoomSoundscapeEngine();const first=start(engine);
 const second=start(engine,'rain');FakeAudio.instances[2].loaded();
 assert.equal(await first,false);assert.equal(await second,true);assert.equal(FakeAudio.instances[0].paused,true);
 engine.destroy();
});
test('blocked playback fails immediately and releases the metadata wait',async()=>{
 reset();FakeAudio.rejection=new DOMException('Blocked by browser','NotAllowedError');
 const engine=new RoomSoundscapeEngine();await assert.rejects(start(engine),{name:'NotAllowedError'});
 assert.equal(FakeAudio.instances[0].paused,true);engine.destroy();
});
