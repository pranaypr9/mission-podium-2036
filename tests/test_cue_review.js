describe('CueReviewUI', () => {
  let ui;
  beforeEach(() => {
    ui = new CueReviewUI({ sport: 'football', language: 'en' });
    document.body.innerHTML = `<div id="results"></div>`;
  });

  it('renders clip cards', async () => {
    // Mock video file and clips
    const mockClip = { moment: 'kickoff', blob: new Blob(), index: 0 };
    spyOn(ui, 'renderClipCard').and.callThrough();
    await ui.init(new Blob()); // Mock video init
    expect(ui.renderClipCard).toHaveBeenCalledWith(
      mockClip.moment, mockClip.blob, mockClip.index
    );
    expect(document.querySelectorAll('.cue-card').length).toBeGreaterThan(0);
  });
});