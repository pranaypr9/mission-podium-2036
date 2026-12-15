import test from 'node:test';
import assert from 'node:assert/strict';
import {AttemptStorage} from '../app/static/storage.js';
import {MoveNet} from '../app/static/movenet.js';
import {PoseEngine} from '../app/static/pose-engine.js';

test('hyphenated IDs and sports remain distinct and removing the last attempt clears the key', () => {
    const store = new AttemptStorage();
    store.storeAttempt({athleteId:'a-b', sport:'c'});
    store.storeAttempt({athleteId:'a', sport:'b-c'});
    assert.equal(store.getAttempts('a-b','c').length, 1);
    assert.equal(store.removeAttempt('a-b','c',NaN), null);
    store.removeAttempt('a-b','c',0);
    assert.deepEqual(store.getAllKeys(), [{athleteId:'a',sport:'b-c'}]);
});

test('no synthetic poses on missing model or missing detection', async () => {
    const video = {videoWidth: 200, videoHeight: 100, currentTime: 0};
    await assert.rejects(new MoveNet().detect(video), /No browser/);
    const detector = {estimatePoses: () => []};
    const model = new MoveNet('thunder', detector);
    assert.deepEqual((await model.detect(video)).keypoints, []);
    detector.estimatePoses = () => [{keypoints:Array(17).fill({x:0,y:50,score:0})}];
    assert.deepEqual((await model.detect(video)).keypoints[0], {x:0,y:.5,score:0});
    model.dispose();
    await assert.rejects(model.detect(video), /disposed/);
});

test('angle detection measures real joints and retains rolling-buffer timestamps', () => {
    const engine = new PoseEngine('football');
    const rules = {plant:{detection_logic:'angle',angle_thresholds:{right_knee:[135,150]},landmark_indices:[12,14,16]}};
    const keypoints = [];
    const run = () => engine.detectKeyMoments([{frame:200,timestamp:21,aspect:2,keypoints}],rules);
    assert.deepEqual(run(), []);
    keypoints[12]={x:0,y:.5,score:.8};
    keypoints[14]={x:.5,y:.5,score:.9};
    keypoints[16]={x:.8,y:1,score:.7};
    assert.equal(run()[0].timestamp,21);
    keypoints[16].score=.2;
    assert.deepEqual(run(), []);
    keypoints[16]={x:1,y:.5,score:.9};
    assert.deepEqual(run(), []);
    keypoints[16]=keypoints[14];
    assert.deepEqual(run(), []);
});

import {CoachReviewUI} from '../app/static/coach-review.js';

test('comparison distinguishes measured zero from unavailable values', () => {
    const review = new CoachReviewUI('example');
    assert.deepEqual(review.computeMetrics({}), {angleDiff:null, velocityDiff:null, frameDiff:null});
    assert.deepEqual(review.computeMetrics({metrics:{angleDiff:0, velocityDiff:1.234, frameDiff:-1}}),
        {angleDiff:0, velocityDiff:1.23, frameDiff:-1});
});
