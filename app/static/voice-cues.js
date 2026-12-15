class VoiceCues {
  constructor(sportId, language) {
    this.sportId = sportId.toLowerCase();
    this.language = language;
    this.cues = {};
  }

  async init() {
    const response = await fetch('/api/sport/' + encodeURIComponent(this.sportId) + '/config');
    if (!response.ok) throw new Error('Unable to load sport cues');
    this.cues = (await response.json()).cue_texts || {};
  }

  async play(momentName) {
    this.audio?.pause();
    const lang = this.language;
    const text = this.cues[momentName]?.[lang]?.[lang];
    if (!text) return;
    const audio = new Audio('/static/audio/cues/' + this.sportId + '/' + lang + '/' + momentName + '.mp3');
    this.audio = audio;
    try {
      await audio.play();
    } catch {
      if (this.audio !== audio || !window.speechSynthesis) return;
      const msg = new SpeechSynthesisUtterance(text);
      msg.lang = lang;
      window.speechSynthesis.speak(msg);
    }
  }

  setLanguage(lang) {
    this.audio?.pause();
    this.audio = null;
    this.language = lang;
  }
}
