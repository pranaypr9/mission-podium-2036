const assert = require('assert');
const VoiceCues = require('../app/static/voice-cues');

describe('VoiceCues', () => {
  let voiceCues;

  beforeEach(() => {
    voiceCues = new VoiceCues('football', 'en');
  });

  it('should load audio manifest', async () => {
    await voiceCues.init();
    assert(voiceCues.audioManifest);
  });

  it('should play audio for a moment', async () => {
    await voiceCues.init();
    const playSpy = sinon.spy(window, 'Audio');
    voiceCues.play('goal');
    assert(playSpy.calledOnce);
  });

  it('should fallback to Web Speech API synthesis', async () => {
    await voiceCues.init();
    const speakSpy = sinon.spy(window.speechSynthesis, 'speak');
    voiceCues.play('unknownMoment');
    assert(speakSpy.calledOnce);
  });
});