import assert from 'node:assert/strict';
import test from 'node:test';
import {shouldConfirmFocusUnmute} from '../src/lib/focusUnmutePolicy.ts';
const focus={connected:true,micOn:false,silentRoom:false,stageType:'focus',started:true,remaining:'12:34'};
test('any normalized focus block requires confirmation before enabling mic',()=>assert.equal(shouldConfirmFocusUnmute(focus),true));
test('muting stays immediate even during focus',()=>assert.equal(shouldConfirmFocusUnmute({...focus,micOn:true}),false));
test('check-ins, breaks, intro and outro do not prompt',()=>{for(const stageType of ['intro','intentions','break','outro',undefined])assert.equal(shouldConfirmFocusUnmute({...focus,stageType}),false)});
test('no prompts outside an active focus interval',()=>{for(const changes of [{connected:false},{started:false},{silentRoom:true},{remaining:'0:00'}])assert.equal(shouldConfirmFocusUnmute({...focus,...changes}),false)});
