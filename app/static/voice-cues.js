class VoiceCues {
  constructor(sportId, language) {
    this.sportId = sportId;
    this.language = language;
    this.audioManifest = {};
  }

  async init() {
    // Load audio manifest from a JSON file or API endpoint
    const response = await fetch(`/audio/cues/${this.sportId}/${this.language}/manifest.json`);
    this.audioManifest = await response.json();
  }

  play(momentName) {
    const audioSrc = this.audioManifest[momentName];
    if (audioSrc) {
      const audio = new Audio(audioSrc);
      audio.play();
    } else {
      // Fallback to Web Speech API synthesis
      const msg = new SpeechSynthesisUtterance(`Moment: ${momentName}`);
      msg.lang = this.language;
      window.speechSynthesis.speak(msg);
    }
  }

  setLanguage(lang) {
    this.language = lang;
  }
}